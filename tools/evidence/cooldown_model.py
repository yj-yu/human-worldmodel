"""Timed forecasts during active treadmill recovery. See COOLDOWN_PLAN.md."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
PLAN = "f2861850748942fd8e4a2e48c556899eee9a7d7e"
LOCK = HERE / "cooldown_fit.json"
RESULTS = HERE / "cooldown_results.json"
CYCLES = {"1999": "", "2001": "_B", "2003": "_C"}
KEY = {
    "R": "BPXPLS",
    "E": "CVDS2HR",
    "F": "CVDR1HR",
    "Y": "CVDR2HR",
    "P": "CVDS2SY",
    "Q": "CVDR1SY",
    "Z": "CVDR2SY",
}
CONTEXT = (
    "RIDAGEYR",
    "CVDVOMAX",
    "CVAWS1",
    "CVDS1S",
    "CVDS2S",
    "CVAWG1",
    "CVDS1G",
    "CVDS2G",
    "CVDWHR",
    "CVDS1HR",
)
# (endpoint, ordered inputs). No post-exercise prediction or derived VO2max.
PULSE = {
    "early": ("F", ("R", "E")),
    "initial": ("Y", ("R", "E")),
    "update": ("Y", ("R", "E", "F")),
    "latest": ("Y", ("F",)),
    "pair": ("Y", ("E", "F")),
    "context": ("Y", ("R", "E", "F", *CONTEXT)),
    "netInitial": ("Y", ("R", "E")),
    "netUpdate": ("Y", ("R", "E", "F")),
}
CUFF = {
    "pressureEarly": ("Q", ("P",)),
    "pressureInitial": ("Z", ("P",)),
    "pressureUpdate": ("Z", ("P", "Q")),
    "pressurePulse": ("Z", ("P", "R", "E", "F")),
    "pressureBoth": ("Z", ("P", "Q", "R", "E", "F")),
    "pulseSubset": ("Y", ("R", "E", "F")),
    "pulseBoth": ("Y", ("R", "E", "F", "P", "Q")),
}
SEEDS = (2301, 2302, 2303)
WEIGHT = 0.01


def encode(obj):
    return json.dumps(obj, allow_nan=False, sort_keys=True, indent=2) + "\n"


def validate(folder):
    path = Path(folder).resolve(strict=True)
    if path.is_relative_to(ROOT):
        raise ValueError("Keep survey files outside the checkout")
    return path


def load(folder, year):
    """Read one verified cycle. Only P, Q, Z can be missing after selection."""
    folder = validate(folder)
    if __package__:
        from . import treadmill as tm
    else:
        import treadmill as tm
    if CONTEXT[2:] != (*tm.SPEED, *tm.GRADE, *tm.HR[:2]):
        raise ValueError("Changed exposure columns")
    frame = tm.cohort(folder, CYCLES[year], recovery=True, with_cuff=True)
    if not frame[tm.HR + tm.RECOVERY_HR].gt(0).all().all():
        raise ValueError("Invalid pulse in complete test")
    if not frame.RIAGENDR.isin([1, 2]).all():
        raise ValueError("Missing recorded sex")
    return frame.rename(columns={v: k for k, v in KEY.items()})


def subset(table):
    mask = table[["P", "Q", "Z"]].gt(0).all(axis=1)
    return table.loc[mask].copy()


def column(table, key):
    x = np.asarray(table[key], dtype=float)
    if not np.isfinite(x).all():
        raise ValueError("Missing " + key)
    return x


def source(table, features):
    return np.column_stack([column(table, k) for k in features])


def network(z, layers):
    for i, layer in enumerate(layers):
        z = z @ np.array(layer["w"]).T + layer["b"]
        if i + 1 < len(layers):
            z = np.tanh(z)
    return z[:, 0]


def predict(fit, table):
    x = source(table, fit["inputs"])
    z = (x - fit["mean"]) / fit["scale"]
    if "net" in fit:
        delta = np.mean([network(z, n) for n in fit["net"]], axis=0)
        return column(table, "E") + fit["intercept"] + fit["spread"] * delta
    return fit["intercept"] + z @ fit["slope"]


def radius(misses):
    sample = np.sort(np.abs(np.asarray(misses, dtype=float)))
    k = (9 * (sample.size + 1) + 9) // 10  # ceil(0.90 * (m+1)), one-based
    if sample.ndim != 1 or k > len(sample) or not np.isfinite(sample).all():
        raise ValueError("Invalid calibration sample")
    return float(sample[k - 1])


def curve(e, f, y):
    """Smallest common tolerance to satisfy the slope inequality at 0,50,110."""
    gap = (11 * f - 6 * e - 5 * y) / 5
    return gap, np.maximum(0, gap) / 4.4
