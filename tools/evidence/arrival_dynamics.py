"""Observed and unobserved steps share a transition.

All time axes here are chronological, in left-closed five-minute bins.
Only a posterior state may use a reading from the bin that just ended.
"""

from __future__ import annotations

from math import exp

import numpy as np

if __package__:
    from . import stream_data as stream
else:
    import stream_data as stream

d = stream.d
PLAN = "8fe7b34bf45f11a1763d3347a2fd50bbb436dc56"
SOURCES = (
    "e3542f676461d35bc044f8902edc88977b3adc489d29b4c7c5bd7ae005a6b4a3",
    "4bfa742aac804f3d951d11fde4ef5d0a16837ae5f19382e4d2c25b4ef16ba59f",
)
TAU = (15, 45, 105)
RATE = 5 / np.repeat(np.array(TAU, dtype=float), 3)
KEEP = np.exp(-RATE)
FIRST = (1 - KEEP) / RATE
SECOND = (1 - KEEP * (1 + RATE)) / RATE
COOL = exp(-5 / 20)
HIDDEN, WIDTH, SIZE = 24, 34, 36
LEVELS = slice(28, 30)
SLOW = slice(30, 32)
AGE = slice(32, 34)
POLICIES = ("H", "F", "M")
CONFIG = {
    "encoder": "innovation-v1",
    "policies": list(POLICIES),
    "past": [0.20, 0.55, 0.25],
    "future": [0.50, 0.35, 0.15],
    "seeds": [1701, 2903],
    "epochs": 16,
    "block": 96,
    "clip": 1.0,
    "lr": 0.003,
    "decay": 0.001,
    "step_weight": 0.20,
    "hidden": HIDDEN,
    "delays": list(TAU),
    "meal_bins": 3,
    "width": WIDTH,
}


def blank(n):
    """Two future portions, two stores per delay, motion, sensors."""
    state = np.zeros((n, SIZE), dtype=np.float64)
    state[:, -2:] = 24
    return state


def inputs(diaries, policy):
    """Select the information released at each bin, including explicit absences."""
    if policy not in POLICIES or diaries.shape[-1] != 16:
        raise ValueError("Unexpected log or policy")
    if not np.isfinite(diaries).all():
        raise ValueError("Logs must use masks for missing values")
    result = np.zeros((*diaries.shape[:-1], 13), dtype=np.float32)
    result[..., :2] = diaries[..., :2]
    if policy != "H":
        known = diaries[..., 12] * diaries[..., 13]
        result[..., 11] = known
        result[..., 2:5] = diaries[..., 3:6] * known[..., None]
    if policy == "F":
        known = diaries[..., 14] * diaries[..., 15]
        result[..., 12] = known
        result[..., 5:11] = diaries[..., 6:12] * known[..., None]
    return result


def normalize(pairs):
    if pairs.shape[-1] != 2 or np.isinf(pairs).any():
        raise ValueError("Expected paired readings or NaN")
    return ((pairs - d.CENTER) / d.SCALE).astype(np.float32)


def tick(before, entries, y=None):
    """Deterministic part of one step. New sensor values affect only 'after'."""
    n = len(before)
    if before.shape != (n, SIZE) or entries.shape != (n, 13):
        raise ValueError("Invalid batched state")
    after = np.empty_like(before)
    x = np.empty((n, WIDTH), dtype=np.float32)
    x[:, :2] = entries[:, :2]
    share = entries[:, 2:5].astype(np.float64) / 3
    grams = before[:, :3] + share
    after[:, :3] = before[:, 3:6] + share
    after[:, 3:6] = share
    x[:, 2:5] = grams
    start, end = before[:, 6:15], before[:, 15:24]
    dose = np.tile(grams, (1, 3))
    after[:, 6:15] = KEEP * start + FIRST * dose
    after[:, 15:24] = KEEP * (end + RATE * start) + SECOND * dose
    x[:, 5:14] = exp(1) * after[:, 15:24]
    activity = entries[:, 5:11]
    after[:, 24:30] = COOL * before[:, 24:30] + (1 - COOL) * activity
    x[:, 14:20] = activity
    x[:, 20:26] = after[:, 24:30]
    x[:, 26:28] = entries[:, 11:]
    x[:, LEVELS] = before[:, 30:32]
    x[:, SLOW] = before[:, 32:34]
    x[:, AGE] = before[:, 34:] / 24
    after[:, 30:34] = before[:, 30:34]
    after[:, 34:] = np.minimum(24, before[:, 34:] + 1)
    if y is not None:
        if y.shape != (n, 2) or np.isinf(y).any():
            raise ValueError("Invalid sensor update")
        mask = np.isfinite(y)
        after[:, 30:32] = np.where(mask, y, before[:, 30:32])
        means = before[:, 32:34]
        after[:, 32:34] = np.where(mask, means + 0.02 * (y.clip(-3, 3) - means), means)
        after[:, 34:][mask] = 0
    return x, after


def features(entries, y=None, initial=None, *, checkpoints=False):
    """Vectorize over independent streams. Checkpoint i covers bins [0,i)."""
    n, length = entries.shape[:2]
    if y is not None and y.shape != (n, length, 2):
        raise ValueError("Sensor timeline must align")
    state = blank(n) if initial is None else initial
    all_states = None
    if checkpoints:
        all_states = np.empty((n, length + 1, SIZE), dtype=np.float64)
        all_states[:, 0] = state
    matrix = np.empty((n, length, WIDTH), dtype=np.float32)
    for k in range(length):
        matrix[:, k], state = tick(state, entries[:, k], None if y is None else y[:, k])
        if checkpoints:
            all_states[:, k + 1] = state
    return matrix, all_states if checkpoints else state


def model():
    import torch
    from torch import nn
    from torch.nn.functional import softplus

    class Transition(nn.Module):
        def __init__(self):
            super().__init__()
            self.drive = nn.GRUCell(WIDTH, HIDDEN)
            self.read = nn.Linear(HIDDEN, 4)
            self.update = nn.GRUCell(6, HIDDEN)

        def prior(self, x, hidden):
            h = self.drive(x, hidden)
            raw = self.read(h)
            return x[:, LEVELS] + raw[:, :2], 0.05 + softplus(raw[:, 2:]), h

        def observe(self, prior, location, y):
            mask = torch.isfinite(y)
            diff = torch.where(mask, y - location, 0.0)
            info = torch.cat((diff, diff.abs(), mask.to(diff.dtype)), dim=1)
            posterior = self.update(info, prior)
            return torch.where(mask.any(dim=1, keepdim=True), posterior, prior)

        def forward(self, x, y=None, hidden=None):
            if x.ndim != 3 or x.shape[2] != WIDTH or x.shape[1] == 0:
                raise ValueError("Expected nonempty streams of state features")
            if y is not None and y.shape != (*x.shape[:2], 2):
                raise ValueError("Mismatched measurements")
            h = hidden
            values, scales, states = [], [], []
            for i in range(x.shape[1]):
                mu, scale, h = self.prior(x[:, i], h)
                values.append(mu)
                scales.append(scale)
                if y is not None:
                    h = self.observe(h, mu, y[:, i])
                states.append(h)
            return (
                torch.stack(values, 1),
                torch.stack(scales, 1),
                torch.stack(states, 1),
            )

    return Transition()


def laplace(mu, scale, y):
    """Only observed components contribute. Avoid NaN gradients at missing positions."""
    import torch

    mask = torch.isfinite(y)
    delta = torch.nan_to_num(y) - mu
    return torch.where(mask, delta.abs() / scale + torch.log(2 * scale), 0.0)
