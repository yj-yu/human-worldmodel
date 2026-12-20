"""Fit and evaluate action-conditioned motion in the U-Limb MHH release.

See ARM_PROTOCOL.md, frozen at 42df360. Requires NumPy for the numerical
functions. Reading the original local RAR also requires libarchive-c and
a RAR5-capable system libarchive. No individual records leave memory.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
from collections import Counter
from dataclasses import dataclass
from functools import lru_cache
from hashlib import file_digest, sha256
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
REPORT = HERE / "arm_scores.json"
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_reach_weights.js"
ORIGINAL = "3078cd2996c30e93eb23c8a147a0ac05f7a6ea7970a83764da145972ebf9b2a9"
PATH = re.compile(r"MHH/Data/kinematic/Healthy/(\d+)_(12|15|16)_(\d+)\.csv")
TASKS = {12: "glass", 15: "cup", 16: "apple"}
LABELS = ["hold", "velocity", "clock", "pooled", "action"]
HZ = 200
HORIZONS = [200, 500, 1000]  # milliseconds
INTERVAL = 0.10
STEP = round(HZ * INTERVAL)
OMEGA = 45.0
BINS = 100
PROGRESS = np.linspace(0, 1, BINS + 1)
SMOOTH = 0.02
WIDTH = 1.5
TAU = 0.35
MARKERS = ("WRA", "WRB", "ELB_L", "SA_3", "CS_1", "CS_2", "CS_3", "CS_4")


@dataclass
class Trial:
    person: int
    task: int
    # W, E, S and the radial-minus-ulnar vector. All in mm.
    position: np.ndarray

    @property
    def duration(self):
        return (len(self.position) - 1) / HZ


def read_markers(raw: bytes) -> np.ndarray:
    rows = csv.reader(io.StringIO(raw.decode("ascii")))
    names = [s.strip() for s in next(rows)]
    if any(names.count(m) != 1 for m in MARKERS):
        raise ValueError("missing or duplicate marker name")
    columns = [names.index(k) + i for k in MARKERS for i in range(3)]
    units = next(rows)
    if [units[i] for i in columns] != ["X", "Y", "Z"] * len(MARKERS):
        raise ValueError("unexpected coordinate axes")
    # Discard the optional units row. Never substitute the frequently
    # incomplete medial marker for the lateral elbow marker.
    vals = np.asarray(
        [[r[i] for i in columns] for r in rows if r[0] != "mm"], dtype=float
    )
    if not np.isfinite(vals).all() or len(vals) < 301:
        raise ValueError("incomplete marker series")
    d = vals.reshape(len(vals), len(MARKERS), 3)
    origin = d[0, 3]
    chest = d[0, 4:].mean(axis=0)
    lateral = origin[0] - chest[0]
    if abs(lateral) < 60:
        raise ValueError("unclear recording side")
    mirrored = lateral > 0
    axes = np.array([-1 if mirrored else 1, 1, -1])
    world = (d - origin)[:, :, [0, 2, 1]] * axes
    midpoint = 0.5 * (world[:, 0] + world[:, 1])
    return np.hstack([midpoint, world[:, 2], world[:, 3], world[:, 0] - world[:, 1]])


def read_release(path: Path) -> list[Trial]:
    import libarchive

    with path.open("rb") as stream:
        if file_digest(stream, "sha256").hexdigest() != ORIGINAL:
            raise ValueError("expected U-Limb MHH.rar (Harvard Dataverse 3874018)")
    trials = []
    with libarchive.file_reader(str(path)) as entries:
        for entry in entries:
            m = PATH.fullmatch(entry.pathname)
            if m:
                trials.append(
                    Trial(
                        int(m[1]), int(m[2]), read_markers(b"".join(entry.get_blocks()))
                    )
                )
    if Counter(t.task for t in trials) != {12: 59, 15: 45, 16: 56}:
        raise ValueError("unexpected trial count")
    if [len({t.person for t in trials if t.task == k}) for k in TASKS] != [20, 17, 20]:
        raise ValueError("unexpected participant count")
    return trials


def transition(step):
    """Exact zero-order hold for a critically damped second-order system."""
    a = step * OMEGA
    return np.exp(-a) * np.array([[1 + a, step], [-OMEGA * a, 1 - a]])


@lru_cache(maxsize=1)
def solve_operator():
    # C maps a sequence of drive offsets to positions, relative to
    # the initial position. The first two rows of C identify the two
    # unpenalized components of a drive, constant and linear.
    f = transition(1 / BINS)
    b = np.array([1.0, 0]) - f[:, 0]
    state = np.zeros((2, BINS))
    c = np.empty((BINS, BINS))
    for i in range(BINS):
        state = f @ state
        state[:, i] += b
        c[i] = state[0]
    d = np.diff(np.eye(BINS), n=2, axis=0)
    return np.linalg.solve(c.T @ c + SMOOTH * d.T @ d, c.T)


def sample_curve(values, indices):
    """Linear interpolation along the first dimension, holding endpoints."""
    at = np.clip(indices, 0, len(values) - 1)
    left = at.astype(int)
    right = np.minimum(left + 1, len(values) - 1)
    return values[left] + (at - left)[..., None] * (values[right] - values[left])


def weights(trials):
    by_person = Counter(t.person for t in trials)
    return np.asarray([1 / (len(by_person) * by_person[t.person]) for t in trials])


def fit(trials):
    """Only the training partition is allowed to use recording duration."""
    w = weights(trials)
    durations = np.array([t.duration for t in trials])
    order = np.argsort(durations)
    x = np.cumsum(w[order]) - w[order] * 0.5
    q = np.interp([0.10, 0.25, 0.50, 0.75, 0.90], x, durations[order])
    target = sum(
        u * sample_curve(t.position, PROGRESS * (len(t.position) - 1))
        for t, u in zip(trials, w, strict=True)
    )
    initial = target[0]
    drive = initial + solve_operator() @ (target[1:] - initial)
    return {
        "people": len({t.person for t in trials}),
        "trials": len(trials),
        "durations": np.round(q, 6).tolist(),
        "initial": np.round(initial, 4).tolist(),
        "drive": np.round(drive, 4).tolist(),
    }


def trajectory(model):
    """Roll out the rounded production parameters over 100 control updates."""
    pose = np.asarray(model["initial"])
    drive = np.asarray(model["drive"])
    states = np.zeros((BINS + 1, 2, len(pose)))
    states[0, 0] = pose
    f = transition(1 / BINS)
    for i, g in enumerate(drive):
        states[i + 1] = f @ states[i]
        states[i + 1, 0] += (1 - f[0, 0]) * g
        states[i + 1, 1] -= f[1, 0] * g
    return states[:, 0]


def kernels(model, path):
    # Row-stochastic phase transition per pace, truncated to [0,100].
    # No future observation or known trial endpoint enters this prior.
    seconds = np.asarray(model["durations"])[:, None]
    index = PROGRESS * BINS
    mean = index + INTERVAL * BINS / seconds
    delta = (index - mean[:, :, None]) / WIDTH
    matrix = np.exp(-0.5 * delta**2)
    matrix /= matrix.sum(axis=2, keepdims=True)
    # Conditional means at each future horizon for each latent state.
    h = np.array(HORIZONS)[:, None, None] / 1000
    future = sample_curve(path[:, :3], index + h * BINS / seconds)
    future -= np.exp(-h / TAU)[..., None] * path[None, None, :, :3]
    return matrix, future


class Predictor:
    """One filtered state for each in-progress trial, updated at 10 Hz."""

    def __init__(self, model):
        self.duration = model["durations"][2]
        self.path = trajectory(model)
        self.transition, self.lookup = kernels(model, self.path)

    def predict(self, measurements):
        p = np.zeros(self.transition.shape[:2])
        p[:, 0] = 1 / len(p)
        decay = np.exp(-np.asarray(HORIZONS)[:, None] / (1000 * TAU))
        widths = np.array([45] * 3 + [60] * 3)
        out = []
        for i, m in enumerate(measurements):
            if i:
                p = np.einsum("si,sij->sj", p, self.transition)
            z = (self.path[:, :6] - m[:6]) / widths
            log_likelihood = -0.5 * (z * z).sum(axis=1)
            p *= np.exp(log_likelihood - log_likelihood.max())
            p /= p.sum()
            out.append(np.einsum("sp,hspk->hk", p, self.lookup) + decay * m[:3])
        return np.stack(out)


def per_trial(trial, pooled, action):
    visible = trial.position[::STEP, :6]
    p = pooled.predict(visible)
    a = action.predict(visible)
    result = []
    for j, ms in enumerate(HORIZONS):
        lag = round(ms * HZ / 1000)
        origin = np.arange(5 * STEP, len(trial.position) - lag, STEP)
        index = origin // STEP
        target = trial.position[origin + lag, :3]
        hold = visible[index, :3]
        v = (hold - visible[index - 1, :3]) / INTERVAL
        q = (origin + lag) * BINS / (HZ * action.duration)
        predictions = [
            hold,
            hold + v * ms / 1000,
            sample_curve(action.path[:, :3], q),
            p[index, j],
            a[index, j],
        ]
        distances = np.linalg.norm(np.stack(predictions) - target, axis=-1)
        result.append(np.r_[len(origin), distances.mean(axis=1)])
    return np.stack(result)


def fold(trials, test):
    train = [t for t in trials if t.person != test]
    pool = Predictor(fit(train))
    models = {k: Predictor(fit([t for t in train if t.task == k])) for k in TASKS}
    return [
        (t.task, per_trial(t, pool, models[t.task])) for t in trials if t.person == test
    ]


def summarize(records, task=None):
    counts = []
    values = []
    for rows in records:
        selected = [x for k, x in rows if task is None or task == k]
        if selected:
            a = np.stack(selected)
            counts.extend(a[:, :, 0].tolist())
            values.append(a[:, :, 1:].mean(axis=0))
    x = np.stack(values)
    result = {}
    for j, ms in enumerate(HORIZONS):
        means = x[:, j].mean(axis=0)
        result[str(ms)] = {
            "origins": int(np.sum(counts, axis=0)[j]),
            **dict(zip(LABELS, means.round(5).tolist(), strict=True)),
        }
    out = {"people": len(values), "trials": len(counts), "error_mm": result}
    if task is None:
        diff = x[:, 1, LABELS.index("action")] - x[:, 1, LABELS.index("pooled")]
        rng = np.random.Generator(np.random.PCG64(7413))
        boot = diff[rng.integers(len(diff), size=(10000, len(diff)))].mean(axis=1)
        out["action_minus_pooled_500ms"] = {
            "mean_mm": round(float(diff.mean()), 5),
            "interval_mm": np.percentile(boot, [2.5, 97.5]).round(5).tolist(),
            "smaller_error": int(np.sum(diff < 0)),
        }
    return out


def build(trials):
    people = sorted({t.person for t in trials})
    scores = [fold(trials, i) for i in people]
    summary = summarize(scores)
    models = {
        name: fit([t for t in trials if t.task == k]) for k, name in TASKS.items()
    }
    bundle = {
        "omega": OMEGA,
        "bins": BINS,
        "step": INTERVAL,
        "scale": [45, 60],
        "diffusion": WIDTH,
        "decay": TAU,
        "models": models,
        "pooled": fit(trials),
        "score": summary,
    }
    raw = json.dumps(bundle, separators=(",", ":"), allow_nan=False)
    js = (
        "/* Generated by tools/evidence/arm_motion.py. U-Limb, MHH, CC0 1.0.\n"
        " * Drives, timing and aggregate cross-validation errors only. */\n"
        "(globalThis.HWMStudio ||= {}).ReachWeights = " + raw + ";\n"
    )
    results = {
        "source_sha256": ORIGINAL,
        "asset_sha256": sha256(js.encode()).hexdigest(),
        "protocol": "42df360",
        "combined": summary,
        "by_task": {name: summarize(scores, k) for k, name in TASKS.items()},
    }
    return js, json.dumps(results, indent=2, allow_nan=False) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("archive", type=Path)
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    source = read_release(args.archive)
    js, results = build(source)
    for path, text in [(ASSET, js), (REPORT, results)]:
        if args.check:
            if text != path.read_text(encoding="utf-8"):
                raise SystemExit(f"Regenerate {path.name}")
        else:
            path.write_text(text, encoding="utf-8")
    print(json.dumps(json.loads(results)["combined"], indent=2))


if __name__ == "__main__":
    main()
