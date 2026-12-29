"""Population summaries for the motor-order explorer, without participant traces."""

from __future__ import annotations

import base64
from collections import Counter, defaultdict
import json
import zlib

import numpy as np

if __package__:
    from . import motor_sequence as seq
else:
    import motor_sequence as seq

MINIMUM = 5
LEVELS = 1000
CHANNELS = 28  # count, observed (7), Q1, Q3 (3 each), learned and fixed (7 each)
CONTRAST = seq.CONTRASTS.T


def codes_for(order):
    return seq.code(order, seq.TIMES)


def training(scans, fit):
    counts = Counter()
    for s in scans:
        key = 0
        for code, keep in zip(codes_for(s.order), s.keep, strict=True):
            key = (key * 6 + int(code)) % 6**seq.WINDOW
            if keep:
                counts[key] += 1
    if sum(counts.values()) != fit.gram[0, 0]:
        raise ValueError("Inconsistent frame counts")
    return {
        "window": seq.WINDOW,
        "lambda": int(seq.STRENGTH),
        "kernel": seq.response().round(13).tolist(),
        "weights": {k: w.round(11).tolist() for k, w in fit.weights.items()},
        "gram": fit.gram[np.tril_indices(len(fit.gram))].astype(int).tolist(),
        "cross": fit.cross.round(10).tolist(),
        "histories": sorted(counts.items()),
    }


def participants(scans, ids, forecasts):
    """Average repeated visits among available measurements of each person first."""
    records = defaultdict(list)
    for i in ids:
        records[scans[i].person].append(i)
    if len(records) < MINIMUM:
        raise ValueError("Too few people for release")
    data = np.full((len(records), seq.FRAMES, 3, 7), np.nan)
    for j, rows in enumerate(records.values()):
        keep = np.stack([scans[i].keep for i in rows])
        n = keep.sum(axis=0)
        valid = n > 0
        cube = np.stack(
            [
                np.stack([scans[i].observed for i in rows]),
                forecasts["learned"][rows],
                forecasts["fixed"][rows],
            ],
            axis=2,
        )
        signals = np.where(keep[:, :, None, None], cube, 0.0).sum(axis=0)[valid] / n[valid, None, None]
        data[j, valid, :, :4] = signals
        data[j, valid, :, 4:] = signals @ CONTRAST
    return data


def series(data):
    """Publish only frames where at least five distinct people contributed."""
    if data.ndim != 4 or data.shape[1:] != (seq.FRAMES, 3, 7):
        raise ValueError("Inconsistent group array")
    result = np.zeros((seq.FRAMES, CHANNELS), dtype="<i2")
    for i in range(seq.FRAMES):
        points = data[:, i]
        valid = points[np.isfinite(points).all(axis=(1, 2))]
        n = len(valid)
        if n < MINIMUM:
            continue
        median = np.median(valid, axis=0)
        q = np.percentile(valid[:, 0, 4:], [25, 75], axis=0)
        scaled = np.rint(LEVELS * np.concatenate([median[0], q.ravel(), median[1:].ravel()]))
        if len(scaled) != CHANNELS - 1 or np.max(np.abs(scaled)) > 32767:
            raise ValueError("Unexpected channel or signal range")
        result[i, 0] = n
        result[i, 1:] = scaled.astype("<i2")
    return result


def schedules(scans, fit):
    groups = defaultdict(list)
    for j, s in enumerate(scans):
        groups[s.order].append(j)
    published = []

    # Choose order by coverage and cue identity, never response or prediction error.
    def sort_key(order):
        count = len({scans[i].person for i in groups[order]})
        return (-count, tuple((a, seq.CUES.index(c)) for a, _, c in order))

    for order in sorted(groups, key=sort_key):
        rows = groups[order]
        count = len({scans[i].person for i in rows})
        if count < MINIMUM:
            continue
        subset = participants(scans, rows, fit.forecasts)
        table = series(subset)
        instructions = [[a // seq.STEP, b // seq.STEP, seq.CUES.index(c) + 1] for a, b, c in order]
        published.append(
            {
                "people": count,
                "runs": len(rows),
                "blocks": instructions,
                "signals": base64.b64encode(zlib.compress(table.tobytes(), 9)).decode("ascii"),
            }
        )
    return published


def artifacts(scans, summary, fit, forecasts, eligible):
    public = schedules(scans, fit)
    if len(public) != summary["sample"]["shown"]:
        raise ValueError("Browser schedule count mismatch")
    if __package__:
        from . import motor_shape as shape
    else:
        import motor_shape as shape
    compact=np.vstack([shape.design(s.order,"symmetric")[s.keep] for s in scans])
    y=np.vstack([s.observed[s.keep] for s in scans])
    weights=seq.solve(compact.T@compact,compact.T@(y[:,0]-y[:,1]),10.)
    app = {
        "shape":json.loads(shape.FILE.read_text(encoding="utf8")),
        "summary": summary,
        "training": training(scans, fit),
        "schedules": public,
        "scale": LEVELS,
        "columns": CHANNELS,
        "minimum": MINIMUM,
    }
    # High-precision reference data for numerical parity tests are separate
    # from the display lattice. No test row or observed individual trace.
    check = []
    index = {s.order: i for i, s in enumerate(scans)}
    for schedule in public[:1]:
        order = tuple((a * seq.STEP, b * seq.STEP, seq.CUES[c - 1]) for a, b, c in schedule["blocks"])
        x = codes_for(order)
        all_rows = {
            method: (seq.design(x, method) @ b).round(8).tolist() for method, b in fit.weights.items()
        }
        i = index[order]
        allowed = seq.eligible(order)
        if np.any(eligible[i] & ~allowed):
            raise ValueError("Tongue washout must be respected")
        check.append(
            {
                "schedule": schedule["blocks"],
                "symmetric":weights.round(10).tolist(),
                "all": all_rows,
                "frozen": forecasts["learned"][i].round(8).tolist(),
                "eligible": allowed.astype(int).tolist(),
            }
        )
    return {
        seq.io.mt.io.ASSETS
        / "hwm_motor_sequence_data.js": "/* MSC motor population estimates, see tools/atlas/MOTOR_SEQUENCE.md. */\n"
        + "globalThis.HWMStudio.MotorSequenceData=Object.freeze("
        + json.dumps(app, allow_nan=False, separators=(",", ":"))
        + ");\n",
        seq.io.HERE / "motor_sequence_check.json": json.dumps(
            check, allow_nan=False, separators=(",", ":")
        )
        + "\n",
    }
