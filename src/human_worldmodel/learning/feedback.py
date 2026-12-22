"""Chronological tests for a frozen two-sensor model.

A window contains labels. A prepared issue does not. Only the supplied
prefix of subsequent observations is visible to a rollout. The prior issued
at the end of a bin always precedes any update for that same bin.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from ._dynamics_eval import _actions
from ._dynamics_fit import STEP, locations
from .observer import FOOD, Memory, Observer

FORMAT = "hwm.window/1"
MAX_BYTES = 65536
MASKS = ("both", "glucose", "pulse", "none")
LIMITS = ((40, 400), (35, 220))
_FIELDS = {"format", "source", "start_minute", "history", "actions", "outcomes"}


def _fields(items):
    out = dict(items)
    if len(out) != len(items):
        raise ValueError("Duplicate window fields")
    return out


def _rows(rows, length, bounds):
    if type(rows) is not list or len(rows) != length:
        raise ValueError("Unexpected number of time bins")
    for row in rows:
        if type(row) is not list or len(row) != len(bounds):
            raise ValueError("Unexpected number of channels")
        for x, (low, high) in zip(row, bounds, strict=True):
            if x is not None and not (type(x) in (int, float) and low <= x <= high):
                raise ValueError("Supply a number within source bounds or null")
    return np.array(rows, dtype=np.float64)


def _pairs(rows):
    return _rows(rows, STEP, LIMITS)


def _actions_array(rows):
    a = _rows(rows, STEP * 2, [(0, 150), (0, 60), (0, 75)] + [(0, 1)] * 6)
    for x in [a[:, :3], a[:, 3:]]:
        filled = np.isfinite(x)
        if (filled.any(axis=1) != filled.all(axis=1)).any():
            raise ValueError("Each food or activity record must be complete or absent")
    return a


def _values(a):
    return np.where(np.isfinite(a), a, None).tolist()


def validate(payload):
    """Strict numeric exchange format. Contains no identifier or free text."""
    if (
        type(payload) is not dict
        or set(payload) != _FIELDS
        or payload["format"] != FORMAT
        or payload["source"] not in ("local", "synthetic")
    ):
        raise ValueError("Expected a hwm.window/1 record")
    time = payload["start_minute"]
    if type(time) is not int or not 0 <= time < 1440 or time % 30:
        raise ValueError("Use the half-hour clock of the first history bin")
    _actions_array(payload["actions"])
    history = _pairs(payload["history"])
    outcomes = _pairs(payload["outcomes"])
    if (
        (np.isfinite(history).sum(axis=0) < 18).any()
        or not np.isfinite(history[-1]).all()
        or not np.isfinite(outcomes[[5, 11, 23]]).all()
    ):
        raise ValueError("This window does not meet the evaluation coverage rules")
    return payload


def load(path):
    with Path(path).open("rb") as file:
        text = file.read(MAX_BYTES + 1)
    if len(text) > MAX_BYTES:
        raise ValueError("Window exceeds 64 KiB")
    try:
        obj = json.loads(text.decode("utf-8"), object_pairs_hook=_fields)
    except (RecursionError, ValueError) as e:
        raise ValueError("Invalid window JSON") from e
    return validate(obj)


def dumps(payload):
    return json.dumps(validate(payload), allow_nan=False, separators=(",", ":")) + "\n"


def select(held, index, *, source="local"):
    """Choose one eligible forecast origin from the evaluation partition."""
    starts = locations(held)
    if type(index) is not int or not 1 <= index <= len(starts):
        raise ValueError(f"Choose an evaluation index from 1 to {len(starts)}")
    s = held[starts.session[index - 1]]
    t = int(starts.step[index - 1])
    a = s.diary[t - STEP : t + STEP]
    grams = a[:, 3:6] * FOOD
    grams[~(a[:, 12] * a[:, 13]).astype(bool)] = np.nan
    motion = a[:, 6:12].copy()
    motion[~(a[:, 14] * a[:, 15]).astype(bool)] = np.nan
    return validate(
        {
            "format": FORMAT,
            "source": source,
            "start_minute": int((s.start + t - STEP) % 288 * 5),
            "history": _values(s.series[t - STEP : t]),
            "actions": _values(np.column_stack((grams, motion))),
            "outcomes": _values(s.series[t : t + STEP]),
        }
    )


@dataclass(frozen=True)
class Issue:
    """A batch of issues sharing one information policy, with no labels."""

    engine: Observer
    state: Memory
    minute: np.ndarray
    grams: np.ndarray
    motion: np.ndarray
    known: np.ndarray


@dataclass(frozen=True)
class Rollout:
    """Pre-update means and nominal 90% half-widths at +5 through +120."""

    mean: np.ndarray
    radius: np.ndarray
    clipped: int


def prepare(engine, start, diary, history, *, policy="plan"):
    """Process two hours of history. Time is the first bin's left edge."""
    start = np.asarray(start)
    n = len(start)
    if (
        n == 0
        or history.shape != (n, STEP, 2)
        or diary.shape != (n, 2 * STEP, 16)
        or start.shape != (n,)
        or policy not in ("plan", "unplanned", "blind")
    ):
        raise ValueError("Use two hours of history and four hours of diary entries")
    if policy == "blind":
        diary = diary.copy()
        diary[:, :, 2:] = 0
        policy = "plan"
    dose, motion, flags = _actions(diary, policy)
    z = Memory.blank(n)
    for i in range(STEP):
        z, _ = engine.advance(
            z,
            start + 5 * i,
            grams=dose[:, i],
            activity=motion[:, i],
            known=flags[:, i],
            observed=history[:, i],
        )
    return Issue(
        engine,
        z,
        (start + STEP * 5) % 1440,
        dose[:, STEP:],
        motion[:, STEP:],
        flags[:, STEP:],
    )


