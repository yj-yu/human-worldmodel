"""Sensor streams for the four predeclared memory conditions.

Only this module reads the two releases. Training eligibility uses complete
targets. Evaluation eligibility is defined by observations up to issuance.
No label, including a signal used later, enters its own forecasting branch.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import rollout_replay as replay
else:
    import rollout_replay as replay

d, m, base = replay.data, replay.model, replay.train
PLAN = "9fa931fc8bf95bbde80ced7161bc16488a19f389"
HERE = Path(__file__).resolve().parent
MANIFEST = HERE / "stream_fits.json"
STREAM, WINDOW, CARRY, BASIC = ARMS = (
    "stream",
    "window",
    "stream_basic",
    "window_basic",
)
MODE = ("H", "F", "M")
STEP = d.HISTORY
DAY = 288
BLOCK = 48
DECAY = 2 ** (-1 / 144)
PRIOR = 24
EXTRA = (
    "slow_glucose",
    "slow_pulse",
    "square_glucose",
    "square_pulse",
    "coverage_glucose",
    "coverage_pulse",
)
WIDTH = len(d.INPUTS) + len(EXTRA)
CONFIG = {
    "past": [0.5, 0.25, 0.25],
    "future": [0.4, 0.4, 0.2],
    "order": list(MODE),
    "block": BLOCK,
    "clip": 1.0,
    "decay": 0.001,
    "lr": 0.003,
    "seeds": list(m.SEEDS),
    "epochs": 16,
    "hidden": m.HIDDEN,
    "half_life_bins": 144,
    "shrinkage_bins": PRIOR,
    "moment_limit": 3,
}


def continuous(arm):
    if arm not in ARMS:
        raise ValueError("Unknown memory arm")
    return arm in (STREAM, CARRY)


def columns(arm):
    if arm not in ARMS:
        raise ValueError("Unknown memory arm")
    return d.INPUTS + (EXTRA if arm in (STREAM, WINDOW) else ())


def visibility(mode, width=WIDTH):
    if mode not in MODE or width < len(d.COLUMNS):
        raise ValueError("Unknown visibility policy")
    keep = np.ones(width, dtype=np.float32)
    if mode == "H":
        keep[2:16] = 0
    elif mode == "M":
        keep[6:12] = 0
        keep[14:16] = 0
    return keep


def digest(path):
    return sha256(Path(path).read_bytes()).hexdigest()


def stamp(sessions):
    code = sha256()
    for s in sessions:
        code.update(
            np.asarray([s.person, s.start, len(s.series)], dtype="<i8").tobytes()
        )
        code.update(np.nan_to_num(s.series, nan=-1.0).astype("<f4").tobytes())
        code.update(s.diary.astype("<f4").tobytes())
    return code.hexdigest()


def eligible(s, train):
    if train:
        return d.origins(s.start, s.series, Counter())
    first = STEP + (-(s.start + STEP)) % 6
    positions = np.arange(first, len(s.series) + 1, 6)
    valid = np.isfinite(s.series)
    history = valid[positions[:, None] + np.arange(-STEP, 0)]
    return positions[history[:, -1].all(1) & (history.sum(1) >= 18).all(1)]


def load(directory, external=False):
    sessions = []

    def collect(*args):
        sessions.append(replay.Session(*args))

    w, counts = (d.external if external else d.brno)(directory, on_session=collect)
    expected = (
        (15, 15, 35801, 4256, 3759, 3795)
        if external
        else (56, 60, 173604, 24083, 21659, 22006)
    )
    issues = np.concatenate([eligible(s, False) for s in sessions])
    actual = (
        counts["people"],
        len(sessions),
        sum(len(s.series) for s in sessions),
        len(issues),
        int((issues >= DAY).sum()),
        len(w.people),
    )
    if actual != expected:
        raise ValueError(f"Changed recording membership {actual}")
    for s in sessions:
        origins, _, _ = replay.issue(s, s.arrival(False))
        if not np.array_equal(eligible(s, False) + s.start, origins):
            raise ValueError("Replay eligibility changed")
    if not external:
        index = locations(sessions, True)
        if not (
            np.array_equal(w.people, index.people)
            and np.array_equal(
                w.readings, gather(sessions, index, -STEP, STEP), equal_nan=True
            )
            and np.array_equal(w.logs, gather(sessions, index, -STEP, STEP, diary=True))
        ):
            raise ValueError("Training examples changed")
    return sessions, w


@dataclass(frozen=True)
class Locations:
    session: np.ndarray
    people: np.ndarray
    step: np.ndarray

    def subset(self, flag):
        return Locations(self.session[flag], self.people[flag], self.step[flag])

    def __len__(self):
        return len(self.step)


def locations(sessions, train):
    steps = [eligible(s, train) for s in sessions]
    index = np.repeat(np.arange(len(sessions)), list(map(len, steps)))
    return Locations(
        index, np.asarray([s.person for s in sessions])[index], np.concatenate(steps)
    )


def gather(sessions, idx, left, right, *, diary=False):
    """Targets may be past the session end. Only diary clocks extrapolate."""
    shape = (len(idx), right - left, len(d.COLUMNS) if diary else 2)
    out = np.full(shape, np.nan, dtype=np.float32)
    for i, s in enumerate(sessions):
        selected = idx.session == i
        steps = idx.step[selected, None] + np.arange(left, right)
        if not steps.size:
            continue
        if steps.min() < 0:
            raise ValueError("Before session")
        values = s.diary if diary else s.series
        z = values[steps.clip(max=len(values) - 1)]
        overflow = steps >= len(values)
        if diary:
            # Neither the availability of labels nor a continuation of the
            # last action is implied by a missing diary beyond the recording.
            angle = (2 * np.pi / 288) * ((s.start + steps[overflow]) % 288)
            z[overflow] = 0
            z[overflow, :2] = np.column_stack([np.sin(angle), np.cos(angle)])
        else:
            z[overflow] = np.nan
        out[selected] = z
    return out


def rectangular(sessions):
    """Right padding is never allowed to select an output."""
    length = max(len(s.series) for s in sessions)
    series = np.full((len(sessions), length, 2), np.nan, dtype=np.float32)
    diary = np.zeros((len(sessions), length, len(d.COLUMNS)), dtype=np.float32)
    for i, s in enumerate(sessions):
        series[i, : len(s.series)] = s.series
        diary[i, : len(s.series)] = s.diary
    return series, diary


def blank(n):
    # Held levels, ages in bins, sum, square sum and effective count.
    state = np.zeros((n, 10), dtype=np.float64)
    state[:, 2:4] = STEP
    return state


def observe(series, initial=None, *, states=False):
    """Deterministic statistics updated at observation time, in float64.

    The feature tensor is float32 like the original training inputs.
    A NaN is a missing sensor sample, never an interpolated value.
    """
    if series.ndim != 3 or series.shape[-1] != 2 or np.isinf(series).any():
        raise ValueError("Expected finite sensor pairs or missing entries")
    n, t, _ = series.shape
    memory = blank(n) if initial is None else np.array(initial, dtype=float, copy=True)
    if memory.shape != (n, 10) or not np.isfinite(memory).all():
        raise ValueError("Invalid observation memory")
    features = np.empty((n, t, 12), dtype=np.float32)
    saved = np.empty((n, t, 10), dtype=np.float64) if states else None
    valid = np.isfinite(series)
    level = np.where(valid, (series - d.CENTER) / d.SCALE, 0.0)
    clipped = np.clip(level, -3, 3)
    acc = np.concatenate([clipped, clipped**2, valid], axis=-1)
    for i in range(t):
        fresh = valid[:, i]
        live = features[:, i]
        memory[:, :2] = np.where(fresh, level[:, i], memory[:, :2])
        memory[:, 2:4] = np.where(fresh, 0, np.minimum(STEP, memory[:, 2:4] + 1))
        memory[:, 4:] = memory[:, 4:] * DECAY + acc[:, i]
        live[:, :2] = memory[:, :2]
        live[:, 2:4] = fresh
        live[:, 4:6] = memory[:, 2:4] / STEP
        live[:, 6:].reshape(n, 3, 2)[:] = memory[:, 4:].reshape(n, 3, 2) / (
            memory[:, None, 8:] + PRIOR
        )
        if states:
            saved[:, i] = memory
    return features, saved if states else memory


def inputs(logs, series, initial=None, *, states=False):
    if series.shape[:2] != logs.shape[:2] or logs.shape[2] != len(d.COLUMNS):
        raise ValueError("Inconsistent logs")
    values, memory = observe(series, initial, states=states)
    return np.concatenate([logs, values], axis=2), memory


def history(sessions, index, persistent):
    if persistent:
        values, logs = rectangular(sessions)
        x, states = inputs(logs, values, states=True)
        return x, states[index.session, index.step - 1]
    logs = gather(sessions, index, -STEP, 0, diary=True)
    values = gather(sessions, index, -STEP, 0)
    return inputs(logs, values)


def future(sessions, index, start):
    logs = gather(sessions, index, 0, STEP, diary=True)
    # No observed future values are ever provided to this function.
    missing = np.full((len(index), STEP, 2), np.nan, dtype=np.float32)
    return inputs(logs, missing, start)[0]
