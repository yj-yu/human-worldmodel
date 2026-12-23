"""Evaluate the single frozen exercise selector on all PPG-DaLiA participants."""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path

import numpy as np

if __package__:
    from . import optical_archive as archive
    from . import optical_data as data
    from . import optical_fit as reporting
    from . import optical_model as model
else:
    import optical_archive as archive
    import optical_data as data
    import optical_fit as reporting
    import optical_model as model

FREEZE = "9c79c956fca5a03206c2d21cf8cf161da12a4413"
DIGEST = "4e21f5b83fc09bfcc11e302eb64b0919db8d3109a5901d6d0cf1ac2c002c0ea7"
OUTPUT = reporting.FIT.with_name("optical_daily.json")
ACTIVITIES = (
    "transition",
    "sitting",
    "stairs",
    "table_soccer",
    "cycling",
    "driving",
    "lunch",
    "walking",
    "working",
)


def frozen():
    blob = reporting.FIT.read_bytes().replace(b"\r\n", b"\n")
    if hashlib.sha256(blob).hexdigest() != DIGEST:
        raise ValueError("Different exercise model")
    return model.Selector(**json.loads(blob)["selector"])


def midpoint(activities, n):
    result = np.full(n, "unknown", dtype="U12")
    at = 4 * (np.arange(n) * data.HOP + data.SIZE // 2)
    for i in np.nonzero(at < len(activities))[0]:
        k = activities[at[i]]
        if np.isfinite(k) and 0 <= k < len(ACTIVITIES) and k == int(k):
            result[i] = ACTIVITIES[int(k)]
    return result


def clock(record):
    """Check synchronization against the released 700 Hz R peaks.

    This check uses a second rate definition. Keep the published labels
    untouched for every score, including windows with duplicated peaks.
    """
    beats = np.unique(record.rpeaks.astype(np.int64))
    start = 700 * data.HOP * np.arange(len(record.label))
    first = np.searchsorted(beats, start)
    last = np.searchsorted(beats, start + 700 * data.SIZE) - 1
    keep = (last - first >= 2) & np.isfinite(record.label)
    a, b = first[keep], last[keep]
    rate = 60 * 700 * (b - a) / (beats[b] - beats[a])
    return len(record.rpeaks) - len(beats), np.abs(rate - record.label[keep])


def prepare(person, record):
    p = data.windows(record.optical, 64)
    a = data.windows(record.acceleration, 32)
    n = min(len(p), len(a), len(record.label))
    x = np.concatenate([p[:n], a[:n]], axis=-1)
    y = record.label[:n]
    use, counts = data.valid(x, y)
    counts.update(
        excess_optical=len(p) - n,
        excess_motion=len(a) - n,
        excess_label=len(record.label) - n,
        mismatched_records=int(len({len(p), len(a), len(record.label)}) > 1),
    )
    if not use.any():
        raise ValueError("No valid windows for a participant")
    subject = np.full(use.sum(), person)
    return model.Series(
        y[use],
        subject,
        subject.copy(),
        midpoint(record.activity, n)[use],
        model.extract(x[use]),
    ), counts


def evaluate(records):
    fit = frozen()
    counts = Counter()
    errors = []
    beats = duplicates = 0
    series = {}
    for person, r in records:
        if person in series:
            raise ValueError("Duplicate participant")
        repeated, difference = clock(r)
        beats += len(r.rpeaks)
        duplicates += repeated
        errors.append(difference)
        series[person], c = prepare(person, r)
        counts.update(c)
    if set(series) != set(archive.PEOPLE):
        raise ValueError("Expected 15 unique participants")
    diffs = np.concatenate(errors)
    s = model.Series.combine([series[i] for i in sorted(series)])
    scores = reporting.evaluate(s, fit.predict(s.peaks), 84272)
    return {
        "evaluation": "10.24432/c53890",
        "data_zip_sha256": archive.SHA,
        "fit_commit": FREEZE,
        "fit_sha256": DIGEST,
        "selection": dict(counts),
        "clock_check": {
            "peaks": beats,
            "duplicates": duplicates,
            "pairs": len(diffs),
            "median_absolute_difference": float(np.median(diffs)),
            "mean_absolute_difference": float(diffs.mean()),
            "p95_absolute_difference": float(np.quantile(diffs, 0.95)),
            "above_10": int((diffs > 10).sum()),
        },
        **scores,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "archive", type=Path, help="UCI zip, inner data.zip or - for stdin"
    )
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = evaluate(archive.read(args.archive))
    reporting.output(OUTPUT, result, args.check)
    print("Window selection", result["selection"])
    print("MAE", {k: m["mae"] for k, m in result["methods"].items()})
    print("Primary contrast", result["contrasts"]["learned_minus_optical"])


if __name__ == "__main__":
    main()