def issue(engine, *, start_minute, history, actions, policy="plan"):
    """Single issue with the same input keys as the exchange format."""
    rows = _actions_array(actions)
    diary = np.zeros((1, 2 * STEP, 16))
    diary[0, :, 3:6] = np.nan_to_num(rows[:, :3]) / FOOD
    diary[0, :, 6:12] = np.nan_to_num(rows[:, 3:])
    diary[0, :, 12:14] = np.isfinite(rows[:, :1])
    diary[0, :, 14:] = np.isfinite(rows[:, 3:4])
    return prepare(engine, [start_minute], diary, _pairs(history)[None], policy=policy)


def rollout(origin, arrivals=None, *, mask="both", substitute=None):
    """Propagate a common issue with only the new sensor pairs released so far.

    arrivals has shape (batch, steps, 2). NaN keeps a channel hidden.
    For the diagnostic, substitute 0 (CGM) or 1 (pulse) replaces only the
    available values of that channel by the same arm's own bounded prior.
    """
    n = len(origin.minute)
    if mask not in MASKS or (
        substitute is not None
        and (type(substitute) is not int or substitute not in (0, 1) or mask != "both")
    ):
        raise ValueError("Invalid feedback mode")
    if arrivals is None:
        arrivals = np.empty((n, 0, 2))
    values = np.asarray(arrivals, dtype=np.float64)
    if (
        values.ndim != 3
        or values.shape[0] != n
        or values.shape[1] > STEP
        or values.shape[2] != 2
        or ((values < [40, 35]) | (values > [400, 220])).any()
    ):
        raise ValueError("Use at most 24 five-minute pairs within sensor bounds")
    mu = np.empty((n, STEP, 2))
    radius = np.empty_like(mu)
    state = origin.state
    clipped = 0
    for i in range(STEP):
        obs = None
        args = {
            "grams": origin.grams[:, i],
            "activity": origin.motion[:, i],
            "known": origin.known[:, i],
        }
        time = origin.minute + i * 5
        if i < values.shape[1] and mask != "none":
            obs = values[:, i].copy()
            if mask != "both":
                obs[:, 1 if mask == "glucose" else 0] = np.nan
            if substitute is not None:
                _, prior = origin.engine.advance(state, time, **args)
                valid = np.isfinite(obs[:, substitute])
                raw = prior.mean[valid, substitute]
                bounded = raw.clip(*LIMITS[substitute])
                clipped += int(np.sum(raw != bounded))
                obs[valid, substitute] = bounded
        state, pred = origin.engine.advance(state, time, observed=obs, **args)
        mu[:, i] = pred.mean
        radius[:, i] = pred.radius
        if (
            substitute is not None
            and obs is not None
            and not np.array_equal(pred.mean, prior.mean)
        ):
            raise ArithmeticError("An observation changed its own prior")
    return Rollout(mu, radius, clipped)


def replay(payload, minutes, *, engine=None, mask="both", policy="plan"):
    """Return a single batch. Use only readings through the requested minute."""
    if type(minutes) is not int or not 0 <= minutes <= 120 or minutes % 5:
        raise ValueError("Use 0 through 120 minutes in five-minute steps")
    validate(payload)
    ready = issue(
        engine or Observer.public(),
        start_minute=payload["start_minute"],
        history=payload["history"],
        actions=payload["actions"],
        policy=policy,
    )
    arrivals = _pairs(payload["outcomes"])[: minutes // 5]
    return rollout(ready, arrivals[None], mask=mask)
