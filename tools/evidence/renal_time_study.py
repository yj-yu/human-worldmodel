"""Train and test one renal response at a time on graph-derived observations."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import renal_time_model as m
    from . import renal_time_source as source
else:
    import renal_time_model as m
    import renal_time_source as source

REPORT = Path(__file__).with_name("renal_time_results.json")
LABELS = ("zero", "fixed", "fixed_shift", "fixed_pools", "instant", "shift", "pools")
HALF = 10  # grid index for 5 min


def train(errors, include):
    """[model, person, delay, saturation]. Exclude fixed curve in slot 0."""
    if not len(include):
        raise ValueError("training fold")
    loss = errors[:, include, :, 1:].mean(axis=1)

    def fit(table):
        d, s = np.unravel_index(np.argmin(table), table.shape)
        return int(d), int(s + 1)

    return {"instant": fit(loss[0, :1]), "shift": fit(loss[0]), "pools": fit(loss[1])}


def settings(chosen):
    return {k: [float(m.DELAY[d]), float(m.SAT[s])] for k, (d, s) in chosen.items()}


def integrate(times, row):
    """Common window with both boundaries measured in these panels."""
    if times[0] > 5 or times[-1] < 25 or np.any(np.diff(times) <= 0):
        raise ValueError("Area support")
    t = np.r_[5, times[(times > 5) & (times < 25)], 25]
    y = np.interp(t, times, row)
    return float(((y[1:] + y[:-1]) * np.diff(t)).sum() / 2)


def choices(trace, pred, fit):
    raw, mixed = pred
    return {
        "zero": np.zeros_like(trace.rates),
        "fixed": raw[0, 0],
        "fixed_shift": raw[HALF, 0],
        "fixed_pools": mixed[HALF, 0],
        "instant": raw[fit["instant"]],
        "shift": raw[fit["shift"]],
        "pools": mixed[fit["pools"]],
    }


def primary(scores):
    out = {}
    for other in ("instant", "shift"):
        paired = scores["pools"] - scores[other]
        out[other] = {
            "delta": paired.mean(),
            "improved": sum(int(v < 0) for v in paired),
            "pairs": list(paired),
        }
    return out


def evaluate(traces, jump=False, step=0.25, brief=False):
    pred = [m.responses(t, jump, step) for t in traces]
    errors = np.stack(
        [
            np.abs(np.array(p) - t.rates).mean(axis=-1)
            for p, t in zip(pred, traces, strict=True)
        ],
        axis=1,
    )
    fits = []
    panels = []
    predictions = []
    ids = np.arange(len(traces))
    for i, t in enumerate(traces):
        fit = train(errors, ids[ids != i])
        fits.append(settings(fit))
        panels.append(choices(t, pred[i], fit))
    scores = {
        k: np.array(
            [np.abs(p[k] - t.rates).mean() for t, p in zip(traces, panels, strict=True)]
        )
        for k in LABELS
    }
    if brief:
        return primary(scores)["instant"]["delta"]

    mae = {k: v.mean() for k, v in scores.items()}
    obs = [integrate(t.times, t.rates) for t in traces]
    area = {
        k: [integrate(t.times, p[k]) for t, p in zip(traces, panels, strict=True)]
        for k in LABELS
    }
    for t, p in zip(traces, panels, strict=True):
        predictions.append(
            {
                "minute": t.times.tolist(),
                "loss": t.rates.tolist(),
                **{k: p[k].tolist() for k in LABELS},
            }
        )
    return {
        "n": [len(t.times) for t in traces],
        "fits": fits,
        "pooled": settings(train(errors, ids)),
        "mae": mae,
        "abs_by_panel": {k: v.tolist() for k, v in scores.items()},
        "pools_minus": primary(scores),
        "area_observed": obs,
        "area_reconstructed": area,
        "area_mae": {k: np.abs(np.array(v) - obs).mean() for k, v in area.items()},
        "reconstruction": predictions,
    }


def audit(traces):
    largest = balance = 0.0
    for t in traces:
        for jump, step in ((False, 0.25), (True, 0.25), (False, 0.125)):
            _, pool = m.responses(t, jump, step)
            for d, s in [(1, 1), (3, 22), (HALF, 0), (20, 30), (30, 51)]:
                values, err = m.rollout(t, m.DELAY[d], m.SAT[s], jump, step)
                largest = max(largest, float(np.abs(values - pool[d, s]).max()))
                balance = max(balance, float(err))
    if largest > 1e-9 or balance > 1e-8:
        raise ArithmeticError("Audit")
    return {"rate_error_below_1e_9": True, "mass_error_below_1e_8": True}


def report():
    traces = source.series()
    rng = np.random.default_rng(7412)
    stress = [evaluate(source.series(rng=rng), brief=True) for _ in range(256)]
    out = {
        "source": sha256(source.PIXELS.read_bytes()).hexdigest(),
        "reading": source.comparison(),
        "units": {"rate_area": "mg", "rate": "mg/min", "fit": ["min", "mmol/L"]},
        "audit": audit(traces),
        "main": evaluate(traces),
        "stress": {
            "draws": len(stress),
            "min": min(stress),
            "max": max(stress),
            "mean": np.mean(stress),
            "pools_lower": int(np.sum(np.asarray(stress) < 0)),
        },
        "sensitivity": {
            "jump": evaluate(traces, jump=True),
            "step": evaluate(traces, step=0.125),
            **{
                mode: evaluate(source.series(mode))
                for mode in ("fig3", "fig4", "overlap")
            },
        },
    }
    for table in out["sensitivity"].values():
        del table["reconstruction"]
    return out


def stable(obj):
    if isinstance(obj, dict):
        return {k: stable(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [stable(v) for v in obj]
    if isinstance(obj, float):
        return round(float(obj), 9)
    return obj


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    out = stable(report())
    data = json.dumps(out, allow_nan=False, indent=2) + "\n"
    for k in ["reading", "stress", "audit"]:
        print(k, out[k])
    for k in ["fits", "pooled", "mae", "pools_minus", "area_observed", "area_mae"]:
        print(k, out["main"][k])
    for k, v in out["sensitivity"].items():
        print(k, v["pools_minus"]["instant"])
    if args.check:
        if REPORT.read_text() != data:
            raise SystemExit("Results differ")
    else:
        REPORT.write_text(data)


if __name__ == "__main__":
    main()
