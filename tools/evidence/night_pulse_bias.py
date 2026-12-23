"""Post hoc awake-reference sensitivity of a fixed sleep offset.

For an observed sleep minus wake difference d, the baseline wake estimate
misses by b. The error difference for the fixed negative offset c versus
zero is abs(b+c-d)-abs(b-d). It is nonincreasing in b. Thus on a box of
arbitrary, person-specific errors in [-a,a], the two extremal means are
obtained by setting every b to a or every b to -a. Aggregate only.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import night_pulse_ecg as ecg
    from . import night_pulse_model as model
    from . import night_pulse_study as study
else:
    import night_pulse_ecg as ecg
    import night_pulse_model as model
    import night_pulse_study as study

OUTPUT = model.data.HERE / "night_pulse_bias.json"


def difference(gaps, c, b):
    errors = b - gaps
    return np.abs(errors + c) - np.abs(errors)


def roots(gaps, c):
    """Return the entire interval where mean absolute errors tie."""
    if c >= 0 or not len(gaps) or not np.all(np.isfinite(gaps)):
        raise ValueError("Need finite differences and a negative offset")
    # Between adjacent knots the loss difference is affine.
    knots = np.unique(np.r_[gaps, gaps - c])
    vals = np.array([difference(gaps, c, b).mean() for b in knots])
    zero = np.flatnonzero(np.abs(vals) < 1e-12)
    if len(zero):
        return knots[zero[0]], knots[zero[-1]]
    i = np.flatnonzero(vals < 0)[0]
    threshold = np.interp(0, vals[i - 1 : i + 1][::-1], knots[i - 1 : i + 1][::-1])
    return threshold, threshold


def bounds(nights, c):
    gaps = np.array([model.gaps(n)[0] for n in nights if n.eligible])
    gaps = gaps[np.isfinite(gaps)]
    curve = {
        str(b): float(difference(gaps, c, b).mean())
        for b in (-5, -3, -2, -1, 0, 1, 2, 3, 5)
    }
    intervals = np.array([roots(np.delete(gaps, i), c) for i in range(len(gaps))])
    actual = roots(gaps, c)
    # Substitute early medians for the unknown nighttime wake mean. The
    # measured interval includes any stages. Do not call it an awake sample.
    delta = []
    for n in nights:
        y = n.bpm
        slept = y[n.mask & (n.stages > 0)]
        if n.eligible and len(slept) and np.any(n.mask & (n.stages == 0)):
            delta.append(slept.mean() - n.level)
    sample = np.array(delta)
    return {
        "people": len(gaps),
        "threshold": list(actual),
        "omit_one_range": [intervals.min(), intervals.max()],
        "sensitivity": curve,
        "initial_level": {
            "fixed_mae": np.abs(sample - c).mean(),
            "unchanged_mae": np.abs(sample).mean(),
            "difference": study.paired(difference(sample, c, 0.0)),
        },
    }


def evaluate(wrist, boston):
    c = study.frozen()["contrasts"]["bpm"][0]
    watch = model.data.read(wrist, "test")
    hospital = [ecg.read(paths[0])[0][0] for paths in ecg.records(boston)]
    return study.rounded(
        {"offset": c, "wrist": bounds(watch, c), "ecg": bounds(hospital, c)}
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("wrist", type=Path)
    p.add_argument("boston", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    result = evaluate(args.wrist, args.boston)
    text = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.check:
        if OUTPUT.read_text() != text:
            raise SystemExit("Bias analysis changed")
    else:
        OUTPUT.write_text(text)
    print(result)


if __name__ == "__main__":
    main()
