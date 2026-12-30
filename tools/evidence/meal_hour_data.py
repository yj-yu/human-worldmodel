"""Isolate input windows in memory. Keep participant and meal records private."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import meal_hour_model as m
    from . import meal_sensor_model as sim
    from . import sensor_sources as source
else:
    import meal_hour_model as m
    import meal_sensor_model as sim
    import sensor_sources as source


@dataclass(frozen=True)
class Meals:
    ids: np.ndarray
    body: np.ndarray
    received: np.ndarray
    truth: np.ndarray
    delayed: np.ndarray

    def __post_init__(self):
        n = len(self.ids)
        if (
            self.ids.shape != (n,)
            or self.truth.shape != (n,)
            or self.body.shape != (n, 8)
            or self.received.shape != (n, 3)
            or self.delayed.shape != (n, 3)
        ):
            raise ValueError("Misaligned meal panel")
        if (
            not np.isfinite(self.truth).all()
            or not np.isfinite(self.body).all()
            or not np.isfinite(self.received).all()
        ):
            raise ValueError("Incomplete primary comparison")
        have = np.isfinite(self.delayed)
        if not (have.all(axis=1) | np.isnan(self.delayed).all(axis=1)).all():
            raise ValueError(
                "Only complete delayed prefixes can enter the sensitivity check"
            )

    @property
    def reference(self):
        return self.body[:, [0, 1, 3, 7]]

    @property
    def available(self):
        return np.isfinite(self.delayed).all(axis=1)


def prefix(signal, delay=0):
    """Use the final sample no later than each cutoff. Do not use targets."""
    if delay not in (0, 5):
        raise ValueError("Unknown reporting delay")
    times, changes = np.asarray(signal).T
    if not np.isfinite(times).all() or not np.all(np.diff(times) > 0):
        raise ValueError("Expect strictly ordered observations")
    right = np.asarray(m.MINUTES) - delay
    ix = np.searchsorted(times, right, side="right") - 1
    if (ix < 0).any() or (times[ix] <= right - 5).any():
        return None
    v = changes[ix]
    return v if np.isfinite(v).all() else None


def select(episodes):
    keep = []
    early = []
    delayed = []
    for case in episodes:
        now = prefix(case.signal)
        if now is None:
            continue
        late = prefix(case.signal, 5)
        keep.append(case)
        early.append(now)
        delayed.append(late if late is not None else np.full(3, np.nan))
    if not keep:
        raise ValueError("No complete early observations")
    # This call sends four nutrient totals to the simulator. No readings,
    # person identifiers, dates or targets leave the Python process.
    paths = sim.breakfasts(e.food for e in keep)
    return Meals(
        np.array([e.person for e in keep]),
        paths,
        np.array(early),
        np.array([e.target[1] for e in keep]),
        np.array(delayed),
    )


def brno(directory, download=False):
    episodes, flow, scale = source.brno(source.release(directory, download))
    if (len(episodes), scale) != (652, source.TO_MG_DL):
        raise ValueError("Unexpected Brno release")
    cases = select(episodes)
    if len(cases.ids) != 642 or len(set(cases.ids)) != 58:
        raise ValueError("Changed one-hour eligibility")
    return cases, {
        **flow,
        "missing_prefix": len(episodes) - len(cases.ids),
        "unit_factor": scale,
    }


def bath_baseline(cases):
    """Evaluate an already frozen method. It never supplies Brno parameters."""
    import json
    from hashlib import sha256

    spec = sim
    saved = spec.FIT.read_bytes()
    digest = "360eeaebc4e03b742fde798dd7eadfe89c5ca4d915f90003576636507a8e0098"
    if sha256(saved).hexdigest() != digest:
        raise ValueError("Unexpected Bath fit")
    fit = json.loads(saved)["moments"]

    def predict(x, b):
        values, bands = spec.apply(fit, x[:, :2], b)
        return values[spec.MAIN][:, -1], bands[spec.MAIN][:, -1]

    now, r = predict(cases.received, cases.body)
    keep = cases.available
    later, _ = predict(cases.delayed[keep], cases.body[keep])
    return now, r, later
