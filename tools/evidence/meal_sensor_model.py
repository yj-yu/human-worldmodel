"""A conditional model of post-meal CGM changes, with and without a body.

Training estimates only the first two moments on a fixed eight-point clock.
The observation API accepts a prefix, never the later measurements.
"""

from __future__ import annotations

import json
import subprocess
from hashlib import sha256

import numpy as np

if __package__:
    from . import fruit_model as reference
else:
    import fruit_model as reference

source = reference.source
ROOT = source.ROOT
HERE = source.HERE
PLAN = "efb0d326da13220de5428d6e2366f896f76691f5"
SOLVER = "3fc3d430ba4eff190041d7a3a3c4e09c7cbd475c"
ASSETS = ROOT / "src" / "human_worldmodel" / "studio3d" / "assets"
FILES = {
    **reference.FILES,
    "fruit_data": "125f9a69b0c805273c3d053ece9c10de95e288bb31e87e983ad826cb1f5f8f7e",
    "fruit_model": "2bd64684f8ec57df3815e3ed2d705d058e5f2470bbf90a4a1dfe2cb5cd45d271",
}
CLOCK = tuple(range(15, 121, 15))
TARGET = (60, 120)
COLS = [CLOCK.index(t) for t in TARGET]
RIDGE = 25.0
Z = 1.644853627
SIZE = len(CLOCK)
SEED = 14429
SHRINK = {"prior": (), "first": (0,), "last": (1,), "both": (0, 1)}
FITS = ("signals", "residual")
MAIN = "residual_both"
BASELINES = ("zero", "latest", "trend", "body", "decay", "profile_decay")
METHODS = (*BASELINES, *(f"{kind}_{issue}" for kind in FITS for issue in SHRINK))
FIT = HERE / "meal_sensor_fit.json"
DEV = HERE / "meal_sensor_internal.json"
EXT = HERE / "meal_sensor_transfer.json"


def simulator(menu):
    """Evaluate nutrient-only inputs in a local Node process."""
    for name, digest in FILES.items():
        path = ASSETS / f"hwm_{name}.js"
        if sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Use the reference modules from {SOLVER}")
    task = subprocess.run(
        ["node", HERE / "meal_sensor_sim.cjs"],
        input=json.dumps(menu, allow_nan=False),
        text=True,
        capture_output=True,
        check=True,
        timeout=70,
    )
    curves = np.array(json.loads(task.stdout), dtype=float)
    if curves.shape != (len(menu), SIZE) or not np.isfinite(curves).all():
        raise ValueError("Unexpected tissue output")
    return curves


def breakfasts(components):
    return simulator([list(map(float, row)) for row in components])


def bath():
    return simulator(list(source.FOODS))


def fit(changes, body):
    y = np.asarray(changes, dtype=float)
    b = np.asarray(body, dtype=float)
    if y.shape != b.shape or y.ndim != 2 or y.shape[1] != SIZE or len(y) < 2:
        raise ValueError("Need aligned complete training visits")
    if not np.isfinite(y).all() or not np.isfinite(b).all():
        raise ValueError("Incomplete training values")
    result = {}
    for key, r in zip(FITS, (y, y - b), strict=True):
        mean = r.mean(axis=0)
        tmp = r - mean
        cov = (tmp.T @ tmp) / len(tmp)
        result[key] = {"mean": mean, "cov": cov}
    return result


def kernel(params, issue):
    """Return the linear gain, future intercept and pointwise half-width."""
    m = np.asarray(params["mean"], dtype=float)
    cov = np.asarray(params["cov"], dtype=float)
    if (
        m.shape != (SIZE,)
        or cov.shape != (SIZE, SIZE)
        or not np.isfinite(m).all()
        or not np.isfinite(cov).all()
    ):
        raise ValueError("Invalid fit")
    if (
        not np.allclose(cov, cov.T, rtol=0, atol=1e-9)
        or np.linalg.eigvalsh(cov).min() < -1e-7
    ):
        raise ValueError("Invalid covariance")
    k = cov + RIDGE * np.eye(SIZE)
    obs = list(SHRINK[issue])
    future = list(range(2, SIZE))
    cross = k[np.ix_(obs, future)]
    gain = (
        np.linalg.solve(k[np.ix_(obs, obs)], cross)
        if obs
        else np.zeros((0, len(future)))
    )
    intercept = m[future] - m[obs] @ gain
    var = np.diag(k)[future] - np.sum(cross * gain, axis=0)
    if (var <= 0).any():
        raise ValueError("Nonpositive forecast variance")
    return gain, intercept, Z * np.sqrt(var)


def apply(model, early, simulation):
    """Forecast in batches. No target trajectory may enter this interface.

    Every column of simulation must come from the locked synthetic model.
    early holds the two *observed* changes relative to pre-meal baseline.
    """
    early = np.asarray(early, dtype=float)
    body = np.asarray(simulation, dtype=float)
    if early.ndim != 2 or early.shape[1] != 2 or body.shape != (len(early), SIZE):
        raise ValueError("Only the first two observed changes are allowed")
    if not np.isfinite(early).all() or not np.isfinite(body).all():
        raise ValueError("Missing input")
    shape = body[:, 2:].shape
    latest = np.broadcast_to(early[:, 1:2], shape)
    rate = np.clip(early[:, 1:2] - early[:, 0:1], -30, 30)
    weight = np.exp(-(np.array(CLOCK[2:]) - 30) / 45)
    profile = np.asarray(model["signals"]["mean"], dtype=float)
    point = {
        "zero": np.zeros(shape),
        "latest": latest,
        "trend": latest + rate,
        "body": body[:, 2:],
        "decay": body[:, 2:] + (latest - body[:, 1:2]) * weight,
        "profile_decay": profile[2:] + (latest - profile[1]) * weight,
    }
    bands = {}
    for kind in FITS:
        path = body if kind == "residual" else np.zeros_like(body)
        for issue, columns in SHRINK.items():
            name = f"{kind}_{issue}"
            gain, intercept, half = kernel(model[kind], issue)
            prefix = early[:, columns] - path[:, columns]
            point[name] = path[:, 2:] + intercept + prefix @ gain
            bands[name] = np.broadcast_to(half, shape)
    return point, bands
