"""Rotation alignment in physical seconds on the HAPT participant split.

See BED_RENDER_PLAN.md. Node samples the actual actor matrices. No geometry
parameters or hold-out durations are estimated by this script.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from itertools import product
from pathlib import Path

import numpy as np

if __package__:
    from . import bed_motion as bed
    from . import bed_study as study
else:
    import bed_motion as bed
    import bed_study as study

OUTPUT = bed.HERE / "bed_render_results.json"
INTERVALS = 400


def normalize(steps):
    total = np.r_[0.0, np.cumsum(steps)]
    if not np.isfinite(total[-1]) or total[-1] <= 0 or np.any(steps < 0):
        raise ValueError("Invalid angular path")
    return total / total[-1], float(total[-1])


def angles(axes):
    """Independent SO(3) distance via skew part and trace of R' S."""
    frames = np.asarray(axes, dtype=float).reshape(-1, 3, 3)
    if not np.allclose(np.linalg.det(frames), 1, atol=3e-7, rtol=0) or not np.allclose(
        frames @ frames.transpose(0, 2, 1), np.eye(3), atol=3e-7, rtol=0
    ):
        raise ValueError("Invalid rotation frame")
    rel = frames[:-1].transpose(0, 2, 1) @ frames[1:]
    skew = rel - rel.transpose(0, 2, 1)
    sine = np.linalg.norm(skew[:, [2, 0, 1], [1, 2, 0]], axis=1)
    cosine = np.trace(rel, axis1=1, axis2=2) - 1
    return normalize(np.arctan2(sine, cosine))


def distances(x, f, y, g):
    """Exact W1 and absolute centroid shift of two linear CDFs.

    Time starts at zero in both, ends can differ. np.interp extends
    each final value of 1. Split a crossing into two triangles.
    """
    t = np.union1d(x, y)
    d = np.interp(t, x, f) - np.interp(t, y, g)
    a, b = d[:-1], d[1:]
    u, v = np.abs(a), np.abs(b)
    heights = u + v
    cross = a * b < 0
    heights[cross] = (u[cross] ** 2 + v[cross] ** 2) / heights[cross]
    half = np.diff(t) / 2
    return np.array([half @ heights, abs(half @ (a + b))])


def render(models):
    data = json.loads(
        subprocess.check_output(
            ["node", str(bed.HERE / "bed_render.cjs"), str(INTERVALS)]
        )
    )
    report = {}
    for a, item in data.items():
        m = models[a]
        u = np.linspace(0, 1, INTERVALS + 1)
        clock = np.interp(u, bed.TIMES, m["phase"]["separate"])
        if item["seconds"] != m["seconds"]["separate"] or not np.allclose(
            clock, item["clock"], rtol=0, atol=2e-14
        ):
            raise ValueError("Unexpected training profile in animation")
        diag = report[a] = {"max_axis_error": item["maxAxisError"]}
        for name in ("direct", "revised"):
            path, total = angles(item[name])
            coarse, coarse_total = angles(item[name][::2])
            err = 100 * np.abs(path - clock)
            diag[name] = {
                "radians": total,
                "mean_pp": np.mean(err[1:-1]),
                "max_pp": np.max(err),
                "half": path[len(path) // 2],
                "half_grid_radians": coarse_total,
                "half_grid_max_pp": 100 * np.max(np.abs(coarse - path[::2])),
                "phase_101": path[:: INTERVALS // 100].round(7).tolist(),
            }
            m["phase"][name] = path
    return report


def predict(m, known=None):
    """All clocks use typical training times unless duration is revealed."""
    profiles = {k: (k, k if k in m["seconds"] else "separate") for k in m["phase"]}
    if known is None:
        profiles.update(
            separate_pooled_time=("separate", "pooled"),
            pooled_separate_time=("pooled", "separate"),
        )
    for name, (shape, length) in profiles.items():
        f = m["phase"][shape]
        seconds = m["seconds"][length] if known is None else known
        yield name, np.linspace(0, seconds, len(f)), f


def score(models, clips, known, start=0, end=0):
    values = {}
    for clip in clips:
        rates = clip.omega[1 + start : len(clip.omega) - 1 + end]
        y = np.arange(len(rates) + 1) / bed.HZ
        g, _ = normalize(np.linalg.norm(rates, axis=1) / bed.HZ)
        for name, x, f in predict(models[clip.direction], y[-1] if known else None):
            cell = values.setdefault(name, {})
            cell.setdefault((clip.person, clip.direction), []).append(
                distances(x, f, y, g)
            )
    results = {}
    for name, groups in values.items():
        results[name] = np.asarray(
            [
                [np.mean(groups[p, a], axis=0) for a in study.ACTIONS]
                for p in study.pairs(groups)
            ]
        )
    return results


def summarize(errors):
    w1 = {k: v[:, :, 0] for k, v in errors.items()}
    centroid = {k: v[:, :, 1] for k, v in errors.items()}
    if any(np.any(centroid[k] > v + 1e-12) for k, v in w1.items()):
        raise ValueError("Centroid bound violated")
    return {
        "input_minus_others": study.comparison(w1),
        "revised_minus_direct": study.comparison(
            {k: w1[k] for k in ("direct", "revised")}, reference="revised"
        )["direct"],
        "centroid_s": {
            k: dict(
                zip((*study.ACTIONS, "both"), (*v.mean(axis=0), v.mean()), strict=True)
            )
            for k, v in centroid.items()
        },
    }


def evaluate(archive):
    train = bed.observations(bed.load(archive, "Train"))
    if bed.asset(bed.fit(train)) != bed.ASSET.read_text():
        raise ValueError("Unfrozen training fit")
    models = study.clocks(train)
    report = {"intervals": INTERVALS, "trunk": render(models)}
    clips = bed.load(archive, "Test")
    report["test"] = study.coverage(bed.observations(clips))
    for key, known in (("typical", False), ("known", True)):
        errors = score(models, clips, known)
        report[key] = summarize(errors)
        shifts = []
        for lo, hi in product((-1, 0, 1), repeat=2):
            err = score(models, clips, known, lo, hi)
            shifts.append(
                {
                    "start": lo,
                    "end": hi,
                    "w1_s": {k: v[:, :, 0].mean() for k, v in err.items()},
                }
            )
        report[key]["boundary"] = shifts
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = study.rounded(evaluate(args.archive))
    data = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.check:
        if data != OUTPUT.read_text():
            raise SystemExit("Rendered motion scores changed")
    else:
        OUTPUT.write_text(data)
    for key in ("typical", "known"):
        print(key)
        for k, v in result[key]["input_minus_others"].items():
            print(k, v["both"], v.get("both_minus_baseline", ""))
        print(
            "revised - direct",
            result[key]["revised_minus_direct"]["both_minus_baseline"],
        )


if __name__ == "__main__":
    main()
