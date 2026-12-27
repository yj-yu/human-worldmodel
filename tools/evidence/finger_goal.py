"""Causal finger-angle forecasts from CeTI-Age, Muschter et al. (2023).

See FINGER_GOAL_PROTOCOL.md. Use only the pinned public glove measurements.
No participant codes, individual trials, demographics or surfaces are exported.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import re
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_hand_data.js"
REPORT = HERE / "finger_goal.json"
SHA = "85172bb3c61f93339250f1824078bbc8870040cf3227f5cb39562c29081e3157"
RATE = 39.6
ANGLES = (4, 5, 6, 7, 8, 9, 11, 12, 13, 15, 16, 17)
ACTIONS = [
    "A1",
    "A2",
    "A3",
    "A5",
    "A7",
    "A8",
    "A9",
    "A13",
    "B1",
    "B2",
    "B3",
    "B4",
    "B5",
    "B6",
    "B7",
    "B8",
    "B13",
    "B14",
    "B15",
    "B16",
    "C1",
    "C2",
    "C5",
    "C6",
    "C21",
    "C4",
    "C7",
    "C8",
    "C9",
    "C15",
    "C10",
    "C11",
    "C12",
    "C13",
    "C14",
    "C16",
    "C17",
    "C20",
    "C18",
    "C19",
]
FINGERS = ("index", "middle", "ring", "little")
METHODS = ("hold", "velocity", "one_more", "clock", "mean_change", "blind", "goal")
GROUPS = {"A": slice(0, 8), "B": slice(8, 20), "C": slice(20, None)}
PENALTY = 4.0


def duration(code: str):
    return 396 if code[0] == "C" else 198


def checked_trial(payload: bytes, frames: int):
    """Trim surplus samples at the end only. Reject any partial channel."""
    lines = payload.splitlines()
    if len(lines) < frames or any(line.count(b",") != 21 for line in lines):
        return None
    try:
        data = np.fromstring(b",".join(lines), sep=",")
    except ValueError:
        return None
    if data.size != 22 * len(lines) or not np.isfinite(data).all():
        return None
    return data.reshape(-1, 22)[:frames]


def read(archive: Path):
    with archive.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != SHA:
            raise ValueError("Unexpected CeTI-Age archive")
    with zipfile.ZipFile(archive) as z:
        rows = []
        for f in z.infolist():
            key = re.fullmatch(
                r"Data/(S[0-9]+)/kinem_recalibrated/([ABC][0-9]+)_ex.*\.csv", f.filename
            )
            if key:
                person, code = key.groups()
                if code not in ACTIONS:
                    raise ValueError("Unexpected movement")
                rows.append((person, code, f))
        if len(rows) != 14885:
            raise ValueError("Incomplete archive")
        return organize(
            (p, k, z.read(f)) for p, k, f in sorted(rows, key=lambda r: r[2].filename)
        )


def organize(rows):
    raw = Counter()
    people = defaultdict(set)
    trials = []
    trimmed = invalid = total = 0
    for person, code, data in rows:
        total += 1
        frames = duration(code)
        y = checked_trial(data, frames)
        if y is None:
            invalid += 1
            continue
        trimmed += int(y.base.size > y.size)
        digest = hashlib.sha256(data).digest()
        # Count trimmed numeric equality even if the byte encoding differs.
        # Positive and negative zero also refer to the same number.
        numeric = hashlib.sha256((y + 0.0).tobytes()).digest()
        raw[digest] += 1
        people[numeric].add(person)
        trials.append((person, code, digest, numeric, y))
    valid = defaultdict(lambda: defaultdict(list))
    for p, k, u, v, y in trials:
        if raw[u] == 1 and len(people[v]) == 1:
            valid[p][k].append(y)
    complete = [
        {k: np.stack(valid[p][k]) for k in ACTIONS}
        for p in sorted(valid)
        if all(k in valid[p] for k in ACTIONS)
    ]
    if len(complete) < 3:
        raise ValueError("Too few complete participants")
    counts = [len(d[k]) for d in complete for k in ACTIONS]
    checks = {
        "files": total,
        "surplus_frames_trimmed_files": trimmed,
        "invalid": invalid,
        "copies_removed": sum(n for n in raw.values() if n > 1),
        "cross_person_values": sum(len(ps) > 1 for ps in people.values()),
        "people": len(complete),
        "used": sum(counts),
        "repeats": [min(counts), max(counts)],
    }
    return complete, checks


def history(q, origin):
    """Use observations at or before each origin, with no future normalization."""
    x = q[..., origin, :]
    return np.concatenate(
        (x, x - q[..., origin - 4, :], x - q[..., origin - 12, :]), axis=-1
    )


def examples(q, h):
    t = np.arange(12, q.shape[-2] - h, 4)
    x = history(q, t)
    return np.concatenate((x, q[..., t + h, :] - q[..., t, :]), axis=-1)


def gram(u):
    x = u.reshape(-1, u.shape[-1])
    return (x.T @ x) / len(x)


def regression(moment, penalty=PENALTY):
    n = 36
    return np.linalg.solve(moment[:n, :n] + penalty * np.eye(n), moment[:n, n:])


@dataclass(frozen=True)
class Model:
    """One clock per duration (blind) or per goal, shared residual regression."""

    clock: dict
    W: np.ndarray

    def predict(self, code, x):
        m = self.clock[code]
        return x[..., :12] + m[..., 36:] + (x - m[..., :36]) @ self.W


class Training:
    """Sufficient statistics, weighted by trial, action and participant.

    The centered joint second moment equals the raw second moment minus
    the weighted outer products of the clocks. Subtract both all trials
    of the held-out participant and their contribution to every clock.
    """

    def __init__(self, persons, h):
        self.moment = []
        self.clocks = []
        for person in persons:
            entries = {
                k: examples(trials[:, :, ANGLES], h) for k, trials in person.items()
            }
            self.moment.append(np.mean([gram(z) for z in entries.values()], axis=0))
            self.clocks.append({k: z.mean(axis=0) for k, z in entries.items()})
        self.actions = list(self.clocks[0])
        self.total = sum(self.moment)
        self.pool = {k: sum(x[k] for x in self.clocks) for k in self.actions}

    def fold(self, held=None):
        n = len(self.moment)
        raw = self.total
        clock = self.pool
        if held is not None:
            raw = raw - self.moment[held]
            clock = {k: v - self.clocks[held][k] for k, v in clock.items()}
            n -= 1
        means = {k: x / n for k, x in clock.items()}
        avg = {
            d: np.mean([v for k, v in means.items() if duration(k) == d], axis=0)
            for d in {duration(k) for k in self.actions}
        }
        blind = {k: avg[duration(k)] for k in self.actions}

        def fit(m):
            center = np.mean([gram(v) for v in m.values()], axis=0)
            return Model(m, regression(raw / n - center))

        return fit(blind), fit(means)


def predict(models, code, z, h):
    blind, goal = models
    now = z[..., :12]
    diff = z[..., 12:24]
    m = goal.clock[code]
    return np.stack(
        (
            now,
            now + diff * h / 4,
            now + diff,
            np.broadcast_to(m[..., :12] + m[..., 36:], now.shape),
            now + m[..., 36:],
            blind.predict(code, z[..., :36]),
            goal.predict(code, z[..., :36]),
        )
    )


def score_person(subject, models, h):
    all_errors = []
    moving = []
    frames = active = 0
    for k in ACTIONS:
        z = examples(subject[k][:, :, ANGLES], h)
        estimates = predict(models, k, z, h)
        target = z[..., :12] + z[..., 36:]
        err = np.abs(estimates - target)
        all_errors.append(err.mean(axis=(1, 2)))
        mask = np.abs(z[..., 24:36]).mean(axis=-1) >= 5
        frames += mask.size
        active += int(mask.sum())
        gaps = []
        for i, row in enumerate(mask):
            if row.any():
                gaps.append(err[:, i, :, :][:, row, :].mean(axis=(1, 2)))
        if gaps:
            moving.append(np.mean(gaps, axis=0))
    return (
        np.stack(all_errors),
        np.mean(moving, axis=0) if moving else None,
        frames,
        active,
    )


def contrast(x):
    """Person-by-method MAE in degrees. Predictions stay fixed across draws."""
    delta = x[:, -1] - x[:, -2]
    idx = np.random.default_rng(251223).integers(len(x), size=(10000, len(x)))
    lo, hi = np.percentile(delta[idx].mean(axis=1), [2.5, 97.5])
    scores = {k: float(v) for k, v in zip(METHODS, x.mean(axis=0), strict=True)}
    primary = scores["goal"]
    reduction = 1 - primary / scores["blind"] if scores["blind"] else 0.0
    return {
        "people": len(x),
        "mae": scores,
        "delta": float(delta.mean()),
        "reduction": reduction,
        "lower": float(lo),
        "upper": float(hi),
        "improved": int((delta < 0).sum()),
        "met": bool(
            reduction >= 0.05
            and hi < 0
            and primary < min(scores["hold"], scores["one_more"])
        ),
    }


def analyse(persons, h):
    training = Training(persons, h)
    all_scores = [score_person(s, training.fold(i), h) for i, s in enumerate(persons)]
    results, moving, total, active = zip(*all_scores)
    err = np.stack(results)
    # Participant × action × method × joint
    mean = err.mean(axis=1)
    result = contrast(mean.mean(axis=-1))
    result.update(
        {
            "horizon": h,
            "origins": sum(total),
            "moving": {
                **contrast(np.stack([s for s in moving if s is not None])),
                "origins": sum(active),
            },
            "families": {
                k: contrast(err[:, js, :, :].mean(axis=(1, 3)))
                for k, js in GROUPS.items()
            },
            "fingers": {
                name: contrast(mean[:, :, 3 * i : 3 * i + 3].mean(axis=-1))
                for i, name in enumerate(FINGERS)
            },
            "joints": {
                name: contrast(mean[:, :, i::3].mean(axis=-1))
                for i, name in enumerate(("MCP", "PIP", "DIP"))
            },
            "action_mae": {
                k: err[:, j, :, :].mean(axis=(0, 2)).tolist()
                for j, k in enumerate(ACTIONS)
            },
        }
    )
    return result


# Exploratory integrity check, distinct from the finger forecast. Restrict
# pairing to the wrist actions. Never use the offset channels for scoring.
WRIST = ("B13", "B14", "B15", "B16")


def wrist_records(path):
    pairs = defaultdict(lambda: defaultdict(list))
    with zipfile.ZipFile(path) as z:
        names = set(z.namelist())
        seen = []
        for f in sorted(names):
            m = re.fullmatch(
                r"Data/(S[0-9]+)/kinem_recalibrated/(B1[3-6])_ex.*\.csv", f
            )
            if not m:
                continue
            p, k = m.groups()
            offset = f.replace("/kinem_recalibrated/", "/kinem/").replace(
                "-recalibrated-", "-"
            )
            if offset not in names:
                continue
            u, v = z.read(offset), z.read(f)
            a, b = checked_trial(u, 198), checked_trial(v, 198)
            if a is not None and b is not None:
                seen.append(
                    (p, k, hashlib.sha256(v).digest(), np.c_[a[:, 20:22], b[:, 20:22]])
                )
        repeated = Counter(x[2] for x in seen)
        for p, k, sha, trial in seen:
            if repeated[sha] == 1:
                pairs[p][k].append(trial)
    return [person for _, person in sorted(pairs.items()) if set(person) == set(WRIST)]


def wrist_check(pairs):
    group = {k: np.stack([np.mean(d[k], axis=0) for d in pairs]) for k in WRIST}

    def summary(start, mid):
        diffs = {
            k: a[:, mid, :].mean(axis=1) - a[:, start, :].mean(axis=1)
            for k, a in group.items()
        }

        def axis(k):
            return 0 if k in WRIST[:2] else 1

        def opposite(a, b):
            x, y = diffs[a][:, axis(a) :: 2], diffs[b][:, axis(b) :: 2]
            return (x * y < 0).sum(axis=0).tolist()

        return {
            "pitch_opposite": opposite("B13", "B14"),
            "yaw_opposite": opposite("B15", "B16"),
            "changes": {
                k: {
                    "mean": v.mean(axis=0).tolist(),
                    "positive": (v > 0).sum(axis=0).tolist(),
                    "median": np.median(v, axis=0).tolist(),
                }
                for k, v in diffs.items()
            },
        }

    results = {
        "people": len(pairs),
        "trials": {k: sum(len(d[k]) for d in pairs) for k in WRIST},
        "order": [
            "offset_pitch",
            "offset_yaw",
            "recalibrated_pitch",
            "recalibrated_yaw",
        ],
        "center": summary(slice(0, 20), slice(69, 129)),
        "narrow": summary(slice(0, 20), slice(89, 109)),
        "wide": summary(slice(0, 20), slice(49, 149)),
        "return": summary(slice(-20, None), slice(69, 129)),
    }
    return results, group


def packed(channels):
    x = np.rint(channels * 100)
    if not np.isfinite(x).all() or np.max(np.abs(x)) > 32767:
        raise ValueError("Curve outside the binary representation")
    return base64.b64encode(x.astype("<i2").tobytes()).decode("ascii")


def knots(n):
    return np.r_[np.arange(0, n - 1, 3), n - 1]


def reference(people, wrists, primary):
    """Group time courses with pointwise quartiles, no forecast parameters."""
    output = {}
    for j, k in enumerate(ACTIONS):
        frames = duration(k)
        index = knots(frames)
        curve = np.stack([p[k].mean(axis=0) for p in people])
        if k in wrists:
            # Append offset pitch and yaw for direction comparison. Only
            # combine aggregate plots when both releases have full coverage.
            if not np.allclose(curve[:, :, 20:22], wrists[k][:, :, 2:]):
                raise ValueError("Unmatched wrist trials")
            curve = np.concatenate((curve, wrists[k][:, :, :2]), axis=-1)
        q = curve[:, index]
        avg = q.mean(axis=0)
        q1, q3 = np.percentile(q, [25, 75], axis=0)
        # Distinct primary scores for each action, in the published order.
        output[k] = {
            "frames": frames,
            "count": sum(len(s[k]) for s in people),
            "channels": avg.shape[1],
            "curve": packed(np.stack([avg, q1, q3], axis=1)),
            "mae": np.round(primary["action_mae"][k], 4).tolist(),
        }
    info = {
        "people": len(people),
        "hz": RATE,
        "step": 3,
        "methods": METHODS,
        "overall": {k: round(v, 4) for k, v in primary["mae"].items()},
        "accepted": primary["met"],
        "gestures": output,
    }
    return (
        """// Muschter et al., CeTI-Age, figshare 23502060.v1, CC0 1.0.
