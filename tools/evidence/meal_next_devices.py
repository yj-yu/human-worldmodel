"""Quarter-hour transfer across individual Shanghai recordings.

Only the timestamp and two device fields enter the in-memory calculation.
An available meter check changes the scoring subset, never the prediction.
"""

from __future__ import annotations

import io
import zipfile
from collections import Counter
from datetime import datetime

import numpy as np

if __package__:
    from . import meal_next_model as m
    from . import meal_next_score as score
    from . import sensor_gap_source as source
else:
    import meal_next_model as m
    import meal_next_score as score
    import sensor_gap_source as source


def numeric(value):
    return float(value) if source.number(value) else np.nan


def recording(sheet, counts):
    """Return elapsed integer minutes. Keep visits and their origins separate."""
    header = tuple(v.strip() for v in sheet[0])
    counts["records"] += 1
    if header == ("Date", "CGM", "CBG"):
        counts["missing_units"] += 1
        return None
    if header != source.HEADERS:
        raise ValueError("Unexpected measurement header")
    origin = last = None
    levels = {}
    for stamp, sensor, meter in sheet[1:]:
        if stamp is None and sensor is None and meter is None:
            continue
        if not isinstance(stamp, datetime) or (last is not None and stamp <= last):
            raise ValueError("Need an ordered measurement clock")
        if origin is None:
            origin = stamp
        last = stamp
        minute, remaining = divmod((stamp - origin).total_seconds(), 60)
        if remaining:
            raise ValueError("Unexpected timestamp resolution")
        counts["timed"] += 1
        if not source.number(sensor):
            counts["no_sensor"] += 1
            continue
        levels[int(minute)] = (float(sensor), numeric(meter))
    return levels


def windows(levels, counts):
    """History indices are [t−1500, t−75) on the exact 15-minute grid."""
    prior = []
    checkpoints = []
    readings = []
    for t in levels:
        if t < 60 or not (t - 30 in levels and t - 15 in levels and t + 15 in levels):
            counts["no_grid"] += 1
            continue
        series = np.array(
            [
                levels[j][0] if j in levels else np.nan
                for j in range(t - 1500, t - 75, 15)
            ]
        )
        if np.isfinite(series).sum() < m.SPEC["minimum"]:
            counts["short_day"] += 1
            continue
        if np.isfinite(m.windows(series)).all(axis=1).sum() < m.SPEC["windows"]:
            counts["few_windows"] += 1
            continue
        prior.append(series)
        checkpoints.append([levels[t + delta][0] for delta in (-30, -15, 0, 15)])
        readings.append(levels[t + 15][1])
    if not prior:
        return None
    counts["eligible_records"] += 1
    counts["eligible"] += len(prior)
    counts["meter"] += int(np.isfinite(readings).sum())
    return np.array(prior), np.array(checkpoints), np.array(readings)


def device_check(ids, forecasts, observed, meter):
    good = np.isfinite(meter)
    people = ids[good]
    n = len(np.unique(people))
    if n < 2:
        raise ValueError("No paired meter sample")
    draws = score.sample(n)

    def by_person(prediction, target):
        loss = abs(prediction[good, 0] - target[good])
        return score.common.participant_mean(people, loss)

    a = {k: by_person(v, observed) for k, v in forecasts.items()}
    b = {k: by_person(v, meter) for k, v in forecasts.items()}

    def compare(k):
        return {
            "sensor": score.common.contrast(a[k], a["hold"], draws),
            "meter": score.common.contrast(b[k], b["hold"], draws),
            "meter_minus_sensor": score.common.contrast(
                b[k] - b["hold"], a[k] - a["hold"], draws
            ),
        }

    return {
        "people": n,
        "checks": len(people),
        "mae": {k: {"sensor": a[k].mean(), "meter": b[k].mean()} for k in forecasts},
        "vs_hold": {k: compare(k) for k in forecasts if k != "hold"},
    }


def evaluate(raw, group, saved):
    if group not in source.EXPECTED:
        raise ValueError("Unknown recording group")
    counts = Counter()
    people = {}
    ids = []
    emitted = []
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        for name in sorted(z.namelist()):
            match = source.RECORD.fullmatch(name)
            if not match or match[1] != group:
                continue
            person = people.setdefault(match[2], len(people))
            values = recording(
                source.rows(z.read(name), name.endswith(".xlsx")), counts
            )
            if values is None:
                continue
            output = windows(values, counts)
            if output is None:
                continue
            ids.extend([person] * len(output[0]))
            emitted.append(output)
    if (counts["records"], len(people)) != source.EXPECTED[group]:
        raise ValueError("Unexpected source manifest")
    if counts["timed"] != sum(
        counts[k]
        for k in ("no_sensor", "no_grid", "short_day", "few_windows", "eligible")
    ):
        raise ValueError("Inconsistent recording counts")
    prior, steps, meter = (
        np.concatenate(parts, axis=0) for parts in zip(*emitted, strict=True)
    )
    past = m.summarize(prior)
    output = m.predict(past, steps[:, None, :3], saved["pooled"])
    half = {k: past.spread * mult for k, mult in saved["factor"].items()}
    people_ids = np.array(ids)
    return {
        "flow": {**counts, "people": len(people)},
        "all": score.report(people_ids, steps[:, 3:], steps[:, 2:3], output, half),
        "meter": device_check(people_ids, output, steps[:, 3], meter),
    }
