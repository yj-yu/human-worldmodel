"""Two equal oral events twelve hours apart in a published crossover.

This module is for checking plasma trajectories. It does not interpolate
clinical decisions or implement the kinetics of a second compound.
"""

from __future__ import annotations

import numpy as np

from . import response as r
from .generator import integer


def plasma(p, times, *, day=None, split=True):
    """One 24-hour window. Day zero is the first day and None is periodic.

    Each day's total is fixed to the 10 mg study protocol. A split day
    contains two 5 mg inputs. Time 12 h includes the new input in depot.
    Time 24 h is just before the next one. Use apparent oral equivalents
    for all amounts. Area (ng h/mL) follows from clearance and mass loss.
    """
    if type(split) is not bool:
        raise TypeError("Expected a split flag")
    if day is not None:
        day = integer(day, 0, 363, "day")
    t = np.asarray(times)
    n = len(p["cl"])
    if (
        t.ndim != 1
        or t.size == 0
        or t.dtype.kind not in "ifu"
        or not np.all((t >= 0) & (t <= 24))
        or n * (1 + t.size) * (1 if day is None else day + 1) > 2_000_000
    ):
        raise ValueError("Expected bounded hours in a day")
    # The periodic 24 h kernel wraps each input separately. The finite
    # path sums only past impulses. No evening event on day -1 at startup.
    t = np.r_[0.0, t]
    mass = np.zeros((n, len(t), 3))
    for hour in (0.0, 12.0) if split else (0.0,):
        dose = 5.0 if split else 10.0
        elapsed = t - hour
        if day is None:
            mass += dose * r._mass(
                p, np.where(elapsed < 0, elapsed + 24.0, elapsed)[None, :], True
            )
        else:
            history = elapsed[None, :] + np.arange(day + 1)[:, None] * 24.0
            a = r._mass(p, np.maximum(history, 0.0).reshape(1, -1), False).reshape(
                n, day + 1, len(t), 3
            )
            mass += dose * (a * (history >= 0)[None, :, :, None]).sum(axis=1)
    opening = mass[:, :1, :].sum(axis=-1)
    added = 5.0 * (t[1:] >= 12.0) * split
    gone = opening + added - mass[:, 1:, :].sum(axis=-1)
    depot, central, peripheral = np.moveaxis(mass[:, 1:, :], -1, 0)
    return {
        "opening": opening,
        "added": np.broadcast_to(added, depot.shape),
        "plasma": 1000 * central / p["vc"][:, None],
        "depot": depot,
        "central": central,
        "peripheral": peripheral,
        "eliminated": gone,
        "auc": 1000 * gone / p["cl"][:, None],
    }
