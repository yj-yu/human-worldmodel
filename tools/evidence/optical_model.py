"""Eight-second wrist spectra and a choice between two pulse peaks.

See OPTICAL_PROTOCOL.md for the frozen candidate, training and scoring rules.
This is a rate estimate over the observed window, never a future prediction.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np

FREQ = 32
SIZE = 8 * FREQ
FIRST = 40
LAST = 210
BAND = np.arange(FIRST, LAST + 1)
WINDOW = np.hanning(SIZE)
TIME = np.arange(SIZE) - (SIZE - 1) / 2
METHODS = ("optical", "discount", "learned", "constant")
FEATURES = (
    "optical_at_discount",
    "motion_at_optical",
    "motion_at_discount",
    "signed_separation",
    "separation",
    "optical_concentration",
    "motion_concentration",
)
MIN_DISTANCE = 5
PENALTY = 0.1


@dataclass(frozen=True)
class Peaks:
    optical: np.ndarray
    discount: np.ndarray
    features: np.ndarray

    @property
    def changes(self):
        return np.abs(self.discount - self.optical) > MIN_DISTANCE

    def select(self, index):
        return Peaks(self.optical[index], self.discount[index], self.features[index])


def normalize(x):
    scale = x.max(axis=1, keepdims=True)
    return np.divide(x, scale, out=np.zeros_like(x, dtype=float), where=scale > 0)


def concentration(x, centers):
    near = np.abs(BAND[None, :] - centers[:, None]) <= 5
    power = x.sum(axis=1)
    return np.divide(
        (x * near).sum(axis=1),
        power,
        out=np.zeros_like(power, dtype=float),
        where=power > 0,
    )


def candidates(optical, acceleration):
    """Take power arrays, each with one row per window and one column per bpm."""
    if optical.shape != acceleration.shape or optical.shape[1:] != (len(BAND),):
        raise ValueError("Invalid power bands")
    p, a = normalize(optical), normalize(acceleration)
    ui = np.argmax(p, axis=1)
    vi = np.argmax(p / (1 + 9 * a), axis=1)
    i = np.arange(len(p))
    u, v = BAND[ui], BAND[vi]
    delta = (v - u) / (LAST - FIRST)
    features = np.column_stack(
        (
            p[i, vi],
            a[i, ui],
            a[i, vi],
            delta,
            np.abs(delta),
            concentration(p, u),
            concentration(a, BAND[np.argmax(a, axis=1)]),
        )
    )
    return Peaks(u, v, features)


def block(x):
    # All detrending, tapering and spectra are confined to this window.
    # Keep the 171 relevant bins and sum motion power before normalizing.
    raw = x.transpose(0, 2, 1)
    centered = raw - raw.mean(axis=-1, keepdims=True)
    slope = (centered * TIME).sum(axis=-1, keepdims=True) / (TIME @ TIME)
    tapered = (centered - slope * TIME) * WINDOW
    tapered[np.ptp(raw, axis=-1) == 0] = 0
    spectrum = np.fft.rfft(tapered, n=60 * FREQ, axis=-1)[:, :, FIRST : LAST + 1]
    power = np.abs(spectrum) ** 2
    return candidates(power[:, 0], power[:, 1:].sum(axis=1))


def join(items):
    return Peaks(
        *(
            np.concatenate([getattr(s, k) for s in items])
            for k in ("optical", "discount", "features")
        )
    )


def extract(x):
    if not len(x) or x.shape[1:] != (SIZE, 4) or not np.isfinite(x).all():
        raise ValueError("Expected complete 8 s PPG and three-axis windows at 32 Hz")
    return join([block(x[i : i + 128]) for i in range(0, len(x), 128)])


@dataclass(frozen=True)
class Series:
    y: np.ndarray
    subject: np.ndarray
    record: np.ndarray
    activity: np.ndarray
    peaks: Peaks

    def select(self, mask):
        return Series(
            self.y[mask],
            self.subject[mask],
            self.record[mask],
            self.activity[mask],
            self.peaks.select(mask),
        )

    @staticmethod
    def combine(items):
        return Series(
            *(
                np.concatenate([getattr(s, k) for s in items])
                for k in ("y", "subject", "record", "activity")
            ),
            join([s.peaks for s in items]),
        )


def weights(subject, record):
    """Equal people, equal recordings per person, equal windows per recording."""
    people, person = np.unique(subject, return_inverse=True)
    ids, i, n = np.unique(
        np.column_stack((person, record)),
        axis=0,
        return_inverse=True,
        return_counts=True,
    )
    counts = np.bincount(ids[:, 0])
    return 1.0 / (len(people) * counts[person] * n[i.ravel()])


@dataclass(frozen=True)
class Selector:
    mean: list[float]
    scale: list[float]
    intercept: float
    coefficient: list[float]
    median: float

    def export(self):
        return asdict(self)

    def improvements(self, peaks):
        return (
            self.intercept
            + ((peaks.features - self.mean) / self.scale) @ self.coefficient
        )

    def predict(self, peaks):
        take = peaks.changes & (self.improvements(peaks) > 0)
        return {
            "optical": peaks.optical,
            "discount": peaks.discount,
            "learned": np.where(take, peaks.discount, peaks.optical),
            "constant": np.full(len(take), self.median),
        }


def fit(s: Series):
    order = np.argsort(s.y)
    w = weights(s.subject, s.record)
    # Sum in extended precision to avoid moving a half-weight tie.
    c = np.cumsum(w[order], dtype=np.longdouble)
    median = float(s.y[order[np.searchsorted(c, c[-1] / 2)]])
    q = s.select(s.peaks.changes)
    if not len(q.y):
        raise ValueError("No candidate changes for fitting")
    w = weights(q.subject, q.record)
    x = q.peaks.features
    y = np.abs(q.peaks.optical - q.y) - np.abs(q.peaks.discount - q.y)
    mean = w @ x
    centered = x - mean
    sd = np.sqrt(w @ (centered**2))
    sd[np.ptp(x, axis=0) == 0] = 1
    z = centered / sd
    intercept = float(w @ y)
    wz = z.T * w
    beta = np.linalg.solve(wz @ z + PENALTY * np.eye(z.shape[1]), wz @ (y - intercept))
    return Selector(mean.tolist(), sd.tolist(), intercept, beta.tolist(), median)


def holdout(s: Series):
    result = {k: np.full(len(s.y), np.nan) for k in METHODS}
    for person in np.unique(s.subject):
        test = s.subject == person
        model = fit(s.select(~test))
        for name, yhat in model.predict(s.peaks.select(test)).items():
            result[name][test] = yhat
    if any(not np.isfinite(v).all() for v in result.values()):
        raise ValueError("Incomplete cross validation")
    return result
