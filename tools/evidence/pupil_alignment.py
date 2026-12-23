"""Post-hoc timing sensitivity. Only aggregate intervals and losses are saved.

Uses file labels as an extra check after the pre-specified contrast.
No row labels, dates, frame indices or participant keys are exported.
"""

from __future__ import annotations

import argparse
import csv
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

import numpy as np

if __package__:
    from . import pupil as p
else:
    import pupil as p

OUTPUT = Path(__file__).with_suffix(".json")


def gaps(path):
    # All processing of timestamps stays local to this function.
    counters = Counter()
    frames = Counter()
    exclude = set()
    previous = {}
    with path.open(encoding="latin-1", newline="") as f:
        reader = csv.reader(f)
        cols = next(reader)
        pos = [cols.index(c) for c in ("id", "sample_nr", "Original file", "Frame #")]
        for line in reader:
            k, n, t, q = [line[i] for i in pos]
            i = int(n)
            here = datetime.strptime(t.split(".")[0], "%Y%m%d%H%M%S")
            if k in previous:
                j, then, frame = previous[k]
                seconds = int((here - then).total_seconds())
                counters[seconds] += 1
                frames[int(q) - frame] += 1
                if seconds != 10 or i != j + 1:
                    exclude.add((k, i))
            previous[k] = (i, here, int(q))
    return exclude, {
        "seconds": dict(sorted(counters.items())),
        "frame_steps": dict(sorted(frames.items())),
    }


def aligned(rows, keys, phase, bad, radius):
    return windows(rows, keys, phase, bad, -radius, radius)


def windows(rows, keys, phase, bad, first, last):
    """Return common exposure windows. A gap at the first row is outside."""
    if not first <= 0 <= last:
        raise ValueError("The observation must be in the window")
    by = defaultdict(dict)
    for k, g, i, *values in rows:
        if k in keys and phase == g:
            if int(i) in by[k]:
                raise ValueError("Duplicate counter")
            by[k][int(i)] = p.Image(g, int(i), *(p.number(x) for x in values))
    result = []
    for k in keys:
        series = by[k]
        held = []
        for i, s in sorted(series.items()):
            if not s.usable():
                continue
            loc = range(i + first, i + last + 1)
            if any(j not in series or not series[j].exposed() for j in loc):
                continue
            if any((k, j) in bad for j in range(i + first + 1, i + last + 1)):
                continue
            held.append([[s.size, s.age, series[j].lux, series[j].edi] for j in loc])
        if len(held) >= 10:
            result.append(np.array(held))
    return result


def compare(development, test, radius):
    results = {}
    errors = {}
    for j in range(2 * radius + 1):
        train = [b[:, j, :] for b in development]
        beta = p.fit(train, "static")
        err = [p.predict("static", beta, b[:, j, :]) - b[:, j, 0] for b in test]
        mse = np.array([np.mean(e**2) for e in err])
        results[j] = {
            "mse": float(mse.mean()),
            "mae": float(np.mean([np.abs(e).mean() for e in err])),
        }
        errors[j] = mse
    for j, entry in results.items():
        entry["delta_vs_current"] = p.paired(errors[j] - errors[radius])
    return {
        "people": len(test),
        "rows": sum(map(len, test)),
        "by_light_offset_s": {str(10 * (j - radius)): d for j, d in results.items()},
    }


def score(path):
    rows, train, test = p.load(path)
    bad, stats = gaps(path)
    # Mask just the target at any gap. It can still give the next sample its light.
    checked = [(*r[:-2], "NA", r[-1]) if (r[0], int(r[2])) in bad else r for r in rows]
    beta = p.train(checked, train)
    answer = {"adjacent": stats, "development": beta["development"]["rows"]}
    for phase in ("Field", "Lab"):
        pairs, _ = p.extract(checked, test, phase)
        values = p.describe(pairs, beta["coefficients"])
        answer[phase] = {
            "strict_pairs": values["rows"],
            "strict_contrast": values["delta_mse"]["history"],
        }
    # A diagnostic with future data, never use for a demonstration.
    for radius in (1, 3):
        source = aligned(checked, train, "Field", bad, radius)
        for phase in ("Field", "Lab"):
            blocks = aligned(checked, test, phase, bad, radius)
            answer[phase][f"radius{radius}"] = compare(source, blocks, radius)
    return p.tidy(answer)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = score(args.csv)
    p.save(OUTPUT, result, args.check)
    print(result["adjacent"], result["development"])
    for phase in ("Field", "Lab"):
        print(phase, result[phase]["strict_pairs"], result[phase]["strict_contrast"])
        for k in ["radius1", "radius3"]:
            a = result[phase][k]
            print(
                k,
                a["people"],
                a["rows"],
                [d["mse"] for d in a["by_light_offset_s"].values()],
            )
