"""Two labels per prediction and the same causal features for both of them."""

from __future__ import annotations

import json
import subprocess
from hashlib import sha256

import numpy as np

if __package__:
    from . import fruit_model as fruit
else:
    import fruit_model as fruit

source = fruit.source
ROOT = source.HERE
PLAN = "87f26494707ea4683fb382786e29b426d1a96237"
SOLVER = "6db65d931a29dfd1bca8ab1cb1e0df0a255b7421"
TARGETS = (30, 45, 60, 90, 120)
ISSUES = tuple(t - 15 for t in TARGETS)
CHANNELS = ("blood", "sensor")
METHODS = ("paired", "history", "body", "mean", "hold", "trend")
FEATURES = ("sensor_change", "last_increment", "body_blood", "body_tissue")
SCALE = 20.0
LIMIT = 4.0
PENALTY = 0.05
SEED = 33051
BAND = 0.9
FIT = ROOT / "meal_pair_fit.json"
DEV = ROOT / "meal_pair_internal.json"
EXT = ROOT / "meal_pair_transfer.json"
SPEC = {
    "plan": PLAN,
    "solver": SOLVER,
    "targets": list(TARGETS),
    "issues": list(ISSUES),
    "channels": list(CHANNELS),
    "features": list(FEATURES),
    "scale": SCALE,
    "clip": LIMIT,
    "ridge": PENALTY,
    "seed": SEED,
    "coverage": BAND,
    "workbook": source.WORKBOOK,
}


def reference(breakfast=False):
    """No measurements enter Node. Return changes from the simulated meal onset."""
    base = source.ROOT / "src/human_worldmodel/studio3d/assets"
    for name, digest in fruit.FILES.items():
        if sha256((base / f"hwm_{name}.js").read_bytes()).hexdigest() != digest:
            raise ValueError(f"Use reference solver at {SOLVER}")
    if not breakfast:
        if (
            sha256((ROOT / "fruit_sim.cjs").read_bytes()).hexdigest()
            != "8742077fb338a57ba18a40e0eaa8405e37428534e6f578292334629a0d64d44e"
        ):
            raise ValueError("Bath simulation changed")
        return fruit.reference()[:, 1:]
    energy = 2121 / 4.184
    menu = {
        "amount": 0.76 * energy / 4,
        "fat": 0.10 * energy / 9,
        "protein": 0.14 * energy / 4,
        "fiber": 0,
        "duration": 15,
    }
    result = subprocess.run(
        ["node", ROOT / "meal_pair_sim.cjs"],
        input=json.dumps(menu),
        capture_output=True,
        text=True,
        check=True,
        timeout=50,
    )
    a = np.array(json.loads(result.stdout))
    if a.shape != (121, 2) or not np.isfinite(a).all() or a[0].any():
        raise ValueError("Invalid synthetic breakfast")
    return a[list(TARGETS)]


def features(previous, latest, body):
    previous, latest, body = (
        np.asarray(x, dtype=float) for x in (previous, latest, body)
    )
    if previous.shape != latest.shape or body.shape != (*latest.shape, 2):
        raise ValueError("Unmatched clocks")
    return np.concatenate(
        [latest[..., None], (latest - previous)[..., None], body], axis=-1
    )


def design(inputs):
    if inputs.shape[-1] != len(FEATURES) or not np.isfinite(inputs).all():
        raise ValueError("Expected complete paired inputs")
    slopes = np.clip(inputs / SCALE, -LIMIT, LIMIT)
    return np.concatenate([np.ones_like(slopes[..., :1]), slopes], axis=-1)


def fit(inputs, truth):
    if (
        inputs.ndim != 3
        or inputs.shape[1:] != (5, 4)
        or len(inputs) < 2
        or truth.shape != (*inputs.shape[:2], 2)
        or not np.isfinite(truth).all()
    ):
        raise ValueError("Need complete visits to fit")
    x = design(inputs).transpose(1, 0, 2)
    y = truth.transpose(1, 0, 2) / SCALE
    result = {}
    for method, columns in (("paired", 5), ("history", 3), ("mean", 1)):
        z = x[:, :, :columns]
        zt = z.transpose(0, 2, 1)
        penalty = np.diag([0] + [PENALTY * len(inputs)] * (columns - 1))
        result[method] = np.linalg.solve(zt @ z + penalty, zt @ y)
    return result


def predict(inputs, params):
    """Predict one time or a broadcast batch of times using only supplied rows."""
    x = design(inputs)
    result = {}
    for method, width in (("paired", 5), ("history", 3), ("mean", 1)):
        coef = np.asarray(params[method], dtype=float)
        if coef.shape[-2:] != (width, 2) or not np.isfinite(coef).all():
            raise ValueError("Incorrect coefficients")
        z = x[..., :width]
        v = SCALE * (z[..., None, :] @ coef)[..., 0, :]
        if v.shape != (*x.shape[:-1], 2):
            raise ValueError("Incorrect issue count")
        result[method] = v
    result["body"] = inputs[..., 2:].copy()
    latest = inputs[..., 0]
    result["hold"] = np.repeat(latest[..., None], 2, axis=-1)
    result["trend"] = result["hold"] + np.clip(inputs[..., 1:2] / 2, -60, 60)
    return result


def issue(params, target, prior, latest, blood, tissue):
    if target not in TARGETS:
        raise ValueError("Invalid target")
    select = {k: v[TARGETS.index(target)] for k, v in params.items()}
    return predict(features(prior, latest, [blood, tissue]), select)


def band(truth, forecast):
    if (
        forecast.ndim != 3
        or truth.shape != forecast.shape
        or truth.shape[1:] != (5, 2)
        or len(truth) == 0
        or not np.isfinite(forecast - truth).all()
    ):
        raise ValueError("Need finite paired outcomes")
    errors = np.abs(forecast - truth).max(axis=-1)
    return np.sort(errors, axis=0)[int(np.ceil(BAND * len(errors))) - 1]
