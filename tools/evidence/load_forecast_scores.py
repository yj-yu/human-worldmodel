"""Predictive errors, empirical interval scores and paired survey contrasts."""

from __future__ import annotations

import numpy as np

from . import load_forecast_fit as model

COMPARISONS = (
    ("body_net", "fasting_net"),
    ("body_net", "body_linear"),
    ("a1c_net", "body_net"),
    ("a1c_net", "a1c_linear"),
    ("a1c_linear", "body_linear"),
    ("fasting_net", "fasting_linear"),
    ("body_linear", "fasting_linear"),
)
MINIMUM = 30


def contrast(sample, loss, weight=None):
    from scipy.stats import t

    w = model.weights(sample.weight if weight is None else weight)
    diff = w @ loss
    # Linearization for a ratio restricted to a subpopulation. Use the
    # demographic frame, including PSUs without any retained observation.
    z = w * (loss - diff)
    groups = {}
    for s, u in sample.frame:
        if u in groups.setdefault(s, {}):
            raise ValueError("Repeated unit")
        groups[s][u] = 0.0
    for (s, u), v in zip(sample.cluster, z, strict=True):
        groups[s][u] += v
    df = 0
    var = 0.0
    for by_psu in groups.values():
        q = np.asarray(list(by_psu.values()))
        if len(q) < 2:
            raise ValueError("Singleton stratum")
        df += len(q) - 1
        var += len(q) * np.var(q, ddof=1)
    se = np.sqrt(var)
    margin = t.ppf(0.975, df) * se
    return {
        "delta": diff,
        "se": se,
        "df": df,
        "ci": [diff - margin, diff + margin],
        "better": w @ (loss < 0),
        "ties": w @ (loss == 0),
    }


def interval_stats(y, q, w):
    lo, _mid, hi = q.T
    width = hi - lo
    outside = np.maximum(lo - y, 0) + np.maximum(y - hi, 0)
    residual = y[:, None] - q
    tilted = np.maximum(model.LEVELS * residual, (model.LEVELS - 1) * residual)
    return {
        "coverage": w @ (outside == 0),
        "below": w @ (y < lo),
        "above": w @ (y > hi),
        "width": w @ width,
        "score": w @ (width + 10 * outside),
        "pinball": w @ tilted.mean(axis=1),
    }


def summarize(y, q, w, raw=None, crossed=None):
    w = model.weights(w)
    err = q[:, 1] - y
    result = {
        "mae": w @ np.abs(err),
        "rmse": np.sqrt(w @ np.square(err)),
        "bias": w @ err,
    }
    if raw is not None:
        result.update(interval_stats(y, q, w))
        result["before"] = interval_stats(y, raw, w)
        result["crossingRate"] = w @ crossed
        result["crossings"] = int(np.sum(crossed))
    return result


def compare(fit, x, y, w, sample=None, detail=True):
    if not len(x) >= MINIMUM:
        raise ValueError("Too few records")
    out = {}
    errors = {}
    for name, values in [
        ("median", np.full(len(y), fit["median"])),
        ("carry", x[:, 0]),
    ]:
        out[name] = summarize(y, np.repeat(values[:, None], 3, axis=1), w)
        errors[name] = np.abs(values - y)
    for name, v in fit["models"].items():
        if v["n"] > x.shape[1]:
            continue
        raw, crossed = model.predict(v, x)
        q = model.interval(raw, v["factor"])
        out[name] = summarize(y, q, w, raw, crossed)
        errors[name] = np.abs(q[:, 1] - y)
    u = model.weights(w)
    result = {"n": len(y), "mean": u @ y, "models": out}
    differences = {}
    for a, b in COMPARISONS:
        if a not in errors or b not in errors:
            continue
        delta = errors[a] - errors[b]
        key = a + "-" + b
        if sample is None:
            differences[key] = {"delta": u @ delta, "better": u @ (delta < 0)}
        else:
            differences[key] = contrast(sample, delta, w)
    result["pairs"] = differences
    if detail:
        return result
    core = {
        k: {j: v[j] for j in ("mae", "coverage", "width", "score")}
        for k, v in out.items()
        if "coverage" in v
    }
    return {
        "n": len(y),
        "models": core,
        "pairs": {k: v["delta"] for k, v in differences.items()},
    }


def slices(fit, sample):
    g, age, bmi = sample.x[:, :3].T
    sex = sample.sex
    masks = {
        "age20": age < 40,
        "age40": (age >= 40) & (age < 60),
        "age60": age >= 60,
        "male": sex == 1,
        "female": sex == 2,
        "bmiLow": bmi < 25,
        "bmiMid": (bmi >= 25) & (bmi < 30),
        "bmiHigh": bmi >= 30,
        "glucoseLow": g < 100,
        "glucoseMid": (g >= 100) & (g < 126),
        "glucoseHigh": g >= 126,
        "outcomeHigh": sample.y >= 180,
    }
    result = {}
    for key, mask in masks.items():
        if mask.sum() < MINIMUM:
            continue
        x, y, w = sample.x[mask], sample.y[mask], model.weights(sample.weight[mask])
        result[key] = item = {"n": len(y), "models": {}}
        for name, v in fit["models"].items():
            raw, _ = model.predict(v, x)
            q = model.interval(raw, v["factor"])
            info = interval_stats(y, q, w)
            item["models"][name] = dict(
                mae=w @ np.abs(q[:, 1] - y),
                bias=w @ (q[:, 1] - y),
                **{k: info[k] for k in ("coverage", "above", "below", "width")},
            )
    return result


def evaluate(fit, raw, cal):
    test = raw.bridge()
    main = compare(fit, test.x, test.y, test.weight, test)
    pair = main["pairs"]["body_net-fasting_net"]
    within = np.abs(test.minute - 120) <= 5
    return {
        "main": main,
        "material": bool(pair["delta"] <= -2 and pair["ci"][1] < 0),
        "groups": slices(fit, test),
        "sensitivity": {
            "noBridge": compare(fit, raw.x, raw.y, raw.weight, detail=False),
            "unweighted": compare(
                fit, test.x, test.y, np.ones(len(test.y)), detail=False
            ),
            "near120": compare(
                fit, test.x[within], test.y[within], test.weight[within], detail=False
            ),
        },
        "calibration": compare(fit, cal.x, cal.y, cal.weight, detail=False),
    }
