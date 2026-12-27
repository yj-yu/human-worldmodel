"""Paired force transfer and a held-out speed diagnostic.

See ACHILLES_SPEED_PROTOCOL.md. Kharazi et al., figshare 21075907.v4,
CC BY 4.0. Input files and participant codes stay outside the repository.
Only group summaries and template coefficients are exported.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_achilles_speeds.js"
REPORT = HERE / "achilles_speed.json"
SOURCES = (
    (
        "slow_walk.mat",
        "Gait speed:2.5",
        14,
        "757b49dee88961d4f011454f73d0d401e6fcf2939cc6079ce3b27989da04849a",
    ),
    (
        "normal_walk.mat",
        "Gait speed:5",
        15,
        "127e32ae30626fb4a52428c2cf3c0b7655fde91e458125c1c5758331fd4f0c74",
    ),
    (
        "walk_seven.mat",
        "Gait speed:7.2w",
        15,
        "55e93442873aff36047b8c5a470be404fed9405a31b9e0badfe58f10ed2733e8",
    ),
)
METHODS = ("target_template", "half", "full", "carry", "change", "ridge")
PHASE = np.linspace(0.0, 1.0, 101)


def resample(y):
    """Align the endpoints of the provided stance average with 0 and 100%."""
    x = np.asarray(y, float)
    if x.ndim != 1 or x.size < 2 or not np.isfinite(x).all():
        raise ValueError("Invalid stance record")
    return np.interp(PHASE, np.linspace(0, 1, len(x)), x)


@dataclass(frozen=True)
class Stance:
    force: np.ndarray
    strain: np.ndarray
    length: np.ndarray
    energy: np.ndarray
    contact_ms: float
    cycle_ms: float
    rest_mm: float


def read(directory: Path, src: tuple) -> tuple[dict, dict]:
    from scipy.io import loadmat

    name, label, count, digest = src
    file = directory / name
    if hashlib.sha256(file.read_bytes()).hexdigest() != digest:
        raise ValueError("Unknown version of " + name)
    d = loadmat(file, simplify_cells=True)["Elaborated"]
    people = [str(v).strip() for v in d["Participants"]]
    if (
        d["name"] != label
        or len(people) != count
        or min(map(len, people)) < 1
        or len(set(people)) != len(people)
    ):
        raise ValueError("Mismatch in speed or participant axis")
    records = {}
    for i, person in enumerate(people):
        force = d["Force_avg_s"][i]
        stretch = d["AT_elongation_avg_s"][i]
        length = d["AT_length_avg_s"][i]
        strain = d["AT_strain_avg_s"][i]
        energy = d["Strain_energy_avg_s"][i]
        rest = d["Rest_length"][i]
        vectors = (force, length, stretch, strain, energy)
        if not all(x.shape == force.shape and np.isfinite(x).all() for x in vectors):
            continue
        if not np.allclose(length - rest, stretch, atol=1e-8) or not np.allclose(
            stretch * 100 / rest, strain, atol=1e-8
        ):
            raise ValueError("Inconsistent displacement or strain units")
        moments = force * d["leverarm_avg_s"][i] / 1000
        if abs(moments.max() - d["Ankle_moment_avg_s"][i].max()) > 3:
            raise ValueError("Check the N, mm and Nm conversion")
        stance = d["Stance_phases"][i]
        cycle = d["Cycle_length"][i]
        if (
            stance.size != 9
            or cycle.size != 9
            or not np.isclose(d["Stance_average"][i], stance.mean())
        ):
            raise ValueError("Unexpected gait times")
        records[person] = Stance(
            resample(force),
            resample(strain),
            resample(length),
            resample(energy),
            float(stance.mean() * 4),
            float(cycle.mean() * 4),
            float(rest),
        )
    # Report native maxima for comparison with the paper, independently
    # of the complete-case set and the resampled prediction grid.
    native = {
        "available": len(people),
        "finite": len(records),
        "peak_N": np.mean([np.max(y) for y in d["Force_avg_s"]]),
        "peak_strain_pct": np.mean([np.max(y) for y in d["AT_strain_avg_s"]]),
        "peak_energy_magnitude_J": np.mean(
            [-np.min(y) for y in d["Strain_energy_avg_s"]]
        ),
        "stance_ms": np.mean([r.contact_ms for r in records.values()]),
        "samples_at_250Hz_ms": np.mean([len(y) * 4 for y in d["Force_avg_s"]]),
    }
    return records, native


def leave_one_out(values):
    return (values.sum(axis=0) - values) / (len(values) - 1)


def predict(source, target):
    """All rows are people. Remove both speeds for each held-out prediction."""
    if source.shape != target.shape or source.ndim != 2 or len(source) < 3:
        raise ValueError("Expected paired stance profiles")
    b = leave_one_out(target)
    peak = source.max(axis=1)
    if (peak <= 0).any():
        raise ValueError("Positive source maxima required")
    scale = (peak / leave_one_out(peak))[:, None]
    learned = b.copy()
    for i, x in enumerate(peak):
        train = np.arange(len(peak)) != i
        mean = peak[train].mean()
        sd = peak[train].std()
        if sd > 0:
            z = (peak[train] - mean) / sd
            slope = z @ (target[train] - b[i]) / (z @ z + 3)
            learned[i] += slope * ((x - mean) / sd)
    return np.stack(
        (
            b,
            b * (1 + scale) / 2,
            b * scale,
            source,
            source + leave_one_out(target - source),
            learned,
        )
    )


def scores(predicted, truth, names=METHODS):
    errors = np.abs(predicted - truth).mean(axis=-1)
    peaks = abs(predicted.max(axis=-1) - truth.max(axis=-1))
    times = (
        abs(predicted.argmax(axis=-1) - truth.argmax(axis=-1))
        * 100
        / (truth.shape[1] - 1)
    )
    return {
        k: {
            "curve": errors[i].mean(),
            "peak": peaks[i].mean(),
            "time_pp": times[i].mean(),
            "improved": int((errors[i] < errors[0]).sum()),
        }
        for i, k in enumerate(names)
    }


def permutation(source, target, observed):
    """Shuffle pairings. Every held-out source leaves its denominator too."""
    peaks = source.max(axis=1)
    scale = peaks / leave_one_out(peaks)
    rng = np.random.default_rng(251222)
    n = len(peaks)
    # Scale only depends on the source permutation. The target template
    # excludes the target being scored in every pairing.
    b = leave_one_out(target)
    err = np.abs(b - target).mean()
    if not err:
        raise ValueError("No variation in target")
    factors = (1 + scale) / 2
    grid = abs(factors[None, :, None] * b[:, None, :] - target[:, None, :]).mean(
        axis=-1
    )
    shuffled = np.stack([rng.permutation(n) for _ in range(9999)])
    loss = grid[np.arange(n), shuffled].mean(axis=1)
    reduction = 1 - loss / err
    return {
        "p": (1 + int((reduction >= observed - 1e-12).sum())) / 10000,
        "median_reduction": np.median(reduction),
        "range_95": np.percentile(reduction, [2.5, 97.5]).tolist(),
    }


def evaluate(source, target):
    pred = predict(source, target)
    report = scores(pred, target)
    base, primary = report[METHODS[0]], report[METHODS[1]]
    per_person = abs(pred - target).mean(axis=-1)
    delta = per_person[1] - per_person[0]
    draws = np.random.default_rng(251221).integers(0, len(target), (10000, len(target)))
    lo, hi = np.percentile(delta[draws].mean(axis=1), [2.5, 97.5])
    reduction = 1 - primary["curve"] / base["curve"]
    peak_shift = target.max(axis=1) - source.max(axis=1)
    return {
        "methods": report,
        "reduction": reduction,
        "delta": delta.mean(),
        "lower": lo,
        "upper": hi,
        "accepted": bool(
            reduction >= 0.10 and hi < 0 and primary["peak"] <= base["peak"]
        ),
        "peak_shift": peak_shift.mean(),
        "increases": int((peak_shift > 0).sum()),
        "decreases": int((peak_shift < 0).sum()),
    }


def interpolate(slow, normal, transition):
    low = leave_one_out(slow)
    high = leave_one_out(transition)
    fraction = (5 - 2.5) / (7.2 - 2.5)
    mixture = low + fraction * (high - low)
    direct = leave_one_out(normal)
    report = scores(
        np.stack((direct, low, high, mixture)),
        normal,
        ("direct", "slow", "transition", "mixture"),
    )
    reference = min(report["slow"]["curve"], report["transition"]["curve"])
    loss = report["mixture"]["curve"]
    return {
        "methods": report,
        "fraction": fraction,
        "accepted": bool(
            loss <= reference * 0.90 and loss <= report["direct"]["curve"] * 1.1
        ),
    }


def compare(records):
    ids = [k for k in records[0] if all(k in group for group in records)]

    def matrix(field):
        return np.stack([[getattr(group[k], field) for k in ids] for group in records])

    force = matrix("force")
    strain = matrix("strain")
    forward = evaluate(force[0], force[1])
    reports = {
        "n": len(ids),
        "slow_to_normal": forward,
        "normal_to_slow": evaluate(force[1], force[0]),
        "permutation": permutation(force[0], force[1], forward["reduction"]),
        "strain_pct": evaluate(strain[0], strain[1]),
        "interpolation": interpolate(*force),
    }
    joined = force.reshape(-1, force.shape[-1])
    corr = np.corrcoef(joined)
    reports["quality"] = {
        "exact_repeats": len(joined) - len(np.unique(joined, axis=0)),
        "near_repeats": int(np.count_nonzero(np.triu(corr > 0.99999, k=1))),
        "largest_rest_length_difference_mm": float(
            np.ptp(matrix("rest_mm"), axis=0).max()
        ),
    }
    return ids, reports


def reference(records, ids, reports):
    """Match the same people across both interactive views."""
    groups = []
    details = []
    for speed, condition in zip((2.5, 5.0), records[:2]):
        rows = [condition[i] for i in ids]

        def values(key, rows=rows):
            return np.stack([getattr(r, key) for r in rows])

        length = values("length")
        force = values("force")
        # The file's tendon energy has the opposite sign to stored energy.
        # Preserve the native data in read(). Compare signed changes here
        # to numerical integration of the measured length and derived force.
        energy = -values("energy")
        work = (
            np.diff(length, axis=1) * 0.0005 * (force[:, 1:] + force[:, :-1])
        ).cumsum(axis=1)
        error = work - (energy[:, 1:] - energy[:, :1])
        rmse = np.sqrt(np.mean(error**2))
        if not rmse < 0.15:
            raise ValueError("Check sign of energy, force units and metre conversion")
        curves = {
            "force": force,
            "strain": values("strain"),
            "length": length - length[:, :1],
            "energy": energy,
        }
        group = {
            "speed": speed,
            "contact": round(float(length[:, 0].mean()), 5),
            "duration": round(float(values("contact_ms").mean()), 5),
            "cycle": round(float(values("cycle_ms").mean()), 5),
            "rest": round(float(values("rest_mm").mean()), 5),
        }
        stats = {}
        for key, curve in curves.items():
            mean = curve.mean(axis=0)
            a, b = np.percentile(curve, [25, 75], axis=0)
            stats[key] = {
                "peak_of_mean": float(mean.max()),
                "mean_of_peaks": float(curve.max(axis=1).mean()),
                "phase_of_mean": int(mean.argmax()),
            }
            group[key] = {
                "mean": mean.round(5).tolist(),
                "q1": a.round(5).tolist(),
                "q3": b.round(5).tolist(),
            }
        details.append(
            {
                **{
                    k: group[k]
                    for k in ("speed", "duration", "cycle", "rest", "contact")
                },
                "peaks": stats,
                "energy_check_rmse_J": float(rmse),
            }
        )
        groups.append(group)
    reports["paired"] = details
    peaks = np.array([records[0][i].force.max() for i in ids])
    prior = None
    if reports["slow_to_normal"]["accepted"]:
        prior = {
            "min": int(np.ceil(peaks.min())),
            "max": int(np.floor(peaks.max())),
            "mean": round(float(peaks.mean()), 6),
        }
    data = json.dumps(
        {"n": len(ids), "prior": prior, "groups": groups},
        separators=(",", ":"),
        allow_nan=False,
    )
    return f"""// Kharazi et al., figshare 21075907.v4, CC BY 4.0. Paired summaries only.
