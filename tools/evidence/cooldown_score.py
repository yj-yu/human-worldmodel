"""Score frozen cooldown forecasts, record failures and test the shape inequality.

Run on the pinned public files, kept outside the checkout. The scoring path
cannot train a new model. Only unweighted aggregates leave this process.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import cooldown_model as m
else:
    import cooldown_model as m

LOCK_COMMIT = "916fe871b9004fec18732ff45d0b8008f5ecbef5"
DIGEST = "4c612fba72b63078ead93fd4bfcc269a45980f5fc233e6c07bcbcd6b5d3c4624"
NBOOT = 10_000
SEED = 230410


def locked():
    raw = m.LOCK.read_bytes()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Model lock has changed")
    x = json.loads(raw)
    if x["plan"] != m.PLAN:
        raise ValueError("Analysis plan has changed")
    return x


def r(x):
    return round(float(x), 6)


def score(est, truth, width=None):
    a, b = [np.asarray(v, dtype=float) for v in (est, truth)]
    if (
        a.ndim != 1
        or a.shape != b.shape
        or len(a) == 0
        or not np.isfinite([a, b]).all()
    ):
        raise ValueError("Bad comparison")
    e = a - b
    abs_e = np.abs(e)
    out = {
        "n": len(e),
        "observed": r(b.mean()),
        "mean": r(a.mean()),
        "mae": r(abs_e.mean()),
        "bias": r(e.mean()),
        "rmse": r(np.sqrt(np.mean(e * e))),
        "p90": r(np.quantile(abs_e, 0.90)),
    }
    if width is not None:
        hits = int(np.sum(abs_e <= width))
        out.update(covered=hits, coverage=r(hits / len(e)), width=r(2 * width))
    return out


def compare(new, old, actual):
    if not new.shape == old.shape == actual.shape or actual.ndim != 1:
        raise ValueError("Use paired endpoints on identical rows")
    v = np.abs(new - actual) - np.abs(old - actual)
    if not len(v) or not np.isfinite(v).all():
        raise ValueError("Invalid absolute error difference")
    rng = np.random.default_rng(SEED)
    means = np.empty(NBOOT)
    for first in range(0, NBOOT, 200):
        block = means[first : first + 200]
        idx = rng.integers(len(v), size=(len(block), len(v)))
        block[:] = v[idx].mean(axis=1)
    wins = int(np.sum(v < 0))
    losses = int(np.sum(v > 0))
    return {
        "difference": r(v.mean()),
        "interval": [r(x) for x in np.quantile(means, [0.025, 0.975])],
        "win": wins,
        "tie": len(v) - wins - losses,
        "loss": losses,
    }


def shape(x):
    e, f, y = (m.column(x, key) for key in "EFY")
    gap, slack = m.curve(e, f, y)
    sensitivity = []
    for change in (-10, -5, 0, 5, 10):
        g, t = m.curve(e + change, f, y)
        sensitivity.append(
            {
                "shift": change,
                "meanGap": r(g.mean()),
                "above": int(np.sum(g > 0)),
                "above22": int(np.sum(g > 22)),
                "meanTolerance": r(t.mean()),
            }
        )
    return {
        "n": len(e),
        "falls": [r((e - f).mean()), r((f - y).mean()), r((e - y).mean())],
        "excess": r(gap.mean()),
        "switch": r(max(0, gap.mean() / 1.2)),
        "toleranceQuartiles": [r(x) for x in np.quantile(slack, [0.25, 0.50, 0.75])],
        "sensitivity": sensitivity,
    }


def subgroups(data, forecast, width):
    age, sex, e, f, y = (
        m.column(data, k) for k in ("RIDAGEYR", "RIAGENDR", "E", "F", "Y")
    )
    change = e - f
    groups = {
        "age18to34": age < 35,
        "age35to49": age >= 35,
        "male": sex == 1,
        "female": sex == 2,
        "endLow": e < 140,
        "endMid": (e >= 140) & (e < 160),
        "endHigh": e >= 160,
        "rising": change < 0,
        "dropSmall": (change >= 0) & (change < 15),
        "dropLarge": change >= 15,
    }
    return {
        k: score(forecast[v], y[v], width) for k, v in groups.items() if v.sum() >= 20
    }


def production(x):
    if __package__:
        from . import treadmill as tm
    else:
        import treadmill as tm
    # Pass only the same prior state and earlier observations as treadmill.py.
    cols = [*tm.PROFILE, *tm.SPEED, *tm.GRADE, tm.HR[0]]
    inputs = x.rename(columns=m.KEY)[cols]
    traces = tm.recovery_traces(inputs)
    if traces.shape != (len(x), 3, 3):
        raise ValueError("Changed production solver shape")
    at = (traces[:, :, :-1] + 5 * traces[:, :, 1:]) / 6
    return {k: at[:, j, :] for j, k in [(1, "body"), (2, "warm")]}


def pulse_baselines(x, controls):
    r0, e, f = [m.column(x, key) for key in "REF"]
    return {
        "holdE": e,
        "holdF": f,
        "offsetE": e + controls["deltaE"],
        "offsetF": f + controls["deltaF"],
        "typical": np.full_like(e, controls["typical"]),
        "decay": r0 + controls["decay"] * (e - r0),
    }


def pressure_baselines(x, controls):
    p, q = [m.column(x, key) for key in "PQ"]
    return {
        "holdP": p,
        "holdQ": q,
        "offsetP": p + controls["deltaP"],
        "offsetQ": q + controls["deltaQ"],
    }


def assess(data, models, keys, baselines, pairs):
    endpoints = {k: t for k, (t, _) in keys.items()}
    forecasts = {k: m.predict(models[k], data) for k in keys}
    for k, (t, values) in baselines.items():
        if k in forecasts:
            raise ValueError("Duplicate forecast")
        forecasts[k] = values
        endpoints[k] = t
    metrics = {}
    contrasts = {}
    for k, y in forecasts.items():
        target = endpoints[k]
        metrics[k] = {
            "target": target,
            **score(y, m.column(data, target), models.get(k, {}).get("radius")),
        }
    for new, old in pairs:
        target = endpoints[new]
        if target != endpoints[old]:
            raise ValueError("Unequal targets")
        contrasts[f"{new}-{old}"] = compare(
            forecasts[new], forecasts[old], m.column(data, target)
        )
    return {"metrics": metrics, "pairs": contrasts}


def perturb(x, models, keys):
    out = {}
    for delta in (-5, 5):
        moved = x.assign(F=x["F"] + delta)
        out[str(delta)] = {}
        for name, (_, features) in keys.items():
            if "F" not in features:
                continue
            model = models[name]
            target = m.column(x, model["target"])
            estimate = m.predict(model, moved)
            out[str(delta)][name] = score(estimate, target, model["radius"])
    return out


def evaluate(folder):
    fit = locked()
    models = fit["models"]
    controls = fit["controls"]
    x = m.load(folder, "2003")
    if len(x) != 1177:
        raise ValueError("Unexpected size of evaluation sample")
    cuff = m.subset(x)
    if len(cuff) < 20:
        raise ValueError("Not enough complete cuff observations")
    traces = production(x)
    refs = {k: ("Y", v) for k, v in pulse_baselines(x, controls).items()}
    for k, v in traces.items():
        refs[k + "Early"] = ("F", v[:, 0])
        refs[k] = ("Y", v[:, 1])
    pairs = [
        ("update", k)
        for k in ("initial", "offsetF", "latest", "pair", "holdF", "offsetE", "warm")
    ]
    pairs += [
        ("netInitial", "initial"),
        ("netUpdate", "update"),
        ("netUpdate", "netInitial"),
        ("context", "update"),
        ("early", "warmEarly"),
        ("initial", "warm"),
        ("initial", "offsetE"),
    ]
    pulse = assess(x, models, m.PULSE, refs, pairs)
    pulse["groups"] = subgroups(
        x, m.predict(models["update"], x), models["update"]["radius"]
    )
    pulse["perturb"] = perturb(x, models, m.PULSE)
    cp = {k: ("Z", v) for k, v in pressure_baselines(cuff, controls).items()}
    cp["holdPEarly"] = ("Q", m.column(cuff, "P"))
    c_pairs = [
        ("pressureEarly", "holdPEarly"),
        ("pressureUpdate", "pressureInitial"),
        ("pressureUpdate", "holdQ"),
        ("pressureUpdate", "offsetQ"),
        ("pressureInitial", "offsetP"),
        ("pressurePulse", "pressureInitial"),
        ("pressureBoth", "pressureUpdate"),
        ("pressureBoth", "pressurePulse"),
        ("pulseBoth", "pulseSubset"),
    ]
    nested = assess(cuff, models, m.CUFF, cp, c_pairs)
    nested["perturb"] = perturb(cuff, models, m.CUFF)
    conditions = ["update-initial", "update-offsetF"]
    return {
        "plan": m.PLAN,
        "lock": LOCK_COMMIT,
        "digest": DIGEST,
        "cycle": "2003",
        "n": len(x),
        "paired": len(cuff),
        "pulse": pulse,
        "cuff": nested,
        "criteria": {k: pulse["pairs"][k]["interval"][1] < 0 for k in conditions},
        "shape": {y: shape(x if y == "2003" else m.load(folder, y)) for y in m.CYCLES},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    result = evaluate(args.folder)
    payload = m.encode(result)
    if args.write:
        m.RESULTS.write_text(payload, encoding="utf-8")
    elif payload != m.RESULTS.read_text(encoding="utf-8"):
        raise SystemExit("Timed recovery evaluation differs")
    print("Checked", result["n"], "pulse and", result["paired"], "cuff forecasts")
    for name in result["criteria"]:
        print(name, result["pulse"]["pairs"][name])


if __name__ == "__main__":
    main()
