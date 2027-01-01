"""Score forecasts against early and late values within public CC0 visits.

Release aggregate results only. See EXPOSURE_COHORT_LEVELS_PLAN.md.
"""

from __future__ import annotations

import argparse
import json
import math
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import generator, response
from human_worldmodel.trials import levels as model

from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
PLAN = OUT.with_name("EXPOSURE_COHORT_LEVELS_PLAN.md")
DIGESTS = {
    "plan": "ff23743241dbd0803457f65bc25f86ab07dcfc1b5037aab93beef278824acd61",
    "response": "96a97602dba9c491fcdad863d524fedae3eba6f9ff494fdda2968a961b3dfdaa",
    "generator": "d819cf5096b61b5a11ec41602e9bb848cf3d35e12be5e6370bc899534aa8cdc0",
    "levels": "1c76019e180884e0fe0d1f0be163dfe7c40a5c20679bc127fb9bb3216c9c1f0d",
}
WORKBOOKS = {
    "evening": (
        "Plasma_Concentration_at_Evening_dose-2.xlsx",
        "a33353ccc38815fbd75deefc07018cf0c55306498859b0cd2ddec53a403ce322",
    ),
    "morning": (
        "Plasma_concentration_10_mg_at_Morning_dose.xlsx",
        "351752f1a5b2fc712cf1bde6f5acf26d96f8908f6a2465e01201fe2c095e778f",
    ),
}
TIMES = (0, 0.333, 0.667, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 6, 8, 10, 12, 24, 48)
COLUMNS = [*range(1, 12), *range(13, 19)]
TABLE_THREE = {
    "evening": (118, 32, 2.5, 960, 157),
    "morning": (125.6, 30.7, 1.625, 888, 187),
}
TARGETS = model.TIMES[2:]
CONTROLS = ("prior", "scale6", "scale26", "latest")
RANGES = ("prior", "latest", "both")
VISITS = 16


def frozen():
    files = {
        "plan": PLAN,
        "levels": Path(model.__file__),
        "response": Path(response.__file__),
        "generator": Path(generator.__file__),
    }
    if {k: sha256(p.read_bytes()).hexdigest() for k, p in files.items()} != DIGESTS:
        raise ValueError("Review the frozen predictors and plan")
    return {**DIGESTS, **{k: v[1] for k, v in WORKBOOKS.items()}}


def describe(y):
    """Recompute the five published Table 3 checks for one period."""
    cmax = y.max(axis=1)
    t = np.asarray(TIMES)
    auc = (y[:, :-1] + y[:, 1:]) @ (np.diff(t) / 2)
    return np.array(
        [
            cmax.mean(),
            cmax.std(ddof=1),
            np.median(t[y.argmax(axis=1)]),
            auc.mean(),
            auc.std(ddof=1),
        ]
    )


def data(root, period):
    import openpyxl

    filename, digest = WORKBOOKS[period]
    path = (Path(root) / filename).resolve()
    if path.is_relative_to(OUT.resolve().parents[2]):
        raise ValueError("Keep study files outside the checkout")
    if sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError("Unexpected CC0 archive revision")
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    try:
        if len(wb.worksheets) != 1:
            raise ValueError("Expected one sheet")
        rows = list(wb.worksheets[0].values)
    finally:
        wb.close()
    label = {"evening": "Night (period I)", "morning": "Day (period II)"}[period]
    if (
        label not in rows[0][0]
        or "(ng/ml)" not in rows[0][0]
        or rows[1][:2] != ("Volunteer's Code", "Blood Sampling Intervals (hour)")
    ):
        raise ValueError("Check period, reported subject rows and units")
    if (
        tuple(rows[2][c] for c in COLUMNS) != TIMES
        or any(r[12] is not None for r in rows[2:21])
        or rows[19][0] != "Mean"
        or rows[20][0] != "SD"
    ):
        raise ValueError("Unexpected 48 h schedule")
    # Check uniqueness locally. No identifiers leave this function.
    if len({r[0] for r in rows[3:19] if r[0] is not None}) != VISITS:
        raise ValueError("Unexpected visit count")
    numeric = np.array([[r[c] for c in COLUMNS] for r in rows[3:21]], float)
    y = numeric[:VISITS]
    pooled = np.stack([y.mean(axis=0), y.std(axis=0, ddof=1)])
    gap = np.abs(pooled - numeric[VISITS:])
    if (
        not np.isfinite(numeric).all()
        or not np.all(y[:, 0] == 0)
        or np.any(y[:, 1:] <= 0)
        or gap.max() > 0.001
    ):
        raise ValueError("Incomplete or inconsistent reported plasma series")
    comparison = describe(y)
    expected = np.asarray(TABLE_THREE[period], float)
    if comparison[2] != expected[2] or abs(comparison - expected).max() > 1:
        raise ValueError("Check peak and area summaries against Table 3")
    checks = {"mean_sd_max_gap": float(gap.max()), "article": comparison}
    # Distinct copies for predictors and evaluation. No 48 h observations.
    return (
        y[:, [TIMES.index(t) for t in model.TIMES[:2]]].copy(),
        y[:, [TIMES.index(t) for t in TARGETS]].copy(),
        checks,
    )


