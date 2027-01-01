"""Two historical PIONEER 2 scenarios for a synthetic empagliflozin arm.

Registry NCT02863328, protocol table 5-1. Actual exposure was conditional
on tolerance and renal function. These are fixed study illustrations only.
The model has no rule for recommending, escalating or stopping treatment.
"""

from __future__ import annotations

import numpy as np

from . import response as r
from .generator import integer

WEEK = 8
DAYS = 52 * 7


def _check(switch):
    if not isinstance(switch, bool):
        raise TypeError("Choose a study scenario")


def change(p, weeks=26, *, switch=True):
    """Carry glucose and HbA1c changes through the two exposure periods.

    Turnover uses interval exposure at each amount. This is separate
    from the finite daily plasma time course below.
    """
    _check(switch)
    weeks = r.number(weeks, 0, 52, "week")
    first = min(WEEK, weeks) if switch else weeks
    df, dh = (np.zeros_like(p["cl"]) for _ in range(2))
    df, dh = r.transition(p, 10, first * r.HOURS, df, dh)
    if weeks > first:
        df, dh = r.transition(p, 25, (weeks - first) * r.HOURS, df, dh)
    return {"delta_fpg": df * r.MM, "delta_a1c": dh, "a1c": p["a1c"] + dh}


def plasma_day(p, day, times, *, switch=True):
    """Finite, once-daily apparent plasma history on a zero-based study day.

    Superpose one-event responses from the current and all earlier days.
    The 24 h endpoint precedes the next event. Opening amount includes
    today's event still in the lag compartment. Apparent dose-equivalent
    masses are in mg, plasma in ng/mL and interval AUC in ng h/mL.
    """
    _check(switch)
    day = integer(day, 0, DAYS - 1, "day")
    t = np.asarray(times)
    n = len(p["cl"])
    if (
        t.ndim != 1
        or not t.size
        or t.dtype.kind not in "ifu"
        or n * (day + 1) * (1 + t.size) > 2_000_000
        or not np.all((0 <= t) & (t <= r.PERIOD))
    ):
        raise ValueError("Expected bounded hours on a single study day")
    index = np.arange(day + 1)
    amounts = np.where((index >= WEEK * 7) & switch, 25.0, 10.0)
    hours = np.r_[0.0, t][None, :] + (day - index[:, None]) * r.PERIOD
    fractions = r._mass(p, hours.reshape(1, -1), False).reshape(
        n, day + 1, t.size + 1, 3
    )
    mass = np.einsum("ndti,d->nti", fractions, amounts)
    opening = mass[:, :1, :].sum(axis=-1)
    depot, central, peripheral = np.moveaxis(mass[:, 1:, :], -1, 0)
    gone = opening - mass[:, 1:, :].sum(axis=-1)
    return {
        "plasma": 1000 * central / p["vc"][:, None],
        "opening": opening,
        "depot": depot,
        "central": central,
        "peripheral": peripheral,
        "eliminated": gone,
        "auc": 1000 * gone / p["cl"][:, None],
    }
