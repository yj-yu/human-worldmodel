"""Five-minute forecasts of sensor glucose and pulse, with personal normalization.

Use 24 to 288 consecutive bins ending at the issue time. Earlier readings set
the individual's reference level and variability. Only the last two hours go
through the GRU. The returned interval is marginal, population-calibrated and
experimental. No value is a measurement of plasma glucose or organ activity.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from hashlib import sha256
from importlib.resources import files

import numpy as np

STEP = 5
RECENT = 24
HORIZON = 24
DAY = 288
HIDDEN = 32
PRIOR = 24
LEVEL = np.array([100.0, 75.0])
SCALE = np.array([20.0, 15.0])
MINIMUM = np.array([40.0, 35.0])
MAXIMUM = np.array([400.0, 220.0])
INPUTS = 30
SCHEMA = "hwm.sensor-calibration/1"
# A single packaged checkpoint supplies Python and the offline Studio.
ASSET = "hwm_calibration_data.js"
PREFIX = "globalThis.HWMStudio.CalibrationData = "
SUFFIX = ";\n"


@dataclass(frozen=True)
class Reference:
    center: np.ndarray
    scale: np.ndarray
    count: np.ndarray


@dataclass(frozen=True)
class Forecast:
    point: np.ndarray
    lower: np.ndarray
    upper: np.ndarray
    reference: Reference
    mode: str


def reference(history: np.ndarray) -> Reference:
    """Shrink noisy level and variance estimates toward a common reference.

    No future target is used to normalize the inputs. Missing earlier samples
    contribute neither to the effective sample size nor the variance.
    """
    x = np.asarray(history, dtype=float)
    if x.ndim < 2 or x.shape[-1] != 2 or not RECENT <= x.shape[-2] <= DAY:
        raise ValueError("Expected 24–288 pairs on a five-minute grid")
    valid = np.isfinite(x)
    if np.any(np.isinf(x)) or np.any((x < MINIMUM) | (x > MAXIMUM)):
        raise ValueError("Sensor reading outside input limits")
    if not valid[..., -1, :].all() or np.any(valid[..., -RECENT:, :].sum(axis=-2) < 18):
        raise ValueError("Need the last pair and 18 recent bins per channel")
    count = valid.sum(axis=-2)
    mean = np.nansum(x, axis=-2) / count
    center = LEVEL + (mean - LEVEL) * count / (count + PRIOR)
    energy = np.nansum(((x - mean[..., None, :]) / SCALE) ** 2, axis=-2)
    ratio = np.sqrt((energy + PRIOR * 0.75**2) / (count + PRIOR))
    return Reference(center, SCALE * np.clip(ratio, 0.45, 2.0), count)


def features(history: np.ndarray, ref: Reference) -> np.ndarray:
    """Build the measurement inputs for both the encoder and open-loop steps.

    The two lags are changes over 5 and 15 minutes. A separate bit marks
    whether both endpoints were actually observed. A filled gap isn't a
    zero change. Only the most recent level and age continue into the future.
    """
    x = np.asarray(history, dtype=float)[:, -RECENT:, :]
    x = (x - ref.center[:, None]) / ref.scale[:, None]
    z = np.zeros((len(x), RECENT + HORIZON, INPUTS - 16), dtype=np.float32)
    level = np.zeros((len(x), 2))
    age = np.full_like(level, RECENT)
    for j in range(RECENT + HORIZON):
        age = np.minimum(RECENT, age + 1)
        if j < RECENT:
            here = np.isfinite(x[:, j])
            level = np.where(here, x[:, j], level)
            age[here] = 0
            z[:, j, 2:4] = here
            for offset, lag in ((6, 1), (10, 3)):
                if j >= lag:
                    prev = x[:, j - lag]
                    both = here & np.isfinite(prev)
                    z[:, j, offset : offset + 2] = np.where(
                        both, x[:, j] - prev, 0
                    ).clip(-4, 4)
                    z[:, j, offset + 2 : offset + 4] = both
        z[:, j, :2] = np.clip(level, -6, 6)
        z[:, j, 4:6] = age / RECENT
    return z


def _forward(weights, x):
    """Single GRU, matching the reset, update, new convention in PyTorch."""
    state = np.zeros((len(x), HIDDEN))
    curves = []
    for j in range(RECENT + HORIZON):
        a = x[:, j] @ weights["state.weight_ih_l0"].T + weights["state.bias_ih_l0"]
        b = state @ weights["state.weight_hh_l0"].T + weights["state.bias_hh_l0"]
        reset, update = np.split(
            1 / (1 + np.exp(-(a[:, : 2 * HIDDEN] + b[:, : 2 * HIDDEN]))), 2, axis=1
        )
        new = np.tanh(a[:, 2 * HIDDEN :] + reset * b[:, 2 * HIDDEN :])
        state = new + update * (state - new)
        if j >= RECENT:
            curves.append(state @ weights["read.weight"].T + weights["read.bias"])
    y = np.stack(curves, axis=1)
    return y[..., :2], 0.03 + np.logaddexp(0.0, y[..., 2:])


def predict_arrays(net, history, logs):
    """Batch inference in physical units. Two positive spreads flank the point."""
    ref = reference(history)
    x = np.concatenate((logs, features(history, ref)), axis=2)
    estimates, spreads = zip(*(_forward(member, x) for member in net))
    point = history[:, -1:] + np.mean(estimates, axis=0) * ref.scale[:, None]
    low, high = np.split(np.mean(spreads, axis=0), 2, axis=-1)
    return point, low * ref.scale[:, None], high * ref.scale[:, None], ref


# Replaced only with the signature of a reviewed, aggregate training result.
PUBLIC_SHA256 = "bbb99a363f8d4d6211e79b446fd82e3d09d476081571dae26d4737f0354ef04f"
MOTION = ("walk", "run", "cycle", "strength", "other", "sleep")
NUTRIENTS = ("carb", "fat", "protein")
DOSE = (50, 20, 25)
FLAGS = ("meal", "meals_known", "dose_known", "activity_known", "sleep_known")


def checkpoint() -> str:
    """Read the integrity-checked JSON from the bundled offline resource."""
    raw = (files("human_worldmodel.studio3d") / "assets" / ASSET).read_bytes()
    if sha256(raw).hexdigest() != PUBLIC_SHA256:
        raise ValueError("Unexpected calibration checkpoint")
    text = raw.decode()
    if not text.startswith(PREFIX) or not text.endswith(SUFFIX):
        raise ValueError("Invalid calibration envelope")
    return text[len(PREFIX) : -len(SUFFIX)]


def _encode(entry, angle):
    """Match the Studio's physical units and distinguish unknown logs from rest."""
    out = np.zeros(16)
    out[:2] = np.sin(angle), np.cos(angle)
    if entry is None:
        return out
    if not isinstance(entry, dict) or entry.keys() - {*MOTION, *NUTRIENTS, *FLAGS}:
        raise ValueError("Unexpected action fields")
    for key, value in entry.items():
        if key in FLAGS:
            if type(value) not in (int, bool) or value not in (0, 1):
                raise ValueError("Expected a log availability flag")
        elif (
            isinstance(value, bool)
            or not isinstance(value, (int, float))
            or not np.isfinite(value)
            or value < 0
            or key in MOTION
            and value > 1
        ):
            raise ValueError("Invalid nutrient amount or activity fraction")
    meal = entry.get("meal", False)
    food = entry.get("meals_known", True)
    dose = food and entry.get("dose_known", True)
    active = entry.get("activity_known", True)
    sleep = entry.get("sleep_known", True)
    out[2] = food and meal
    out[12:16] = food, dose, active, sleep
    for i, k in enumerate(NUTRIENTS):
        amount = entry.get(k, 0)
        if amount and not meal:
            raise ValueError("Nutrients require a meal")
        if dose and amount > DOSE[i] * 3:
            raise ValueError("Meal exceeds forecast input limits")
        if dose:
            out[i + 3] = amount / DOSE[i]
    for i, k in enumerate(MOTION):
        if sleep if k == "sleep" else active:
            out[i + 6] = entry.get(k, 0)
    return out