def bank(*, seed=1245, sex=None, egfr=100, n=model.N):
    if n % 4 or (sex is not None and type(sex) is not bool):
        raise ValueError("Expected four balanced age/sex combinations")
    idx = np.arange(n)
    # Glucose and duration do not enter PK. No PD endpoints are evaluated.
    q = {
        k: np.repeat(v, n)
        for k, v in response.profile(bmi=24.9, egfr=egfr).items()
        if k != "effects"
    }
    q["age"] = 30 + idx % 2
    q["female"] = (idx // 2) % 2 == 1 if sex is None else np.full(n, sex, dtype=bool)
    q["effects"] = model.innovations(n, seed)
    return model.paths(response.parameters(q))


def healthy_shape(times=model.TIMES, points=192):
    """Sensitivity, typical healthy shape only. Jiang et al. Table 2.

    Convolve a unit gamma arrival density with two-compartment disposition
    after first-order oral input. All times are hours since the event.
    """
    t = np.asarray(times, dtype=float)[:, None]
    ka, cl, vc, vp, q = 0.26, 8.21, 0.6, 44.6, 4.92
    k10, k12, k21 = cl / vc, q / vc, q / vp
    tot = k10 + k12 + k21
    alpha = (tot + math.sqrt(tot**2 - 4 * k10 * k21)) / 2
    beta = k10 * k21 / alpha
    rate = 9.19
    shape = rate * 0.63
    x, w = np.polynomial.legendre.leggauss(points)
    u = t * (x + 1) / 2
    density = np.exp(
        shape * math.log(rate) - math.lgamma(shape) + (shape - 1) * np.log(u) - rate * u
    )

    def impulse(k):
        return ka * (np.exp(-ka * (t - u)) - np.exp(-k * (t - u))) / (k - ka)

    plasma = (
        10000
        / vc
        * ((alpha - k21) * impulse(alpha) + (k21 - beta) * impulse(beta))
        / (alpha - beta)
    )
    return (t[:, 0] / 2) * ((density * plasma) @ w)


def predict(early, grid, *, variance=model.VARIANCE, intervals=False):
    """No access to later observations. Keep each update local to a single visit."""
    if early.shape != (VISITS, 2) or not np.isfinite(early).all() or np.any(early <= 0):
        raise ValueError("Expected positive plasma measurements at 2 h and 6 h only")
    base = np.exp(np.log(grid).mean(axis=0))
    fixed = healthy_shape()
    scaled = np.log(early / base[:2])
    point = {
        "prior": np.tile(base[2:], (VISITS, 1)),
        "scale6": base[2:] * np.exp(scaled[:, [1]]),
        "scale26": base[2:] * np.exp(scaled.mean(axis=1, keepdims=True)),
        "hold": np.repeat(early[:, 1, None], len(TARGETS), axis=1),
        "healthy": np.tile(fixed[2:], (VISITS, 1)),
        "healthy6": fixed[2:] * early[:, [1]] / fixed[1],
    }
    limits = {}
    sizes = {}
    for key in ("early", "latest", "both"):
        values = early[:, model.SOURCES[key]]
        forecasts = [
            model.condition(grid, row, source=key, variance=variance) for row in values
        ]
        point[key] = np.stack([f.point for f in forecasts])
        sizes[key] = np.array([f.effective for f in forecasts])
        if intervals and key in RANGES:
            limits[key] = np.stack([f.reading_interval() for f in forecasts])
    if intervals:
        limits["prior"] = np.tile(
            model.condition(grid, variance=variance).reading_interval(), (VISITS, 1, 1)
        )
    # Retrospective same-period aggregate comparator using early information only.
    point["common"] = np.tile(np.exp(np.log(point["both"]).mean(axis=0)), (VISITS, 1))
    return point, limits, sizes


def score(a, y):
    error = a - y
    z = np.log(a / y).reshape(-1, y.shape[-1])
    return {
        "rms_log": float(np.sqrt(np.mean(z * z))),
        "factor": float(np.exp(np.mean(abs(z)))),
        "mae": float(np.mean(abs(error))),
        "bias": float(np.mean(error)),
        "ratio": float(np.exp(np.mean(z))),
        "log_bias_sq": float(np.mean(z.mean(axis=0) ** 2)),
        "log_variance": float(np.mean(z.var(axis=0))),
    }


def coverage(interval, y):
    low, high = np.moveaxis(interval, 1, 0)
    miss = np.maximum(0, np.maximum(np.log(low / y), np.log(y / high)))
    width = np.log(high / low)
    return {
        "covered": int(np.count_nonzero((y >= low) & (y <= high))),
        "n": int(y.size),
        "coverage": float(np.mean(miss == 0)),
        "width_factor": float(np.exp(width.mean())),
        "interval_score": float(np.mean(width + 10 * miss)),
        "below": int(np.count_nonzero(y < low)),
        "above": int(np.count_nonzero(y > high)),
    }


def period_summary(early, y, pred, limits, sizes):
    # Inputs have no identifiers. Every score averages over at least eight visits.
    def metrics(cols, include_variants=False):
        return {
            "point": {
                key: score(a[:, cols], y[:, cols])
                for key, a in pred.items()
                if include_variants or key in (*CONTROLS, "both", "common")
            },
            "readings": {
                key: coverage(a[:, :, cols], y[:, cols]) for key, a in limits.items()
            },
        }

    loss = {k: np.mean(np.log(a / y) ** 2, axis=1) for k, a in pred.items()}
    order = np.argsort(early[:, 0] / early[:, 1], kind="stable").reshape(2, -1)
    return {
        "all": metrics(slice(None), True),
        "by_hour": {str(t): metrics([j]) for j, t in enumerate(TARGETS)},
        "effective": {
            k: {
                "median": np.median(v),
                "minimum": v.min(),
                "under_200": int((v < 200).sum()),
            }
            for k, v in sizes.items()
        },
        "split": {
            name: {k: score(pred[k][idx], y[idx]) for k in (*CONTROLS, "both")}
            for name, idx in zip(("low", "high"), order, strict=True)
        },
        "wins": {
            k: int(np.count_nonzero(loss["both"] < loss[k] - 1e-12)) for k in CONTROLS
        },
        "unpaired": score(pred["both"][:, None, :], y[None, :, :]),
    }


def pool_scores(group):
    """Combine equal-sized periods. Decompose log errors within each period."""
    out = {}
    for k in group[0]:
        v = np.array([r[k] for r in group])
        if k == "rms_log":
            out[k] = np.sqrt(np.mean(v**2))
        elif k in ("factor", "ratio", "width_factor"):
            out[k] = np.exp(np.log(v).mean())
        elif k in ("above", "below", "n", "covered"):
            out[k] = int(v.sum())
        else:
            out[k] = v.mean()
    return out


def pool(blocks):
    return {k: pool_scores([b[k] for b in blocks]) for k in blocks[0]}


def gate(pooled, periods):
    return bool(
        all(pooled["both"]["rms_log"] < pooled[k]["rms_log"] for k in CONTROLS)
        and all(row["both"]["rms_log"] < row["prior"]["rms_log"] for row in periods)
    )


def run(data, *, variance=model.VARIANCE, intervals=False, **cfg):
    grid = bank(**cfg)
    periods = {}
    for k, (x, y, _) in data.items():
        estimates, limits, sizes = predict(
            x, grid, variance=variance, intervals=intervals
        )
        periods[k] = period_summary(x, y, estimates, limits, sizes)
    rows = [p["all"]["point"] for p in periods.values()]
    summary = pool(rows)
    result = {"passes": gate(summary, rows), "point": summary}
    if intervals:
        result.update(
            {
                "periods": periods,
                "by_hour": {
                    str(t): {
                        mode: pool(
                            [v["by_hour"][str(t)][mode] for v in periods.values()]
                        )
                        for mode in ("point", "readings")
                    }
                    for t in TARGETS
                },
                "wins": {
                    k: sum(p["wins"][k] for p in periods.values()) for k in CONTROLS
                },
                "unpaired": pool_scores([v["unpaired"] for v in periods.values()]),
                "readings": pool([v["all"]["readings"] for v in periods.values()]),
            }
        )
    else:
        result["per_period"] = {
            period: {k: v["rms_log"] for k, v in p["all"]["point"].items()}
            for period, p in periods.items()
        }
    return result


def evaluate(root):
    lock = frozen()
    tests = {name: data(root, name) for name in WORKBOOKS}
    primary = run(tests, intervals=True)
    other = {
        "low": {"egfr": 75},
        "high": {"egfr": 120},
        "female": {"sex": True},
        "male": {"sex": False},
        "wide": {"variance": model.ALTERNATIVE},
        "seed": {"seed": 4937},
    }
    return simplify(
        {
            "frozen": lock,
            "visits": VISITS,
            "checks": {k: s for k, (_, _, s) in tests.items()},
            "primary": primary,
            "sensitivity": {k: run(tests, **kw) for k, kw in other.items()},
        },
        7,
    )


def read():
    d = json.loads(OUT.read_bytes())
    if d["frozen"] != frozen():
        raise ValueError("Outdated visit forecast")
    return d


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("outside_dir", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    report = evaluate(args.outside_dir)
    if args.write:
        OUT.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    if read() != report:
        raise ValueError("Recomputed public study aggregates have changed")
    print("Primary gate", report["primary"]["passes"])
    for method, d in report["primary"]["point"].items():
        print(method, d["rms_log"], d["mae"], d["factor"])
