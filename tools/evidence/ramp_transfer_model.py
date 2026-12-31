"""Cross-laboratory tests with and without local ramp templates."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import ramp_transfer_data as d
else:
    import ramp_transfer_data as d

FIXED = 36
LOCAL = ("group", "own", "full", "unshifted", "frozen")
DIRECT = ("group", "full", "frozen")


def align(level, uphill):
    """The training force profiles supply one integer lag. Positive is later."""

    def unit(x):
        norm = np.linalg.norm(x)
        if not np.isfinite(norm) or norm <= 0:
            raise ValueError("A force profile cannot be normalized")
        return np.abs(x) / norm

    x, y = unit(level), unit(uphill)
    shifts = (np.arange(d.N)[None, :] - np.arange(d.N)[:, None]) % d.N
    return int(np.argmin(((x[shifts] - y) ** 2).sum(1)))


def orient(base, offset):
    return np.stack((base, np.roll(base, offset, axis=-1)))


def slope3(b):
    if b.shape != (2, 3) or not np.isfinite(b).all() or (b < 0).any() or (b > 1).any():
        raise ValueError("Expected down/up × hip/knee/ankle coefficients")
    return b[..., None]


def trial(level):
    if level.shape != (3, d.N) or not np.isfinite(level).all():
        raise ValueError("Require one 100-point level reference for each joint")
    return level


@dataclass(frozen=True)
class Group:
    level: np.ndarray
    ramp: np.ndarray
    shift: int

    def predict(self, level, b):
        delta = trial(level) - self.level
        adjusted = orient(delta, self.shift)
        slopes = slope3(b)
        return {
            "group": self.ramp,
            "own": orient(level, self.shift),
            "full": self.ramp + adjusted,
            "unshifted": self.ramp + slopes * delta,
            "frozen": self.ramp + slopes * adjusted,
        }


def local(power, force):
    n = len(power)
    if (
        n < 3
        or power.shape != (n, 3, 3, d.N)
        or force.shape != (n, 3, d.N)
        or not np.isfinite(power).all()
        or not np.isfinite(force).all()
    ):
        raise ValueError("Invalid local group")
    ref = power.mean(0)
    s = align(*force[:, [0, 2]].mean(0))
    return Group(ref[0], ref[1:], s)


def direct(level, source):
    """Only source-lab group waveforms and one normal level trial enter."""
    delta = trial(level)[None, None, :, :] - source.profile[:, 0:1]
    baseline = source.profile[:, 1:]
    if baseline.shape != (3, 2, 3, d.N) or not np.isfinite(source.profile).all():
        raise ValueError("Missing treadmill reference")

    def shift(a):
        return np.stack((a[:, 0], np.roll(a[:, 1], FIXED, axis=-1)), axis=1)

    return {
        "group": shift(baseline),
        "full": shift(baseline + delta),
        "frozen": shift(baseline + delta * slope3(source.slopes)),
    }


@dataclass(frozen=True)
class Predictions:
    local: dict
    direct: dict
    shifts: np.ndarray
    swapped: np.ndarray
    pair_shifts: np.ndarray


def forecast(target, source):
    y, g = target.power, target.force
    k = len(y)
    if k < 5:
        raise ValueError("Too few complete participants")
    local_paths = {name: [] for name in LOCAL}
    direct_paths = {name: [] for name in DIRECT}
    shifts = []
    for r in range(k):
        keep = np.arange(k) != r
        fit = local(y[keep], g[keep])
        shifts.append(fit.shift)
        for name, p in fit.predict(y[r, 0], source.slopes).items():
            local_paths[name].append(p)
        for name, p in direct(y[r, 0], source).items():
            direct_paths[name].append(p)

    # The two-person holdout uses the same template, lag and coefficients for
    # both assignments. Average donor errors after taking absolute values.
    paired = np.zeros((k, 2))
    paired_shifts = []
    for i in range(k):
        for j in range(i):
            keep = (np.arange(k) != i) & (np.arange(k) != j)
            fit = local(y[keep], g[keep])
            paired_shifts.append(fit.shift)
            pi, pj = (fit.predict(y[t, 0], source.slopes)["frozen"] for t in (i, j))
            for t, own, other in ((i, pi, pj), (j, pj, pi)):
                paired[t] += np.abs(np.stack((own, other)) - y[t, 1:]).mean((1, 2, 3))
    return Predictions(
        *(
            {k: np.stack(v) for k, v in path.items()}
            for path in (local_paths, direct_paths)
        ),
        np.array(shifts),
        paired / (k - 1),
        np.array(paired_shifts),
    )
