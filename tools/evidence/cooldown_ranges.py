"""Exploratory recovery range study after the temporal point comparison.

See COOLDOWN_RANGES_PLAN.md. Condition only on pre-outcome readings,
never change a point prediction, and score paired coverage separately.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import cooldown_fit as fit
    from . import cooldown_model as m
    from . import cooldown_score as s
else:
    import cooldown_fit as fit
    import cooldown_model as m
    import cooldown_score as s

PLAN = "87ba1ead0118029b8c9a3b91f1a18c4f6abb5cd1"
PATH = m.HERE / "cooldown_ranges.json"
METHODS = ("update", "netUpdate", "context")
STRATA = ("rise", "small", "large")
RULES = ("fixed", "group", "scaled")


def partitions(n):
    return np.array_split(np.random.default_rng(631).permutation(n), 5)


def crossfit(x, y):
    splits = partitions(len(y))
    misses = np.full(len(y), np.nan)
    for test in splits:
        train = np.ones(len(y), dtype=bool)
        train[test] = False
        z, mu, sd = fit.scaler(x[train])
        model = fit.ridge(z, y[train])
        pred = model["intercept"] + ((x[test] - mu) / sd) @ model["slope"]
        misses[test] = np.abs(pred - y[test])
    if not np.isfinite(misses).all():
        raise ValueError("Incomplete fold coverage")
    return misses


def facts(data):
    r, e, f = (m.column(data, k) for k in "REF")
    return np.column_stack(
        [r, e, f, np.abs(e - f - 12), np.maximum(0, f - e), np.abs(e - r - 70)]
    )


def fit_scale(data):
    cols = facts(data)
    log_error = np.log1p(crossfit(cols[:, :3], m.column(data, "Y")))
    z, mu, sd = fit.scaler(cols)
    offset = log_error.mean()
    beta = np.linalg.solve(
        z.T @ z + 0.1 * len(cols) * np.eye(z.shape[1]), z.T @ (log_error - offset)
    )
    return {"mean": mu, "sd": sd, "offset": float(offset), "slope": beta.tolist()}


def scale(data, model):
    z = (facts(data) - model["mean"]) / model["sd"]
    return np.exp(np.clip(z @ model["slope"] + model["offset"], np.log(2), np.log(20)))


def groups(data):
    fall = m.column(data, "E") - m.column(data, "F")
    return {"rise": fall < 0, "small": (fall >= 0) & (fall < 15), "large": fall >= 15}


def group_radii(data, errors):
    fixed = m.radius(errors)
    result = {}
    for key, eligible in groups(data).items():
        count = int(eligible.sum())
        result[key] = (
            {"fallback": True, "radius": fixed}
            if count < 20
            else {"fallback": False, "n": count, "radius": m.radius(errors[eligible])}
        )
    return result


def abs_errors(data, spec):
    return np.abs(m.predict(spec, data) - m.column(data, spec["target"]))


def q95(errors):
    x = np.sort(np.asarray(errors))
    k = (19 * (len(x) + 1) + 19) // 20
    if x.ndim != 1 or k > len(x) or not np.all(np.isfinite(x) & (x >= 0)):
        raise ValueError("Insufficient calibration observations")
    return float(x[k - 1])


def calibrate(cal, models, model):
    local = scale(cal, model)
    params = {}
    for k in METHODS:
        residuals = abs_errors(cal, models[k])
        base = m.radius(residuals)
        if base != models[k]["radius"]:
            raise ValueError("Locked pulse radius changed")
        params[k] = {
            "fixed": base,
            "group": group_radii(cal, residuals),
            "scaled": m.radius(residuals / local),
        }
    paired = m.subset(cal)
    a, b = paired_errors(paired, models)
    if m.radius(b) != models["pressureBoth"]["radius"]:
        raise ValueError("Locked pressure radius changed")
    joint = {
        "marginal": [params["update"]["fixed"], m.radius(b)],
        "bonferroni": [q95(abs_errors(cal, models["update"])), q95(b)],
        "constant": m.radius(np.maximum(a / 7, b / 12)),
        "scaled": m.radius(np.maximum(a / scale(paired, model), b / 12)),
    }
    return {"scale": model, "methods": params, "joint": joint}


def paired_errors(data, models):
    return abs_errors(data, models["update"]), abs_errors(data, models["pressureBoth"])


def widths(data, params, name):
    q = params["methods"][name]
    local = scale(data, params["scale"])
    grouped = np.full_like(local, np.nan)
    for k, v in groups(data).items():
        grouped[v] = q["group"][k]["radius"]
    return {
        "fixed": np.full_like(local, q["fixed"]),
        "group": grouped,
        "scaled": local * q["scaled"],
    }


def score(err, r):
    if (
        err.ndim != 1
        or err.shape != r.shape
        or not len(err)
        or not (np.isfinite([err, r]) & (np.array([err, r]) >= 0)).all()
    ):
        raise ValueError("Invalid interval")
    return 2 * r + 20 * np.maximum(0, err - r)


def report(err, r):
    losses = score(err, r)
    count = int((err <= r).sum())
    return {
        "n": len(r),
        "covered": count,
        "coverage": s.r(count / len(r)),
        "width": s.r(2 * r.mean()),
        "score": s.r(losses.mean()),
    }


def univariate(data, params, models, name):
    radii = widths(data, params, name)
    err = abs_errors(data, models[name])
    e = m.column(data, "E")
    by = groups(data) | {
        "endLow": e < 140,
        "endMid": (e >= 140) & (e < 160),
        "endHigh": e >= 160,
    }
    fixed = score(err, radii["fixed"])
    output = {}
    for rule, half in radii.items():
        result = report(err, half)
        result["groups"] = {
            k: report(err[g], half[g]) for k, g in by.items() if g.sum() >= 20
        }
        if rule != "fixed":
            # Interval scores are nonnegative. Paired absolute errors versus
            # zero give exactly the planned difference of scores.
            result["change"] = s.compare(score(err, half), fixed, np.zeros_like(fixed))
        output[rule] = result
    return output


def rectangle(errors, pulse, pressure):
    a, b = errors
    u = np.broadcast_to(pulse, a.shape)
    v = np.broadcast_to(pressure, b.shape)
    if (
        a.shape != b.shape
        or a.ndim != 1
        or not len(a)
        or not np.isfinite([a, b, u, v]).all()
    ):
        raise ValueError("Unpaired forecast ranges")
    hit_a, hit_b = a <= u, b <= v
    count = int((hit_a & hit_b).sum())
    return {
        "n": len(a),
        "covered": count,
        "coverage": s.r(count / len(a)),
        "missPulseOnly": int((~hit_a & hit_b).sum()),
        "missPressureOnly": int((hit_a & ~hit_b).sum()),
        "missBoth": int((~hit_a & ~hit_b).sum()),
        "widths": [s.r(2 * u.mean()), s.r(2 * v.mean())],
        "area": s.r((4 * u * v).mean()),
    }


def joint(data, params, models):
    a = paired_errors(data, models)
    q = params["joint"]
    return {
        "marginal": rectangle(a, *q["marginal"]),
        "bonferroni": rectangle(a, *q["bonferroni"]),
        "constant": rectangle(a, 7 * q["constant"], 12 * q["constant"]),
        "scaled": rectangle(
            a, scale(data, params["scale"]) * q["scaled"], 12 * q["scaled"]
        ),
    }


def calculate(folder):
    models = s.locked()["models"]
    train, cal = [m.load(folder, y) for y in ("1999", "2001")]
    params = calibrate(cal, models, fit_scale(train))
    data = m.load(folder, "2003")
    subset = m.subset(data)
    if (len(data), len(subset)) != (1177, 1120):
        raise ValueError("Changed evaluation set")
    pulse = {k: univariate(data, params, models, k) for k in METHODS}
    primary = pulse["update"]["scaled"]
    return {
        "plan": PLAN,
        "digest": s.DIGEST,
        "params": params,
        "pulse": pulse,
        "joint": joint(subset, params, models),
        "criteria": {
            "score": primary["change"]["interval"][1] < 0,
            "coverage": primary["coverage"] >= 0.89,
        },
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--write", action="store_true")
    cmd = p.parse_args()
    result = calculate(cmd.folder)
    rebuilt = m.encode(result)
    if cmd.write:
        PATH.write_text(rebuilt, encoding="utf-8")
    elif PATH.read_text(encoding="utf-8") != rebuilt:
        raise SystemExit("Range study differs")
    print("Verified ranges", result["criteria"])
    for k, v in result["joint"].items():
        print(k, v["n"], v["covered"], v["area"])


if __name__ == "__main__":
    main()
