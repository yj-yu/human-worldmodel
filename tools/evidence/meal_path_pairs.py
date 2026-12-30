"""Read paired CGMacros sensor windows in memory. No photos or personal exports."""

from __future__ import annotations

from bisect import bisect_left, bisect_right
from collections import Counter
from itertools import groupby
from statistics import median
from zipfile import ZipFile

import numpy as np

if __package__:
    from . import dual_cgm_data as paired
    from . import meal_path_data as data
    from . import meal_path_model as m
else:
    import dual_cgm_data as paired
    import meal_path_data as data
    import meal_path_model as m


def previous(rows, onset, device):
    pts = []
    for t, items in groupby(rows, key=lambda r: r.time):
        values = [r.values[device] for r in items if 20 <= r.values[device] <= 600]
        if values:
            pts.append(((t - onset) / 60, median(values)))
    return m.day.history(pts)


def extract(rows, onset):
    """Accept a shake only if the earlier day is available on both devices."""
    times = [row.time for row in rows]
    i = bisect_left(times, onset - 1440 * 60)
    j = bisect_left(times, onset)
    k = bisect_right(times, onset + 120 * 60)
    if times[j - 15 : k] != list(range(onset - 15 * 60, onset + 120 * 60 + 1, 60)):
        raise ValueError("Expected an intact paired minute grid")
    obs = np.array([r.values for r in rows[j - 15 : k]], dtype=float).T
    if not ((obs >= 20) & (obs <= 600)).all():
        return "invalid_levels", None
    ctx = [previous(rows[i:j], onset, d) for d in range(2)]
    if any(v is None for v in ctx):
        return "insufficient_day", None
    history = np.array(ctx)
    np.testing.assert_allclose(history[:, 0], np.median(obs[:, :15], axis=1))
    y = obs[:, 15:] - history[:, 0, None]
    return "eligible", (history, y[:, m.hour.MINUTES], y[:, m.HORIZONS])


def read(archive):
    paired.checked(archive, paired.SHA)
    counts = Counter()
    selected = []
    seen = set()
    with ZipFile(archive) as z:
        for name in sorted(z.namelist()):
            if not paired.PATH.fullmatch(name):
                continue
            if name in seen:
                raise ValueError("Repeated input table")
            seen.add(name)
            with z.open(name) as handle:
                rows = paired.rows(handle, counts)
            _, starts = paired.aggregate(rows, counts)
            for recipe, visit in np.argwhere(starts >= 0):
                onset = rows[0].time + int(starts[recipe, visit])
                flag, entry = extract(rows, onset)
                counts[flag] += 1
                if entry is not None:
                    selected.append((len(seen), recipe, *entry))
    expected = (45, 2, 416, 338, 262)
    if (
        tuple(
            counts[k]
            for k in (
                "files",
                "missingConsumptionColumn",
                "breakfasts",
                "matchingBreakfasts",
                "usable",
            )
        )
        != expected
    ):
        raise ValueError("Changed paired shake sample")
    if (
        counts["eligible"] + counts["insufficient_day"] + counts["invalid_levels"]
        != counts["usable"]
    ):
        raise ValueError("Incomplete shake accounting")
    # The simulator expects carbohydrate, fat, protein, fibre in that order.
    b = data.day.data.sim.breakfasts((c, f, p, v) for c, p, f, v in paired.RECIPES)
    ids, recipes, contexts, early, outcomes = map(
        np.asarray, zip(*selected, strict=True)
    )
    body = b[recipes]

    def panel(device):
        return data.Panel(
            m.Prefix(early[:, device], body, contexts[:, device]),
            ids,
            outcomes[:, device],
        )

    return dict(counts), panel(0), panel(1)


def combine(first, second):
    if not np.array_equal(first.ids, second.ids) or not np.array_equal(
        first.prefix.body, second.prefix.body
    ):
        raise ValueError(
            "Paired measurements must have identical person and meal order"
        )

    def both(a, b):
        return np.concatenate((a, b), axis=0)

    a, b = first.prefix, second.prefix
    return data.Panel(
        m.Prefix(
            both(a.changes, b.changes), both(a.body, b.body), both(a.context, b.context)
        ),
        both(first.ids, second.ids),
        both(first.truth, second.truth),
    )
