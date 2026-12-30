"""Use the earlier Brno and Duke cohorts with three additional scoring times."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import meal_day_data as day
    from . import meal_path_model as m
else:
    import meal_day_data as day
    import meal_path_model as m


@dataclass(frozen=True)
class Panel:
    prefix: m.Prefix
    ids: np.ndarray
    truth: np.ndarray
    delayed: np.ndarray | None = None

    def __post_init__(self):
        n = len(self.prefix.body)
        if (
            self.ids.shape != (n,)
            or self.truth.shape != (n, 4)
            or not np.isfinite(self.truth).all()
        ):
            raise ValueError("Need four outcomes per meal and person keys")
        a = self.delayed
        if a is not None and (
            a.shape != (n, 3)
            or not (np.isfinite(a).all(axis=1) | np.isnan(a).all(axis=1)).all()
        ):
            raise ValueError("The shifted prefix must be complete or absent")

    def take(self, mask):
        return Panel(
            self.prefix.take(mask),
            self.ids[mask],
            self.truth[mask],
            self.delayed[mask] if self.delayed is not None else None,
        )


def targets(episode):
    """The original +120 target can lie just past the end of the signal."""
    times, changes = episode.signal.T
    if not np.all(np.diff(times) > 0) or not np.isfinite(episode.signal).all():
        raise ValueError("Expected ordered signal")
    values = []
    for minute in m.HORIZONS[:-1]:
        i = int(np.argmin(np.abs(times - minute)))
        if abs(times[i] - minute) > 2.5:
            return None
        values.append(changes[i])
    return [*values, episode.target[1]]


def aligned(episodes, windows, flow, prior_count, original_count):
    old = day.panel(episodes, windows, flow, original_count)
    if len(old.values) != prior_count:
        raise ValueError("Changed day eligibility")
    matches = [
        e
        for e, ctx in zip(episodes, windows, strict=True)
        if ctx is not None and day.data.prefix(e.signal) is not None
    ]
    base = old.matched
    if [e.person for e in matches] != list(base.ids):
        raise ValueError("Inconsistent episode order")
    y = [targets(e) for e in matches]
    keep = np.array([row is not None for row in y])
    truth = np.asarray([r for r in y if r is not None])
    if not np.array_equal(truth[:, -1], base.truth[keep]):
        raise ValueError("Inconsistent two-hour labels")
    p = m.Prefix(base.received[keep], base.body[keep], old.values[keep])
    return Panel(p, base.ids[keep], truth, base.delayed[keep]), {
        **old.flow,
        "with_history": prior_count,
        "missing_intermediate": int((~keep).sum()),
        "complete_paths": int(keep.sum()),
    }


def brno(directory, download=False):
    source = day.data.source
    windows = []
    episodes, flow, scale = source.brno(
        source.release(directory, download),
        on_history=lambda p: windows.append(m.day.history(p)),
    )
    if len(episodes) != 652 or scale != source.TO_MG_DL:
        raise ValueError("Unexpected units or Brno release")
    return aligned(episodes, windows, {**flow, "unit_factor": scale}, 597, (642, 58))
