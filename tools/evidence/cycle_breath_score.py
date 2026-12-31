"""Simultaneous, participant-balanced comparisons for cycling stages."""

from __future__ import annotations

import json
import subprocess
from dataclasses import dataclass
from functools import lru_cache

import numpy as np

if __package__:
    from . import cycle_breath_model as m
    from . import ergometry
else:
    import cycle_breath_model as m
    import ergometry

SIMULATION = """
require(process.argv[1]);
const D=globalThis.HWMStudio.Dynamics;
const requests=JSON.parse(require('fs').readFileSync(0,'utf8'));
const result=requests.map(({age,mass,loads,time})=>loads.map(amount=>{
  const e=D.makeEvent('ergometer',0,{amount,duration:time});
  const v=D.plan({age,mass},[e],time).data;
  return [v.ventilation[time],v.breaths[time],v.oxygen[time]*mass/1000];
}));
console.log(JSON.stringify(result));
"""


def simulate(people, duration):
    if m.checksum(ergometry.DYNAMICS) != m.DYNAMICS:
        raise ValueError("Reproduce with the frozen world version")
    requests = [
        {"age": s.age, "mass": s.kg, "loads": s.power.tolist(), "time": duration}
        for s in people
    ]
    result = subprocess.run(
        ["node", "-e", SIMULATION, str(ergometry.DYNAMICS)],
        check=True,
        input=json.dumps(requests, allow_nan=False),
        text=True,
        capture_output=True,
        timeout=75,
    )
    rows = [np.asarray(r, dtype=float) for r in json.loads(result.stdout)]
    if any(
        r.shape != (len(s.power), 3) or not np.isfinite(r).all()
        for r, s in zip(rows, people, strict=True)
    ):
        raise ValueError("Unexpected simulator output")
    return rows


@dataclass(frozen=True)
class Stage:
    watts: int
    owner: int
    observed: np.ndarray
    mean: np.ndarray
    mae: np.ndarray
    missing: np.ndarray
    nonpositive: np.ndarray


def predict(person, observed_world, model):
    """No higher-load measurements enter the forecasts."""
    low = person.readings[0, :3]
    xs = person.power
    s = model.shared(person.age, person.kg, xs)
    corrected = model.personal(person.age, person.kg, xs[1:], xs[0], low)
    scores = {
        "personal": corrected,
        "shared": s[1:],
        "full": s[1:] + (low - s[0]),
        "hold": np.broadcast_to(low, s[1:].shape),
        "world": observed_world[1:],
        "anchored_world": observed_world[1:] + (low - observed_world[0]),
    }
    return scores


def estimate(people, simulated, external=None):
    rows = []
    for i, (person, body) in enumerate(zip(people, simulated, strict=True)):
        donors = people[:i] + people[i + 1 :]
        model = external if external is not None else m.fit(donors)
        forecasts = predict(person, body, model)
        errors = np.array(
            [s.readings[0, :3] - model.shared(s.age, s.kg, s.power[0]) for s in donors]
        )
        # Keep the full donor distribution through the nonlinear ratio and
        # the absolute value. Each recipient still contributes one error.
        other = forecasts["shared"][:, None, :] + model.alpha * errors[None, :, :]
        for j, v in enumerate(person.readings[1:]):
            values = [m.ratio(forecasts[k][j : j + 1]) for k in m.ARMS[:-1]]
            values.append(m.ratio(other[j]))
            rows.append(
                Stage(
                    int(person.power[j + 1]),
                    i,
                    v,
                    np.array([y.mean(axis=0) for y in values]),
                    np.array([abs(y - v).mean(axis=0) for y in values]),
                    np.array([np.sum(~np.isfinite(y), axis=0) for y in values]),
                    np.array([np.sum(y <= 0, axis=0) for y in values]),
                )
            )
    return rows


@lru_cache(maxsize=20)
def draws(n):
    return np.random.default_rng(m.SEED).integers(n, size=(m.BOOT, n))


# Full and partial corrections may coincide. Do not count roundoff at
# different matrix shapes as a clinical or numerical win.
TIE = 1e-10


def paired(diff):
    n = len(diff)
    if n < 2:
        raise ValueError("Insufficient independent participants")
    bootstrap = diff[draws(n)].mean(axis=1)
    dropped = (diff.sum() - diff) / (n - 1)
    return {
        "difference": float(diff.mean()),
        "interval": np.quantile(bootstrap, [0.025, 0.975]).tolist(),
        "delete_one": [float(dropped.min()), float(dropped.max())],
        "improved": int(np.sum(diff < -TIE)),
        "worse": int(np.sum(diff > TIE)),
        "ties": int(np.sum(np.abs(diff) <= TIE)),
    }


def average(x, owners):
    return np.array([x[owners == i].mean(axis=0) for i in np.unique(owners)])


def summary(rows, comparisons=True):
    owner = np.array([r.owner for r in rows])
    reference = np.stack([r.observed for r in rows])
    predicted = np.stack([r.mean for r in rows])
    loss = np.stack([r.mae for r in rows])
    invalid = np.stack([r.missing for r in rows]).sum(axis=0)
    nonpositive = np.stack([r.nonpositive for r in rows]).sum(axis=0)
    out = {"people": len(set(owner)), "stages": len(rows), "metrics": {}}
    for h, key in enumerate(m.METRICS):
        common = np.isfinite(loss[:, :, h]).all(axis=1)
        who = owner[common]
        mae = average(loss[common, :, h], who)
        y = average(reference[common, h], who)
        fitted = average(predicted[common, :, h], who)
        metric = {
            "mean": float(y.mean()),
            "paired": {},
            "methods": {},
            "people": len(y),
            "stages": len(who),
        }
        for j, name in enumerate(m.ARMS):
            metric["methods"][name] = {
                "mean": float(fitted[:, j].mean()),
                "bias": float((fitted[:, j] - y).mean()),
                "mae": float(mae[:, j].mean()),
                "nonpositive": int(nonpositive[j, h]),
                "missing": int(invalid[j, h]),
            }
            if j and comparisons:
                metric["paired"][name] = paired(mae[:, 0] - mae[:, j])
        out["metrics"][key] = metric
    return out


def study(people, flow, minutes, model=None, coherent=True):
    world = simulate(people, minutes)
    estimates = estimate(people, world, model)
    powers = sorted({r.watts for r in estimates})
    anchor = np.array([s.readings[0] for s in people])
    profile = {
        "age": float(np.mean([s.age for s in people])),
        "mass": float(np.mean([s.kg for s in people])),
        "watts": int(people[0].power[0]),
        "means": dict(zip(m.METRICS, anchor.mean(axis=0).tolist(), strict=True)),
    }
    out = {
        "flow": flow,
        "anchor": profile,
        "all": summary(estimates),
        "by_load": {
            str(w): summary([r for r in estimates if r.watts == w], w == 100)
            for w in powers
        },
    }
    if coherent:
        mismatch = [
            np.abs(s.readings[:, 3] - s.readings[:, 0] / s.readings[:, 1]).mean()
            for s in people
        ]
        out["mean_tidal_discrepancy_liters"] = float(np.mean(mismatch))
    return out


def rounded(obj):
    if isinstance(obj, dict):
        return {k: rounded(v) for k, v in obj.items()}
    if isinstance(obj, (tuple, list)):
        return [rounded(v) for v in obj]
    if isinstance(obj, (float, np.floating)):
        return round(float(obj), 9)
    if isinstance(obj, np.integer):
        return int(obj)
    return obj
