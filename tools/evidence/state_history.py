"""Five summaries of the part of a recording preceding a 24-bin window.

All fits see the same two-hour sequence. Only the boundary state can
depend on earlier sensor history. Its zero-initialized GRU reads 24 bins.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import stream_data as s
else:
    import stream_data as s


PLAN = "885fe0b09bf75b25373137bbdbe66af5d84b0524"
ARMS = ("coverage", "mean", "spread", "weighted", "summary")
MANIFEST = s.HERE / "state_fits.json"


@dataclass(frozen=True)
class Prefix:
    sensor: np.ndarray
    moments: np.ndarray

    def initial(self, key):
        """Neither an old reading nor its age can enter before Summary."""
        if key not in ARMS:
            raise ValueError("Unknown summary")
        if key == "summary":
            return self.sensor.copy()
        out = s.blank(len(self.sensor))
        if key == "weighted":
            out[:, 4:] = self.sensor[:, 4:]
            return out
        count = self.sensor[:, 8:10]
        out[:, 8:10] = count
        if key in ("mean", "spread"):
            mean, square = self.moments[:, :2], self.moments[:, 2:]
            out[:, 4:6] = count * mean
            out[:, 6:8] = count * (mean**2 if key == "mean" else square)
        return out


def boundary(sessions, index):
    """End of bin step - 24, or a blank state at the recording start."""
    left = index.step - s.STEP
    ids = index.session
    lengths = np.asarray([len(z.series) for z in sessions])
    if (
        np.any(ids < 0)
        or np.any(ids >= len(sessions))
        or np.any(left < 0)
        or np.any(index.step > lengths[ids])
    ):
        raise ValueError("Window outside recording")

    result = s.blank(len(index))
    moments = np.zeros((len(index), 4))
    active = left > 0
    if not active.any():
        return Prefix(result, moments)
    # Processing recordings in a batch does not concatenate them. Read up
    # to the latest required *boundary* only and gather each prefix there.
    width = int(left.max())
    series = np.full((len(sessions), width, 2), np.nan, dtype=float)
    for i, z in enumerate(sessions):
        end = min(width, len(z.series))
        series[i, :end] = z.series[:end]
    at = (ids[active], left[active] - 1)
    _, memory = s.observe(series, states=True)
    result[active] = memory[at]

    finite = np.isfinite(series)
    scaled = (series - s.d.CENTER) / s.d.SCALE
    clipped = np.where(finite, scaled.clip(-3, 3), 0.0)
    # Taking unweighted moments of OBSERVED values means that permuting
    # them within one channel cannot move an old value into a missing bin.
    count = finite.cumsum(1)[at]
    sums = np.concatenate((clipped, clipped**2), axis=2).cumsum(1)[at]
    moments[active] = sums / np.tile(count.clip(min=1), (1, 2))
    return Prefix(result, moments)


@dataclass(frozen=True)
class Window:
    prefix: Prefix
    logs: np.ndarray
    readings: np.ndarray

    def history(self, key, *, restore=12):
        if restore not in (0, 1, 3, 6, 12):
            raise ValueError("Unknown restoration")
        values = self.readings
        if restore != 12:
            values = values.copy()
            values[:, s.STEP - 12 : s.STEP - restore] = np.nan
        return s.inputs(self.logs, values, self.prefix.initial(key))


def window(sessions, index):
    return Window(
        boundary(sessions, index),
        s.gather(sessions, index, -s.STEP, 0, diary=True),
        s.gather(sessions, index, -s.STEP, 0),
    )