def diary(clock, past=None, plan=None):
    """Encode the 48 five-minute bins straddling a local issue minute."""
    if type(clock) is not int or not 0 <= clock < 1440:
        raise ValueError("Expected a local minute of day")
    mode = (
        ("blind" if plan is None else "future")
        if past is None
        else ("past" if plan is None else "plan")
    )
    result = []
    for offset, entries in ((-RECENT, past), (0, plan)):
        if entries is not None and (
            not isinstance(entries, (list, tuple)) or len(entries) != HORIZON
        ):
            raise ValueError("Expected 24 action bins")
        for i in range(HORIZON):
            if entries is not None and not isinstance(entries[i], dict):
                raise ValueError("Expected a dictionary per supplied bin")
            angle = (clock + STEP * (offset + i)) % 1440 * (2 * np.pi / 1440)
            result.append(_encode(None if entries is None else entries[i], angle))
    return np.stack(result), mode


class CalibratedSensors:
    """Immutable population parameters. The supplied history personalizes each call."""

    fingerprint = PUBLIC_SHA256

    def __init__(self, net, scales):
        self._net = net
        self._scales = scales

    @classmethod
    def public(cls):
        """Load the local checkpoint with no network, training or device access."""
        raw = json.loads(checkpoint())
        if raw["schema"] != SCHEMA or raw["recipe"]["input_size"] != INPUTS:
            raise ValueError("Unsupported calibration model")
        net = [
            {
                k: np.asarray(v, dtype=np.float32).astype(float)
                for k, v in member.items()
            }
            for member in raw["net"]
        ]
        scales = {
            k: np.asarray(v["personal"], dtype=float) for k, v in raw["scales"].items()
        }
        return cls(net, scales)

    def predict(self, history, clock, *, past=None, plan=None):
        """Predict both sensors at 5, 10, …, 120 minutes from an issue time.

        History runs oldest to newest, each pair [CGM mg/dL, pulse bpm].
        Use None or NaN for a gap. Ensure the measurements have already
        arrived. Omit a diary side to mask it. A supplied side has 24 dicts,
        one per five minutes. An empty dict is a known, empty interval.
        """
        raw = np.asarray(history, dtype=object)
        numeric = (int, float, np.integer, np.floating)
        if raw.ndim != 2 or any(
            v is not None and (isinstance(v, bool) or not isinstance(v, numeric))
            for v in raw.flat
        ):
            raise ValueError("Expected rows of numeric sensor pairs")
        h = raw.astype(float)
        logs, mode = diary(clock, past, plan)
        point, left, right, ref = predict_arrays(self._net, h[None], logs[None])
        band = self._scales[mode]
        one = Reference(ref.center[0], ref.scale[0], ref.count[0])
        return Forecast(
            point[0], point[0] - band * left[0], point[0] + band * right[0], one, mode
        )
