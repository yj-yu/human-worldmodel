"""Aggregate streaming forecast errors without exporting any trajectories."""

from __future__ import annotations

import numpy as np

if __package__:
    from . import history_score as paired
    from . import stream_data as s
else:
    import history_score as paired
    import stream_data as s

SEED = 26817
END = np.subtract(s.d.ENDPOINTS, 1)
SIGNALS = ("glucose", "pulse")
RESET = "stream_reset"
S, W, C, B = s.ARMS


def times(sessions, index):
    return np.asarray([item.start for item in sessions])[index.session] + index.step


def strata(sessions, index):
    later = index.step >= s.DAY
    clock = times(sessions, index) % s.DAY
    night = clock < 72
    gap = ~np.isfinite(s.gather(sessions, index, -6, 0)).all((1, 2))
    return {
        "primary": later,
        "all": np.ones(len(index), bool),
        "first_day": ~later,
        "days_2_3": later & (index.step < 3 * s.DAY),
        "later_days": index.step >= 3 * s.DAY,
        "night": later & night,
        "day": later & ~night,
        "recent_gap": later & gap,
        "no_gap": later & ~gap,
    }


def paired_summary(delta):
    if delta.shape[1:] != (3, 2) or len(delta) < 5:
        raise ValueError("Expected at least five complete participant summaries")

    def limits(values):
        return paired.contrast(values, seed=SEED)

    return {
        "scaled": limits((delta / s.d.SCALE).mean((1, 2))),
        **{key: limits(delta[:, :, j].mean(1)) for j, key in enumerate(SIGNALS)},
    }


def person_errors(people, observed, forecasts, select):
    if (
        observed.shape != (len(people), 3, 2)
        or select.shape != (len(people),)
        or select.dtype != np.dtype("bool")
    ):
        raise ValueError("Wrong target or eligibility layout")
    if any(
        z.shape != observed.shape or not np.isfinite(z).all()
        for z in forecasts.values()
    ):
        raise ValueError("Invalid forecast")
    eligible = np.isfinite(observed) & select[:, None, None]
    candidates, person = np.unique(people, return_inverse=True)
    cells = np.zeros((len(candidates), 3, 2), dtype=np.int64)
    np.add.at(cells, person, eligible)
    keep = (cells > 0).all((1, 2))
    data = {}
    for key, values in forecasts.items():
        costs = np.zeros(cells.shape)
        np.add.at(costs, person, np.where(eligible, np.abs(values - observed), 0))
        data[key] = costs[keep] / cells[keep]
    counts = {
        "issued": int(select.sum()),
        "people_issued": len(np.unique(people[select])),
        "people": int(keep.sum()),
        "available": cells.sum(0),
        "used": cells[keep].sum(0),
    }
    return counts, data


def summary(people, observed, forecasts, select):
    out, error = person_errors(people, observed, forecasts, select)
    if out["people"] < 5:
        return out
    out["mae"] = {
        k: {"scaled": (z / s.d.SCALE).mean(), "horizons": z.mean(0)}
        for k, z in error.items()
    }
    contrasts = {S + "_minus_" + k: error[S] - z for k, z in error.items() if k != S}
    if C in error and B in error:
        contrasts["basic_carry"] = error[C] - error[B]
        contrasts["window_moments"] = error[W] - error[B]
        contrasts["carry_difference"] = error[S] - error[W] - (error[C] - error[B])
    out["changes"] = {k: paired_summary(v) for k, v in contrasts.items()}
    return out
