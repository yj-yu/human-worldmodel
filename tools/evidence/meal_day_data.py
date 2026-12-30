"""Retain only three summary inputs per eligible meal in working memory."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import meal_day_model as model
    from . import meal_hour_data as data
else:
    import meal_day_model as model
    import meal_hour_data as data


@dataclass(frozen=True)
class Panel:
    all_meals: data.Meals
    eligible: np.ndarray
    values: np.ndarray
    flow: dict

    def __post_init__(self):
        if (
            self.eligible.dtype != bool
            or self.eligible.shape != self.all_meals.ids.shape
        ):
            raise ValueError("Unaligned eligibility mask")
        if model.summaries(self.values).shape[1] != self.eligible.sum():
            raise ValueError("Unaligned history summaries")

    @property
    def matched(self):
        full = self.all_meals
        return data.Meals(
            *(
                a[self.eligible]
                for a in (full.ids, full.body, full.received, full.truth, full.delayed)
            )
        )


def panel(episodes, windows, flow, expected):
    cases = data.select(episodes)
    if (len(cases.ids), len(np.unique(cases.ids))) != expected:
        raise ValueError("Changed one-hour sample")
    histories = [
        w
        for e, w in zip(episodes, windows, strict=True)
        if data.prefix(e.signal) is not None
    ]
    if len(histories) != len(cases.ids):
        raise ValueError("Missing day summaries")
    keep = np.array([v is not None for v in histories])
    flow = {
        **flow,
        "missing_prefix": len(episodes) - len(cases.ids),
        "insufficient_day": int((~keep).sum()),
    }
    return Panel(cases, keep, np.array([v for v in histories if v is not None]), flow)


def brno(directory, download=False):
    source = data.source
    windows = []
    episodes, flow, scale = source.brno(
        source.release(directory, download),
        on_history=lambda p: windows.append(model.history(p)),
    )
    if scale != source.TO_MG_DL or len(episodes) != 652:
        raise ValueError("Unexpected Brno units or eligibility")
    return panel(episodes, windows, {**flow, "unit_factor": scale}, (642, 58))
