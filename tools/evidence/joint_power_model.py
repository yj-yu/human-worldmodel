"""Grade transfer of lower-limb power with an optional same-speed level trial."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import joint_power_data as d
else:
    import joint_power_data as d

METHODS = ("level", "midpoint", "mechanics", "own", "transfer", "learned")


@dataclass(frozen=True)
class Fit:
    level: np.ndarray
    midpoint: np.ndarray
    mechanics: np.ndarray
    duration: np.ndarray
    slope: np.ndarray

    def predict(self, reference):
        if reference.shape != self.level.shape or not np.isfinite(reference).all():
            raise ValueError("Need a complete calibration at each speed")

        def within(a):
            return np.broadcast_to(a[:, None], self.midpoint.shape)

        shift = within(reference - self.level)
        return {
            "level": within(self.level),
            "midpoint": self.midpoint,
            "mechanics": self.mechanics,
            "own": within(reference),
            "transfer": self.midpoint + shift,
            "learned": self.midpoint + shift * ((1 + self.slope[None, :, :, None]) / 2),
        }


def endpoints(data):
    """Copy only −10°, 0° and +10° into the learning code."""
    return data.slice((slice(None), slice(None), [0, 2, 4]))


def fit(data):
    """Three slopes from training subjects only, in the order −10, 0, +10."""
    p = data.power
    if p.shape[1:] != (3, 3, 3, d.PHASES) or len(p) < 3 or not np.isfinite(p).all():
        raise ValueError("Training needs three endpoint profiles")

    def middle(x):
        mean = x.mean(axis=0)
        return 0.5 * (mean[:, 1:2] + mean[:, [0, 2]])

    # Residuals are relative to speed, condition, joint and phase means.
    r = p - p.mean(axis=0)
    x = r[:, :, 1:2]
    y = r[:, :, [0, 2]]
    axes = (0, 1, 4)
    numerator = (x * y).sum(axis=axes)
    denominator = (x * x).sum(axis=axes)
    b = np.divide(
        numerator, denominator, out=np.zeros_like(numerator), where=denominator > 0
    )
    duration = middle(data.duration)
    mech = d.product(middle(data.angle)[:, :, :3], middle(data.moment), duration)
    return Fit(p[:, :, 1].mean(axis=0), middle(p), mech, duration, np.clip(b, 0, 1))


@dataclass(frozen=True)
class Windows:
    paths: dict
    duration: np.ndarray
    slope: np.ndarray
    other: np.ndarray
    paired: np.ndarray


def forecast(part):
    """Leave out each recipient and then each unordered recipient/donor pair.

    other[i,k] uses person i as the sole holdout and calibrates with k.
    paired[i,k,0] and paired[i,k,1] withhold both and use i or k respectively.
    No diagonal entries are used.
    """
    n = len(part.power)
    if n < 5:
        raise ValueError("Require at least five complete participants")
    references = part.power[:, :, 1]
    paths = {k: [] for k in METHODS}
    slopes = []
    duration = []
    size = (n, n, 3, 2, 3, d.PHASES)
    other = np.full(size, np.nan)
    paired = np.full((n, n, 2, *size[2:]), np.nan)
    for i in range(n):
        model = fit(part.slice(np.arange(n) != i))
        slopes.append(model.slope)
        duration.append(model.duration)
        personal = model.predict(references[i])
        for k, curves in paths.items():
            curves.append(personal[k])
        for j in range(n):
            if i == j:
                continue
            other[i, j] = model.predict(references[j])["learned"]
            if j < i:
                continue
            joint = fit(part.slice(~np.isin(np.arange(n), [i, j])))
            a, b = (joint.predict(references[k])["learned"] for k in (i, j))
            paired[i, j] = [a, b]
            paired[j, i] = [b, a]
    return Windows(
        {k: np.stack(x) for k, x in paths.items()},
        np.stack(duration),
        np.stack(slopes),
        other,
        paired,
    )


def integral(power, seconds):
    """Rectify the summary waveform before trapezoidal integration."""
    if power.shape[:-2] != seconds.shape or power.shape[-2:] != (3, d.PHASES):
        raise ValueError("Each waveform must have a duration")
    if (
        not np.isfinite(power).all()
        or not np.isfinite(seconds).all()
        or np.any(seconds <= 0)
    ):
        raise ValueError("Invalid power or time")
    v = np.stack([np.maximum(power, 0), np.maximum(-power, 0)], axis=-1)
    return (
        (v[..., :-1, :] + v[..., 1:, :]).sum(-2)
        * seconds[..., None, None]
        / (2 * (d.PHASES - 1))
    )


def peaks(power):
    return np.stack(
        [np.maximum(0, power.max(axis=-1)), np.maximum(0, -power.min(axis=-1))], axis=-1
    )
