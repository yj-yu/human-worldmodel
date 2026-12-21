"""Causal nutrient features inside the existing two-hour GRU. No target data."""

from __future__ import annotations

import numpy as np

if __package__:
    from . import food_transfer as food
    from . import rollout_data as data
else:
    import food_transfer as food
    import rollout_data as data

PLAN = "0542ab907527401a303dc9198c1ee7fa9fcea76f"
BASE = "e0168d7c928e8c64b10d7a0d537e78d8d6e829871a762359ebc8296be73e30af"
KINDS = ("delay", "instant")
RAW = len(data.INPUTS)
N = data.HISTORY + data.STEPS
STEP = 5
DRIVES = slice(2, 6)
EXTRA = tuple(f"{k}_{int(t)}" for k in data.INPUTS[DRIVES] for t in food.PEAKS)


def kernel(n):
    """Multiply [batch,component,source] by [source,destination * peak].
    All future contributions are exactly zero. The unit meal has the
    same 46-minute distribution as I. Sample after five minutes of input.
    """
    if not isinstance(n, int) or not 1 <= n <= N:
        raise ValueError("Invalid window")
    pulse = food.pulse()
    lag = STEP * np.arange(1, n + 1)[:, None] - np.arange(len(pulse))
    curve = np.einsum("adk,d->ak", food.impulse(lag), pulse)
    delta = np.arange(n)[None, :] - np.arange(n)[:, None]
    lagged = np.where((delta >= 0)[..., None], curve[np.maximum(0, delta)], 0)
    return lagged.reshape(n, -1).astype(np.float32)


def augment(x, kind="delay"):
    """After masking, independent of sensors and every later event."""
    if (
        x.ndim != 3
        or x.shape[-1] != RAW
        or not 0 < x.shape[1] <= N
        or not np.isfinite(x).all()
    ):
        raise ValueError("Expected masked inputs")
    n, t = x.shape[:2]
    drive = x[:, :, DRIVES]
    if kind == "delay":
        changed = (drive.transpose(0, 2, 1) @ kernel(t)).reshape(n, 4, t, 3)
        extra = changed.transpose(0, 2, 1, 3).reshape(n, t, -1)
    elif kind == "instant":
        extra = np.repeat(drive, 3, axis=2) / np.float32(np.sqrt(3))
    elif kind == "zero":
        extra = np.zeros((n, t, len(EXTRA)), dtype=x.dtype)
    else:
        raise ValueError("Unknown representation")
    return np.concatenate((x, extra), axis=-1)


class Training:
    """Vectorized fixed inputs, computed after masking in each minibatch."""

    inputs = len(EXTRA)

    def __init__(self, kind):
        import torch

        if kind not in KINDS:
            raise ValueError("Invalid fit")
        self.shifts = torch.from_numpy(kernel(N)) if kind == "delay" else None

    def __call__(self, x):
        import torch

        n, t = x.shape[:2]
        drive = x[:, :, DRIVES]
        if self.shifts is None:
            features = drive.repeat_interleave(3, dim=2) / np.sqrt(3).item()
        else:
            data = (drive.transpose(1, 2) @ self.shifts).reshape(n, 4, t, 3)
            features = data.transpose(1, 2).reshape(n, t, -1)
        return torch.cat([x, features], dim=2)
