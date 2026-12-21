"""Re-evaluate the same prefix after changing only the late meal amounts.

No fitting or recalibration. The observer sees two independent streams per
episode. Neither stream has the other device or the glucose target.
"""

from __future__ import annotations

from dataclasses import dataclass, fields

import numpy as np

from human_worldmodel.learning.observer import Memory, Observer

if __package__:
    from . import arrival_pair_data as data
else:
    import arrival_pair_data as data

# Minutes relative to the logged breakfast. Each limit is exclusive.
CUT = {"guard": (15, 30), "start": (0, 30), "pre": (-15, 30), "both": (-15, -15)}
METHODS = ("reported", "midpoint", "exchanged", "omit", "now", "hold")
ALTS = (3, 1, 2)
START = data.HISTORY
ISSUE = data.BINS
LAST = ISSUE + data.PRED


@dataclass(frozen=True)
class Estimate:
    location: np.ndarray  # issue, device
    radius: np.ndarray


@dataclass(frozen=True)
class Forecasts:
    reported: Estimate
    exchanged: dict[int, Estimate]
    midpoint: dict[int, Estimate]
    omit: Estimate
    now: Estimate
    hold: np.ndarray

    def locations(self, alt):
        return {
            "reported": self.reported.location,
            "midpoint": self.midpoint[alt].location,
            "exchanged": self.exchanged[alt].location,
            "omit": self.omit.location,
            "now": self.now.location,
            "hold": self.hold,
        }


def inputs(issues, condition):
    clock = np.repeat([z.minute for z in issues], 2)
    rows = np.stack([z.values for z in issues])
    if rows.shape != (len(issues), ISSUE, 3) or not np.isfinite(clock).all():
        raise ValueError("Malformed prefix")
    g, p = CUT[condition]
    rows[:, START + g // 5 :, :2] = np.nan
    rows[:, START + p // 5 :, 2] = np.nan
    y = np.stack([rows[:, :, [i, 2]] for i in (0, 1)], axis=1).reshape(-1, ISSUE, 2)
    return clock, y


def held(y):
    index = np.where(np.isfinite(y[:, :, 0]), np.arange(y.shape[1]), -1).max(axis=1)
    if (index < 0).any():
        raise ValueError("No valid pre-issue CGM")
    return y[np.arange(len(y)), index, 0].reshape(-1, 2)


def conditions(issues):
    gram = data.DOSES[[z.recipe for z in issues]]
    out = {
        "reported": (gram, START),
        "omit": (np.zeros_like(gram), START),
        "now": (gram, ISSUE),
    }
    for alt in ALTS:
        midpoint = (data.DOSES[0] + data.DOSES[alt]) / 2
        swapped = data.DOSES[[alt if z.recipe == 0 else 0 for z in issues]]
        out["midpoint", alt] = (np.broadcast_to(midpoint, gram.shape), START)
        out["exchanged", alt] = (swapped, START)
    return out


def rollout(model, start, state, clock, y, meal):
    grams, onset = meal
    rate = np.repeat(grams, 2, axis=0) / 3
    for step in range(start, LAST):
        state, pred = model.advance(
            state,
            clock + (step - START) * 5,
            grams=rate if onset <= step < onset + 3 else (0.0, 0.0, 0.0),
            known=(step < ISSUE, False),
            observed=y[:, step] if step < ISSUE else None,
        )
    return Estimate(pred.mean[:, 0].reshape(-1, 2), pred.radius[:, 0].reshape(-1, 2))


def run(issues, condition="guard"):
    clock, y = inputs(issues, condition)
    model = Observer.public()
    initial = Memory.blank(len(y))
    state = initial
    for step in range(START):
        state, _ = model.advance(
            state, clock + (step - START) * 5, known=(True, False), observed=y[:, step]
        )
    checkpoint = [getattr(state, field.name).copy() for field in fields(state)]
    cases = conditions(issues)
    forecasts = {
        k: rollout(model, START, state, clock, y, meal) for k, meal in cases.items()
    }
    complete = rollout(model, 0, initial, clock, y, cases["reported"])
    for item in fields(complete):
        if not np.array_equal(
            getattr(complete, item.name), getattr(forecasts["reported"], item.name)
        ):
            raise ValueError(
                "Replaying from the breakfast differs from timely ingestion"
            )
    if any(
        not np.array_equal(orig, getattr(state, k.name))
        for orig, k in zip(checkpoint, fields(state), strict=True)
    ):
        raise ValueError("Shared state was modified by a branch")
    return Forecasts(
        forecasts["reported"],
        {alt: forecasts["exchanged", alt] for alt in ALTS},
        {alt: forecasts["midpoint", alt] for alt in ALTS},
        forecasts["omit"],
        forecasts["now"],
        held(y),
    )
