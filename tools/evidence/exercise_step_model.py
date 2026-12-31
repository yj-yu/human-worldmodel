"""Causal 30-second transitions. No observation past the issue enters a rollout."""

from __future__ import annotations

import json
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np

HOME = Path(__file__).resolve().parent
FIT = HOME / "exercise_step_fit.json"
CV = HOME / "exercise_step_cv.json"
TRANSFER = HOME / "exercise_step_transfer.json"

SIGNALS = ("oxygen", "carbon", "ventilation", "breaths", "pulse")
LEVEL = np.array([1.0, 1.0, 30.0, 25.0, 100.0])
DELTA = np.array([0.2, 0.2, 6.0, 4.0, 6.0])
PENALTY = 0.03
SEEDS = (1741, 9317)
PLAN = "4c73ee5734fc5fccfd0ee3c49efe20fe3b6d6d38"
DURATION = 30
ONSET = (300, 420, 540, 660)
FULL = ("action", "neural", "blind")
GAS = ("joint", "own")
ANCHORS = ("hold", "mean", "mechanical")


@dataclass(frozen=True)
class Window:
    """The truth is carried only for training/assessment. Group is an internal index."""

    group: np.ndarray
    end: np.ndarray
    history: np.ndarray
    truth: np.ndarray
    power: np.ndarray | None = None

    def __post_init__(self):
        n = len(self.group)
        if (
            not n
            or self.group.shape != (n,)
            or self.group.dtype.kind not in "iu"
            or self.end.shape != (n,)
        ):
            raise ValueError("window keys")
        p = 4 if self.power is None else 5
        if (
            self.history.shape != (n, 4, p)
            or self.truth.ndim != 3
            or self.truth.shape[0] != n
            or self.truth.shape[2] != p
            or self.truth.shape[1] not in (1, 2, 4)
        ):
            raise ValueError("window shape")
        for values in self.history, self.truth:
            if not np.isfinite(values).all() or np.min(values) <= 0:
                raise ValueError("invalid gas measurements")
        if self.power is not None:
            w = self.power
            if (
                w.shape != (n, self.steps + 4)
                or not np.isfinite(w).all()
                or w.min() < 75
                or w.max() > 190
            ):
                raise ValueError("workload")

    @property
    def steps(self):
        return self.truth.shape[1]

    def keep(self, mask):
        return Window(
            self.group[mask],
            self.end[mask],
            self.history[mask],
            self.truth[mask],
            None if self.power is None else self.power[mask],
        )


def masses(group):
    keys, idx, count = np.unique(group, return_inverse=True, return_counts=True)
    return 1.0 / (len(keys) * count[idx])


def design(y, columns, w=None):
    z = y[:, :, columns]
    cols = list(columns)
    n = len(z)
    blocks = [z[:, -1] / LEVEL[cols], (np.diff(z, axis=1) / DELTA[cols]).reshape(n, -1)]
    if w is not None:
        if w.shape != (n, 5):
            raise ValueError("need four past workloads and one instruction")
        blocks.extend([w[:, 3:4] / 100, np.diff(w, axis=1) / 30])
    return np.column_stack(blocks)


def inputs(y, w, mode):
    if mode in FULL:
        return design(y, range(5), None if mode == "blind" else w)
    if mode == "joint":
        return design(y, range(4))
    if mode in SIGNALS[:4]:
        return design(y, [SIGNALS.index(mode)])
    raise ValueError("unknown input mode")


def mechanical(h, w):
    """Average of the causal step responses over each bin, not endpoints."""
    edges = np.arange(w.shape[1] + 1) * DURATION
    t = np.maximum(0, edges[:, None] - edges[None, 1:-1])
    tau = 45.0
    primitive = t + tau * np.expm1(-t / tau)
    pulse = np.diff(primitive, axis=0) / DURATION
    add = 0.0108 * np.diff(w, axis=1) @ pulse.T
    baseline = (h[:, :, 0] - add[:, :4]).mean(1, keepdims=True)
    return baseline + add[:, 4:]


def evaluate(x, model):
    z = x - np.asarray(model["center"])
    if "slope" in model:
        return z @ np.asarray(model["slope"]) + np.asarray(model["offset"])
    signals = []
    for net in model["networks"]:
        out = z
        for i, (weight, bias) in enumerate(net):
            out = out @ np.asarray(weight).T + np.asarray(bias)
            if i < 2:
                out = np.tanh(out)
        signals.append(out)
    return np.mean(signals, axis=0)


def advance(y, fitted, mode, w=None):
    """Average the two networks at each step before using their mean as input."""
    if mode in ("action", "neural") and w is None:
        raise ValueError("missing power plan")
    channels = 5 if mode in FULL else 4
    if y.ndim != 3 or y.shape[1] != 4 or y.shape[2] < channels:
        raise ValueError("needs four successive bins")
    if mode == "own":
        change = np.column_stack(
            [evaluate(inputs(y, None, k), fitted[k]) for k in SIGNALS[:4]]
        )
    else:
        change = evaluate(inputs(y, w, mode), fitted[mode])
    return np.maximum(0, y[:, -1, :channels] + change * DELTA[:channels])


def rollout(history, steps, models, mode, power=None):
    """The only forward-looking input allowed here is the chosen power path."""
    if steps not in (1, 2, 3, 4):
        raise ValueError("unsupported rollout")
    if mode in ("hold", "mean"):
        v = history[:, -1:] if mode == "hold" else history.mean(axis=1, keepdims=True)
        return v.repeat(steps, axis=1)
    if mode in ("action", "neural", "mechanical") and (
        power is None or power.shape != (len(history), 4 + steps)
    ):
        raise ValueError("power plan length")
    if mode == "mechanical":
        return mechanical(history, power)[:, :, None]
    if mode not in FULL + GAS:
        raise ValueError("unknown rollout")
    state = history[:, :, : 5 if mode in FULL else 4]
    estimates = []
    for j in range(steps):
        w = power[:, j : j + 5] if mode in ("action", "neural") else None
        v = advance(state, models, mode, w)
        estimates.append(v)
        state = np.concatenate((state[:, 1:], v[:, None, :]), axis=1)
    return np.stack(estimates, axis=1)


def save(record, path, check=False):
    raw = (
        json.dumps(
            record,
            sort_keys=True,
            separators=(",", ":"),
            ensure_ascii=False,
            allow_nan=False,
        )
        + "\n"
    ).encode()
    if check:
        if path.read_bytes() != raw:
            raise ValueError(f"changed {path.name}")
    else:
        path.write_bytes(raw)
    print(path.name, sha256(raw).hexdigest(), flush=True)
