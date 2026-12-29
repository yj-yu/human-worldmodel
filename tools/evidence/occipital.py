"""Fit and freeze conditional brain responses without reading held-out brain points.

See OCCIPITAL_PLAN.md. Plasma changes and the MRS response are both plotted
in mmol/L. The 2022 input axis conflict is part of the experiment.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from functools import lru_cache
from pathlib import Path
import numpy as np


HERE = Path(__file__).resolve().parent
PIXELS = HERE / "occipital_pixels.json"
LOCK = HERE / "occipital_lock.json"
ENDS = np.arange(10, 121, 10)
GRID = {
    "zero": np.array([0.0]),
    "instant": np.array([0.0]),
    "lag": np.arange(4, 361) / 4,
    "shift": np.arange(241) / 4,
}
GROUPS = ("lean", "obesity", "t2d", "week0", "week12")
SCALE = ("printed", "times10")
CLOCKS = ("windows", "endpoints")


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read():
    raw = json.loads(PIXELS.read_text(encoding="utf8"))
    assert raw["brainEndMin"] == ENDS.tolist()
    for k in ("week0", "week12"):
        assert "brainY" not in raw["sr22"][k]
    return raw


def values(y, axis):
    return (axis["zero"] - np.asarray(y, dtype=float)) * axis["max"] / (axis["zero"] - axis["top"])


def inputs(raw, key, scale="printed", jitter=None):
    if key not in GROUPS or scale not in SCALE:
        raise ValueError((key, scale))
    visit = key in GROUPS[3:]
    block = raw["sr22" if visit else "hwang17"]
    a = np.asarray(block[key]["plasmaY"], dtype=float)
    t = np.asarray(block["plasmaMin"])
    assert t[0] == 0 and t[-1] == 120 and np.all(np.diff(t) > 0) and t.shape == a.shape
    keep = np.isfinite(a)
    tp = t[keep]
    y = a[keep]
    if jitter is not None:
        y = y + jitter(len(y))
    plasma = values(y, block["plasmaAxis"])
    if scale == "times10" and visit:
        plasma *= 10
    return tuple(map(int, tp)), plasma


def training(raw, jitter=None):
    times, p = inputs(raw, "lean", jitter=jitter)
    b = raw["hwang17"]
    rows = np.asarray(b["lean"]["brainY"])
    if jitter is not None:
        rows = rows + jitter(len(rows))
    return times, p, values(rows, b["brainAxis"])


def _delay(t, v, d, clock):
    """Translate a linear spline; integrate by its quadratic primitive."""
    dx = np.diff(t)
    slope = np.diff(v, axis=0) / dx[:, None]
    area = np.vstack([np.zeros(len(t)), np.cumsum((v[:-1] + v[1:]) * dx[:, None] / 2, axis=0)])
    at = np.maximum(0, np.r_[0, ENDS][None, :] - d[:, None])
    j = np.clip(t.searchsorted(at, side="right") - 1, 0, len(t) - 2)
    u = (at - t[j])[..., None]
    if clock == "endpoints":
        return (v[j] + slope[j] * u)[:, 1:]
    return np.diff(area[j] + u * (v[j] + 0.5 * u * slope[j]), axis=1) / 10


def _relax(t, v, tau, clock):
    """Map each ramp to its end state and integral for every candidate τ."""
    knots = np.union1d(t, ENDS)
    point = np.stack([np.interp(knots, t, a) for a in v.T], axis=1)
    b = np.zeros((len(tau), len(t)))
    total = np.zeros_like(b)
    tau = tau[:, None]
    result = []
    for i, dt in enumerate(np.diff(knots)):
        start, stop = point[i : i + 2]
        # For e = exp(-dt/τ), the fraction of the ramp amplitude
        # present at its end is 1 - (1 - e) τ/dt.
        f = -np.expm1(-dt / tau)
        change = (start - b) * f + (stop - start) * (1 - f * tau / dt)
        total += (start + stop) * (0.5 * dt) - tau * change
        b += change
        if knots[i + 1] % 10 == 0:
            result.append(b.copy() if clock == "endpoints" else total / 10)
            total.fill(0)
    return np.stack(result, axis=1)


@lru_cache(maxsize=48)
def transfer(times, model, clock):
    """Linear response to absolute plasma values. Always centre on t=0."""
    if clock not in CLOCKS or times[0] != 0 or times[-1] != 120 or any(np.diff(times) <= 0):
        raise ValueError("Expected increasing 0–120 min knots and a known clock")
    t = np.array(times)
    v = np.eye(len(t))
    v = v - v[0]
    if model == "lag":
        return _relax(t, v, GRID[model], clock)
    if model == "zero":
        return np.zeros((1, len(ENDS), len(t)))
    return _delay(t, v, GRID[model], clock)


def fit(times, p, brain, model, clock):
    """Project through the origin. Supports a batch of perturbed readings."""
    target = np.atleast_2d(brain)
    curves = np.einsum("cmk,bk->bcm", transfer(times, model, clock), np.atleast_2d(p))
    denom = np.sum(curves * curves, axis=-1)
    proj = np.sum(curves * target[:, None, :], axis=-1)
    gain = np.maximum(0, np.divide(proj, denom, out=np.zeros_like(proj), where=denom > 0))
    loss = np.square(curves * gain[:, :, None] - target[:, None, :]).sum(axis=-1)
    selected = loss.argmin(axis=1)
    return selected, gain[np.arange(len(target)), selected]


def predict(times, plasma, params, model, clock):
    index, gain = params
    response = transfer(times, model, clock)[index]
    return np.einsum("bmk,bk->bm", response, np.atleast_2d(plasma)) * gain[:, None]


def make_lock():
    raw = read()
    trained = training(raw)
    out = {
        "pixelsSha256": digest(PIXELS),
        "training": "lean",
        "brainEndMin": ENDS.tolist(),
        "units": "plasma and brain change in mmol/L, minutes",
        "clocks": {},
    }
    for clock in CLOCKS:
        predictions = {}
        for model in GRID:
            coeff = fit(*trained, model, clock)
            record = {"minutes": float(GRID[model][coeff[0][0]]), "gain": round(float(coeff[1][0]), 12)}
            for group in GROUPS:
                for scale in SCALE if group in GROUPS[3:] else SCALE[:1]:
                    times, plasma = inputs(raw, group, scale)
                    curve = predict(times, plasma, coeff, model, clock)
                    key = group if scale == "printed" else group + "Times10"
                    record[key] = np.round(curve[0], 10).tolist()
            predictions[model] = record
        out["clocks"][clock] = predictions
    return out


def save(path, data, check):
    rendered = json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    if check:
        if path.read_text(encoding="utf8") != rendered:
            raise SystemExit(f"Stale result: {path.name}")
    else:
        path.write_text(rendered, encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    doc = make_lock()
    save(LOCK, doc, parser.parse_args().check)
    for k, v in doc["clocks"].items():
        print(k, {m: (row["minutes"], round(row["gain"], 5)) for m, row in v.items()})