// Generated by tools/evidence/achilles_speed.py. See ACHILLES_SPEED.md.
globalThis.HWMStudio.AchillesSpeeds = {data};
"""


def influence(records, ids):
    """Post hoc. Drop one person at a time, then retrain in all inner folds."""

    def sweep(source, target):
        x, y = (np.stack([records[s][k].force for k in ids]) for s in (source, target))
        reruns = [
            evaluate(np.delete(x, i, axis=0), np.delete(y, i, axis=0))
            for i in range(len(ids))
        ]
        reductions = [r["reduction"] for r in reruns]
        return {
            "minimum_reduction": min(reductions),
            "maximum_reduction": max(reductions),
            "meet_thresholds": sum(r["accepted"] for r in reruns),
        }

    return {"forward": sweep(0, 1), "reverse": sweep(1, 0)}


def results(directory):
    records, native = zip(*(read(directory, s) for s in SOURCES))
    ids, report = compare(records)
    report["native"] = list(native)
    report["post_hoc_delete_one"] = influence(records, ids)
    js = reference(records, ids, report)

    def rounded(value):
        if isinstance(value, float):
            return round(float(value), 8)
        if isinstance(value, dict):
            return {k: rounded(v) for k, v in value.items()}
        if isinstance(value, list):
            return [rounded(v) for v in value]
        return value

    return js, json.dumps(rounded(report), indent=2, allow_nan=False) + "\n"


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    for path, content in zip((ASSET, REPORT), results(args.directory)):
        if args.check:
            if path.read_text(encoding="utf-8") != content:
                raise SystemExit("Mismatch in " + path.name)
        else:
            path.write_text(content, encoding="utf-8")
        print(path.name, len(content.encode("utf-8")))


if __name__ == "__main__":
    main()
