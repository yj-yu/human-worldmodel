"""Compare hidden carry with summaries at exactly the same issue times.

For Stream, fork from the observed state just *before* the last 24 bins.
This permits all seven methods to replay exactly the same masked window.
A separate check compares this calculation with the original full scan.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import state_history as h
    from . import stream_forward as f
else:
    import state_history as h
    import stream_forward as f

s = h.s
ARMS = (s.WINDOW, *h.ARMS, s.STREAM)


def hidden(sessions, index, nets):
    """Never use Python negative indexing to represent an empty prefix."""
    x, _ = s.history(sessions, index, True)
    states = f.feed(nets, x, "H", s.STREAM, keep=True)
    before = np.zeros((len(nets), len(index), s.m.HIDDEN), dtype=np.float32)
    earlier = index.step > s.STEP
    ids = index.session
    end = index.step - 1
    before[:, earlier] = states[:, ids[earlier], end[earlier] - s.STEP]
    return before, states[:, ids, end]


@dataclass(frozen=True)
class Encoder:
    key: str
    nets: list
    before: np.ndarray | None = None
    full: np.ndarray | None = None

    def recent(self, window, count):
        if count not in f.RESTORE:
            raise ValueError("Invalid restoration")
        if self.key == s.WINDOW:
            values = window.readings.copy()
            if count < 12:
                values[:, -12 : s.STEP - count] = np.nan
            return s.inputs(window.logs, values)
        return window.history(
            "summary" if self.key == s.STREAM else self.key, restore=count
        )

    def branch(self, sessions, index, window, count=12):
        x, memory = self.recent(window, count)
        start = f.feed(self.nets, x, "H", s.WINDOW, self.before)
        origin = f.Encoded(start, memory)
        if self.key == s.STREAM and count == 12:
            np.testing.assert_allclose(start, self.full, rtol=0, atol=2e-5)
        return f.predict(sessions, index, self.nets, s.WINDOW, origin, "H")

    def subset(self, mask):
        if self.before is None:
            return self
        return Encoder(self.key, self.nets, self.before[:, mask], self.full[:, mask])


def encoder(sessions, index, key, weights):
    if key not in ARMS:
        raise ValueError("Unknown arm")
    nets = f.models(weights, s.WINDOW)
    if key == s.STREAM:
        return Encoder(key, nets, *hidden(sessions, index, nets))
    return Encoder(key, nets)


def subset(window, mask):
    older = window.prefix
    return h.Window(
        h.Prefix(older.sensor[mask], older.moments[mask]),
        window.logs[mask],
        window.readings[mask],
    )