// Group summaries only. Generated by tools/evidence/finger_goal.py.
globalThis.HWMStudio.HandData = """
        + json.dumps(info, allow_nan=False, separators=(",", ":"))
        + ";\n"
    )


def rounded(v):
    if isinstance(v, float):
        return round(v, 7)
    if isinstance(v, dict):
        return {k: rounded(a) for k, a in v.items()}
    if isinstance(v, list):
        return [rounded(a) for a in v]
    return v


def results(path):
    people, checks = read(path)
    wrist, curves = wrist_check(wrist_records(path))
    estimates = {str(h): analyse(people, h) for h in (20, 10, 40)}
    report = {
        "quality": checks,
        "action_order": METHODS,
        "horizons": estimates,
        "post_hoc_wrist_direction": wrist,
    }
    return reference(people, curves, estimates["20"]), json.dumps(
        rounded(report), allow_nan=False, indent=2
    ) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "archive", type=Path, help="CeTI-Age Data.zip outside the checkout"
    )
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    for path, text in zip((ASSET, REPORT), results(args.archive), strict=True):
        if args.check:
            if path.read_text(encoding="utf-8") != text:
                raise SystemExit("Mismatch in " + path.name)
        else:
            path.write_text(text, encoding="utf-8")
        print(path.name, len(text.encode("utf-8")))


if __name__ == "__main__":
    main()
