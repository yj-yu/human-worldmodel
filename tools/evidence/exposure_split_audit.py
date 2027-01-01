"""Case review after the primary urinary excess. Fit or score no new trials."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import exposure_partition as p
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
r = p.r
METHODS = ("linked", "fixed", "varied", "urine4", "urine12")


def accumulation(circuit, mg, blood):
    # Direct input. Reconstruct the interval for the same support
    # independently from the augmented integral used in forecast.
    adj = circuit.infer(mg, blood)
    out = {}
    for i, path in enumerate(circuit.candidates):
        pr = adj.prob[i]
        if pr < 1e-15:
            continue
        mass = p.model.solve(path, (0.0, 24.0), circuit.net.events, (1,))[0][0] * mg
        parts = p.balance(path, *mass)
        for k, v in parts.items():
            out[k] = out.get(k, 0.0) + pr * adj.mean[i] * v
    est = mg * ((adj.mean * adj.prob) @ circuit.loss()[:, -1]) / 100
    if not np.isclose(est, out["urinary"], atol=1.0e-8, rtol=1.0e-8):
        raise ArithmeticError("Urine accumulator")
    out["apparent"] = out["urinary"] * 1000 / out["vein"] / 0.06
    return out


def trapezoid(times, y):
    return np.sum(np.diff(times) * (y[1:] + y[:-1]) * 0.5)


def assess(name, record, details=True):
    a = r.src.ARMS[name]
    values = record["plasma"]
    urine = record["urinary"]
    h = [float(values[t]) for t in r.l.PANEL]
    t = np.array(sorted({0.0, *values}))
    obs = np.array([values.get(k, 0.0) for k in t])
    exposure = trapezoid(t, obs)
    methods = {}
    for k in METHODS:
        slot = k.startswith("urine")
        hour = int(k[5:]) if slot else 0
        if slot and hour not in urine:
            continue
        prior = "varied" if slot else k
        circuit = p.design(a.repeats, prior)
        collection = (hour, urine[hour], p.WIDTH[hour]) if slot else None
        pred = p.predict(circuit, a.mg, h, collection)
        pos = r.position(t, circuit.net.clock)
        cp = pred["plasma"][pos]
        ok = t > max(6, hour)
        recovery = pred["recovery"]
        row = {
            key: pred[key]
            for key in ("interval", "area", "effective", "capped", "fraction", "rate")
        }
        row.update(
            plasma=cp[ok],
            hours=t[ok],
            error=abs(cp[ok] - obs[ok]).mean() / max(obs),
            dose_percent=float(recovery[-1]),
            observed=urine.get(24),
            reading_errors={
                str(int(t)): float(recovery[r.HOURS.index(t)] - y)
                for t, y in urine.items()
            },
        )
        if k in ("linked", "fixed") and details:
            row["flux"] = accumulation(circuit, a.mg, h)
        methods[k] = row
    scale = {}
    for at in (4, 12):
        if at not in urine:
            continue
        b = methods["linked"]
        scale[str(at)] = (
            b["dose_percent"] * urine[at] / (b["reading_errors"][str(at)] + urine[at])
        )
    return {
        "trial": a.name,
        "episode": a.repeats,
        "known": urine.get(24),
        "auc_linear": exposure,
        "apparent": None if not urine else 10 * a.mg * urine[24] / exposure / 0.06,
        "estimates": methods,
        "ratio": scale,
    }


def aggregate(profiles):
    groups = {}
    for row in profiles.values():
        if row["known"] is not None:
            groups.setdefault(row["trial"], []).append(row)
    pooled = {}
    for key in (*METHODS, "4", "12"):
        effect = []
        plasma = []
        inside = 0
        bias = []
        for records in groups.values():
            changes = []
            if key in METHODS:
                block = [z["estimates"][key] for z in records]
                plasma.append(np.mean([b["error"] for b in block]))
            for v in records:
                if key in METHODS:
                    item = v["estimates"][key]
                    pred = item["dose_percent"]
                    lo, hi = item["interval"]
                    inside += int(lo <= v["known"] <= hi)
                else:
                    pred = v["ratio"][key]
                changes.append(pred - v["known"])
            effect.append(np.mean(np.abs(changes)))
            bias.append(np.mean(changes))
        pooled[key] = {"mae": np.mean(effect), "bias": np.mean(bias)}
        if key in METHODS:
            pooled[key].update(inside=inside, plasma=np.mean(plasma))
    return pooled


def increments(profiles, hour):
    """Exclude the observed amount itself from the outcome.

    Only the 12–24 h contrast is entirely after the final plasma input.
    The 4–24 h contrast overlaps the last two hours of that blood panel.
    """
    if hour not in (4, 12):
        raise ValueError("Collection boundary")
    tag = str(hour)
    output = {}
    for method in ("linked", "fixed", "varied", "urine" + tag, "ratio"):
        group = {}
        errors = {}
        for key, row in profiles.items():
            if row["known"] is None:
                continue
            if method == "ratio":
                # Ratio method matches the supplied recovery exactly.
                residual = row["ratio"][tag] - row["known"]
            else:
                signed = row["estimates"][method]["reading_errors"]
                residual = signed["24"] - signed[tag]
            group.setdefault(row["trial"], []).append(residual)
            errors[key] = residual
        output[method] = {
            "mae": np.mean([np.mean(np.abs(x)) for x in group.values()]),
            "bias": np.mean([np.mean(x) for x in group.values()]),
            "errors": errors,
        }
    return output


def run(folder):
    data = r.src.study(folder)
    profiles = {k: assess(k, g) for k, g in data.items()}
    return {
        "cases": profiles,
        "comparison": aggregate(profiles),
        "increments": {str(h): increments(profiles, h) for h in (4, 12)},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    a = parser.parse_args()
    payload = simplify(run(a.folder))
    a.out.write_text(json.dumps(payload, indent=2, allow_nan=False) + "\n")
    for k, v in payload["comparison"].items():
        print(k, v)
