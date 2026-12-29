"""Predict one interbeat interval using a frozen two-minute calibration.

The forecasting calculation uses NumPy and can be run on synthetic arrays.
Only descriptive_modulation uses two-sided filtering. It never supplies
features, settings or eligibility for any prediction.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

HISTORY = (2, 4, 8, 12)
PENALTIES = (10.0, 1.0, 0.1, 0.01, 0.001)
CAL_ROWS = 40
TEST_ROWS = 50
SEED = 82031


@dataclass(frozen=True)
class Block:
    samples: np.ndarray
    history: np.ndarray
    fresh: np.ndarray
    delayed: np.ndarray
    target: np.ndarray
    triggers: int
    available: int

    def __len__(self):
        return len(self.samples)

    @property
    def last(self):
        return self.history[:, 0]

    def features(self, k, signal):
        x = self.history[:, :k]
        if signal == "history":
            return x
        if signal not in ("fresh", "delayed"):
            raise ValueError("Unknown respiratory history")
        return np.column_stack([x, getattr(self, signal)])

    def regular(self):
        """Retrospective scoring only. Never called during fitting or prediction."""
        intervals = np.column_stack([self.history, self.target])
        return np.all((intervals >= 300) & (intervals <= 2000), axis=1)


def respiratory_history(resp, triggers, fs):
    """Four strictly past contrasts and the same four shifted by 10 s.

    Use integer native sample ticks. Convert a quarter second to samples
    separately for each lag, with a half sample rounded up. End indices
    are exclusive. A gap invalidates just the affected windows.
    """
    if not isinstance(fs, (int, np.integer)) or fs < 4:
        raise ValueError("An integer sample rate is required")
    y = np.asarray(resp, dtype=np.float64)
    t = np.asarray(triggers)
    if y.ndim != 1 or not y.size or t.ndim != 1 or t.dtype.kind not in "iu":
        raise ValueError("Expected one trace and one sample vector")
    t = t.astype(np.int64)
    if np.any((t < 0) | (t >= len(y))):
        raise ValueError("Sample outside signal")
    good = np.isfinite(y)
    # Keep a constant channel exactly zero even after a long accumulation.
    offset = y[0] if good[0] else 0.0
    total = np.r_[0.0, np.cumsum(np.where(good, y - offset, 0.0))]
    missing = np.r_[0, np.cumsum(~good)]
    lags = (fs * np.array([1, 3, 5, 7]) + 2) // 4
    end = t[:, None] - np.r_[lags, lags + 10 * fs]
    short, long = int(lags[0]), 6 * fs
    ok = end >= long
    end = np.maximum(end, long)
    if len(y) < long:
        return np.full(ok.shape, np.nan)
    ok &= missing[end] == missing[end - long]
    value = (total[end] - total[end - short]) / short - (total[end] - total[end - long]) / long
    return np.where(ok, value, np.nan)


def rows(resp, beats, fs):
    """Split by the known trigger tick and impose a second cutoff on fit labels."""
    beats = np.asarray(beats)
    if beats.ndim != 1 or beats.dtype.kind not in "iu":
        raise ValueError("Need integer beat samples")
    beats = beats.astype(np.int64)
    if np.any(np.diff(beats) <= 0) or np.any(beats < 0) or np.any(beats >= len(resp)):
        raise ValueError("Invalid beat order or range")
    beats = beats[beats < 300 * fs]
    intervals = np.diff(beats) * 1000.0 / fs

    def during(start, stop, cutoff):
        idx = np.flatnonzero((beats >= start * fs) & (beats < stop * fs))
        triggers = len(idx)
        idx = idx[idx + 1 < len(beats)]
        idx = idx[beats[idx + 1] < cutoff * fs]
        available = len(idx)
        idx = idx[idx >= max(HISTORY)]
        values = respiratory_history(resp, beats[idx], fs)
        ok = np.isfinite(values).all(axis=1)
        idx, values = idx[ok], values[ok]
        history = intervals[idx[:, None] - np.arange(1, max(HISTORY) + 1)]
        return Block(beats[idx], history, values[:, :4], values[:, 4:], intervals[idx], triggers, available)

    return during(20, 120, 120), during(120, 260, 300)


@dataclass(frozen=True)
class Fit:
    k: int
    signal: str
    center: np.ndarray
    scale: np.ndarray
    slopes: np.ndarray
    intercept: float

    def predict(self, block):
        x = (block.features(self.k, self.signal) - self.center) / self.scale
        return block.last + self.intercept + x @ self.slopes


def calibrate(block, k, penalty, signal):
    if not len(block) or k not in HISTORY or not np.isfinite(penalty) or penalty <= 0:
        raise ValueError("Invalid ridge settings or empty calibration")
    x = block.features(k, signal)
    target = block.target - block.last
    center = x.mean(axis=0)
    constant = np.ptp(x, axis=0) == 0
    scale = np.where(constant, 1.0, x.std(axis=0))
    z = (x - center) / scale
    z[:, constant] = 0
    intercept = float(target.mean())
    slopes = np.linalg.solve(
        z.T @ z + len(x) * penalty * np.eye(z.shape[1]),
        z.T @ (target - intercept),
    )
    return Fit(k, signal, center, scale, slopes, intercept)


def descriptive_modulation(resp, fs, calibration):
    """Harmonic rate fraction from the calibration segment alone."""
    from scipy.signal import butter, hilbert, sosfiltfilt

    if fs < 25 or len(calibration) < CAL_ROWS:
        return None
    chunk = np.asarray(resp[: 120 * fs], dtype=np.float64)
    if len(chunk) < 120 * fs or not np.isfinite(chunk).all() or np.ptp(chunk) == 0:
        return None
    # Bins [j/25, (j+1)/25) support exact 40 ms blocks at 333 Hz too.
    edges = (np.arange(120 * 25 + 1) * fs + 24) // 25
    reduced = np.add.reduceat(chunk, edges[:-1]) / np.diff(edges)
    if np.ptp(reduced) == 0:
        return None
    sos = butter(3, [0.10, 0.45], btype="bandpass", fs=25, output="sos")
    phase = np.angle(hilbert(sosfiltfilt(sos, reduced - reduced.mean())))
    phi = phase[calibration.samples * 25 // fs]
    x = np.column_stack([np.ones(len(phi)), np.cos(phi), np.sin(phi)])
    rate = 60000.0 / calibration.last
    slopes, _, rank, _ = np.linalg.lstsq(x, rate, rcond=None)
    return float(np.hypot(*slopes[1:]) / rate.mean()) if rank == 3 else None


def tune(pairs, signal):
    """One equal weight per eligible participant for each grid candidate."""
    if not pairs:
        raise ValueError("No development recordings")
    grid = []
    for k in HISTORY:
        for penalty in PENALTIES:
            scores = []
            for train, test in pairs:
                pred = calibrate(train, k, penalty, signal).predict(test)
                scores.append(np.abs(test.target - pred).mean())
            grid.append({"k": k, "penalty": penalty, "mae": float(np.mean(scores))})
    winner = min(grid, key=lambda r: (r["mae"], r["k"], -r["penalty"]))
    return {"k": winner["k"], "penalty": winner["penalty"]}, grid


def losses(train, test, settings):
    """Absolute errors on exactly the same trigger rows across methods."""
    if len(train) < CAL_ROWS or len(test) < TEST_ROWS:
        raise ValueError("Insufficient support")
    errors = {"persistence": np.abs(test.target - test.last)}
    for label, params, signal in (
        ("history", "history", "history"),
        ("fresh", "augmented", "fresh"),
        ("matched", "augmented", "history"),
        ("delayed", "augmented", "delayed"),
    ):
        fit = calibrate(train, **settings[params], signal=signal)
        errors[label] = np.abs(test.target - fit.predict(test))
    return errors


def paired(a, b):
    """Equal participant weights. Negative differences favor the first method."""
    a, b = np.asarray(a), np.asarray(b)
    if (
        a.ndim != 1
        or not len(a)
        or a.shape != b.shape
        or not (np.isfinite(a).all() and np.isfinite(b).all())
    ):
        raise ValueError("Need matching finite participant errors")
    delta = a - b
    draw = np.random.default_rng(SEED).integers(0, len(delta), (10000, len(delta)))
    ci = np.quantile(delta[draw].mean(axis=1), [0.025, 0.975], method="linear")
    return {
        "mean": float(delta.mean()),
        "median": float(np.median(delta)),
        "ci95": ci.tolist(),
        "win": int((delta < 0).sum()),
        "tie": int((delta == 0).sum()),
        "loss": int((delta > 0).sum()),
    }
