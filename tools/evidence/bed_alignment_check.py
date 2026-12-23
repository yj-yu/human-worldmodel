"""Independently bracket the onset radii using only time-domain areas.

The inputs are identical to bed_alignment.py, but there are no inverse
CDFs, active sets, root searches or polynomials in this check.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import bed_render as render
else:
    import bed_render as render

bed, study = render.bed, render.study
HERE = Path(__file__).parent
CHECK = HERE / "bed_alignment_check.json"
STEP = 0.001


def bounds(direct, revised, h):
    """Bracket max(revised − direct) between first and last interior grid nodes.

    Both losses are convex in the onset. The revised curve lies below its
    chord. The direct curve lies above both extended neighbouring secants.
    On a cell, let a ≤ b ≤ c be the three successive slopes. Its chord
    gap at fractional position u is at most h min((b-a)u,(c-b)(1-u)),
    at most h (c-a)/4. Add this to the larger endpoint difference.
    """
    if direct.shape != revised.shape or direct.shape[-1] < 4 or h <= 0:
        raise ValueError("Need two losses and an outer sample on each side")
    for loss in (direct, revised):
        slopes = np.diff(loss, axis=-1) / h
        if np.any(np.diff(slopes, axis=-1) < -1e-8):
            raise ArithmeticError("Loss must be convex in the offset")
    slope = np.diff(direct, axis=-1) / h
    gap = h * np.maximum(0, slope[..., 2:] - slope[..., :-2]) / 4
    delta = (revised - direct)[..., 1:-1]
    nodes = np.maximum(delta[..., 1:], delta[..., :-1])
    return np.stack([nodes.max(axis=-1), (nodes + gap).max(axis=-1)], axis=-1)


def bracket(pair, radius, shared):
    n = int(np.floor(radius / STEP))
    center = pair.shape[-1] // 2
    if shared:
        pair = pair.mean(axis=1, keepdims=True)

    def limits(r):
        loss = pair[..., center - r - 1 : center + r + 2]
        return bounds(*loss, STEP).mean(axis=0)

    a, b = limits(n), limits(n + 1)
    if not a[1] < -1e-10 or not b[0] > 1e-10:
        raise ValueError(f"Unresolved bracket {n} ms, {a} then {b}")
    return {
        "below_ms": n,
        "above_ms": n + 1,
        "below_upper_ms": a[1] * 1000,
        "above_lower_ms": b[0] * 1000,
    }


def check(archive):
    expected = json.loads((HERE / "bed_alignment_results.json").read_text())
    models = study.clocks(bed.observations(bed.load(archive, "Train")))
    render.render(models)
    clips = bed.load(archive, "Test")
    results = {}
    for name in ("typical", "known"):
        m = expected[name]
        length = max(int(m[k]["radius_s"] / STEP) for k in ("by_bout", "one_shift")) + 2
        offsets = np.arange(-length, length + 1) * STEP
        errors = {"direct": [], "revised": []}
        for clip in clips:
            speed = np.linalg.norm(clip.omega[1:-1], axis=1) / bed.HZ
            g, _ = render.normalize(speed)
            y = np.arange(len(g)) / bed.HZ
            for key, x, f in render.predict(
                models[clip.direction], y[-1] if name == "known" else None
            ):
                if key in errors:
                    errors[key].append(
                        [render.distances(x + t, f, y, g)[0] for t in offsets]
                    )
        series = np.array([errors["direct"], errors["revised"]])
        if series.shape != (2, 36, len(offsets)):
            raise ValueError("Movement set changed")
        results[name] = {
            k: bracket(series, m[k]["radius_s"], k == "one_shift")
            for k in ("by_bout", "one_shift")
        }
        print(name, results[name])
    return study.rounded(results)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    raw = json.dumps(check(args.archive), indent=2, allow_nan=False) + "\n"
    if args.check:
        if CHECK.read_text() != raw:
            raise SystemExit("Time-domain check changed")
    else:
        CHECK.write_text(raw)
