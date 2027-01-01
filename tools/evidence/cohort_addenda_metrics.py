"""Predeclared aggregate losses for the external ADDENDA-BHS2 challenge."""

from __future__ import annotations

import numpy as np

from . import cohort_addenda as study
from .cohort_addenda import MIN_CELL, r

DRAWS = 20_000
SEED = 19345
PAIRS = (
    ("kinetics", "common"),
    ("kinetics", "fixed_weight"),
    ("integrated", "kinetics"),
    ("baseline", "common"),
    ("labs", "baseline"),
    ("profile", "labs"),
    ("profile", "baseline"),
    ("profile", "common"),
    ("profile", "kinetics"),
)


def _check(v):
    if v.ndim != 1 or len(v) < MIN_CELL or not np.isfinite(v).all():
        raise ValueError("Require a sufficiently large, finite group")


def _bootstrap(v, seed):
    _check(v)
    rng = np.random.Generator(np.random.PCG64(seed))
    return v[rng.integers(len(v), size=(DRAWS, len(v)))].mean(axis=1)


def interval(v, seed=SEED):
    lo, hi = np.quantile(_bootstrap(v, seed), [0.025, 0.975])
    return {"difference": r(v.mean()), "low": r(lo), "high": r(hi)}


def _ranks(x):
    # Mid-ranks with ties. Round computed values well below assay precision.
    _, idx, count = np.unique(x.round(10), return_inverse=True, return_counts=True)
    return (np.cumsum(count) - (count - 1) / 2)[idx.reshape(-1)]


def rho(x, y):
    a, b = _ranks(x), _ranks(y)
    if not np.ptp(a) or not np.ptp(b):
        return None
    return r(np.corrcoef(a, b)[0, 1])


def _summary(base, end, p):
    _check(p)
    y = end - base
    e = p - y
    bias = e.mean()
    centered = p - p.mean()
    obs = y - y.mean()
    square = (centered**2).mean()
    obs_var = (obs**2).mean()
    covariance = (centered * obs).mean()
    return {
        "mean_change": r(p.mean()),
        "sd_change": r(p.std(ddof=1)),
        "mae": r(np.abs(e).mean()),
        "median_ae": r(np.median(np.abs(e))),
        "rmse": r(np.sqrt((e**2).mean())),
        "bias": r(bias),
        "mse_parts": {
            "location": r(bias**2),
            "observed": r(obs_var),
            "spread": r(square),
            "alignment": r(-2 * covariance),
        },
        "slope_change": r(covariance / square) if square > 1.0e-12 else None,
        "rho_change": rho(p, y),
        "rho_end": rho(base + p, end),
    }


def _cohort(base, end, preds):
    _check(base)
    _check(end)
    y = end - base
    result = {
        "n": len(y),
        "mean_start": r(base.mean()),
        "mean_end": r(end.mean()),
        "mean_change": r(y.mean()),
        "sd_change": r(y.std(ddof=1)),
    }
    result["models"] = {name: _summary(base, end, p) for name, p in preds.items()}
    result["mae_differences"] = {
        f"{a}-{b}": interval(np.abs(preds[a] - y) - np.abs(preds[b] - y))
        for a, b in PAIRS
        if a in preds and b in preds
    }
    return result


def _gap(group, y, preds):
    if min(group.sum(), (~group).sum()) < MIN_CELL:
        return None

    def delta(v):
        return r(v[group].mean() - v[~group].mean())

    sides = []
    for m in (group, ~group):
        sides.append(
            {
                "n": int(m.sum()),
                "mean_change": r(y[m].mean()),
                "mae": {key: r(np.abs(p[m] - y[m]).mean()) for key, p in preds.items()},
            }
        )
    return {
        "yes": sides[0],
        "no": sides[1],
        "change_gap": delta(y),
        "forecast_gap": {key: delta(p) for key, p in preds.items()},
    }


def _threshold(mixture, keep, end):
    p = mixture.cdf(7.0)
    # The constant event rate prediction is from baseline only.
    common = p.mean()
    p = p[keep]
    hit = (end < 7.0).astype(float)
    u = mixture.cdf(_fill(keep, end))[keep]
    own = (p - hit) ** 2
    same = (common - hit) ** 2
    return {
        "n": len(end),
        "observed": r(hit.mean()),
        "mean": r(p.mean()),
        "brier": r(own.mean()),
        "constant_brier": r(same.mean()),
        "delta_brier": interval(own - same),
        "central90_coverage": r(((u >= 0.05) & (u <= 0.95)).mean()),
        "below": r((u < 0.05).mean()),
        "above": r((u > 0.95).mean()),
    }


def _fill(keep, end):
    values = np.full(keep.shape, 7.0)
    values[keep] = end
    return values


def score(x, forecast, endpoints):
    result = {}
    for key, models in forecast.increments.items():
        base = x[key]
        end = endpoints[key]
        if end.shape != base.shape or np.isinf(end).any():
            raise ValueError("Expected matched endpoint vectors")
        measured = np.isfinite(end) & np.isfinite(base)
        d = {}
        changes = []
        for arm, m in study.arms(x).items():
            keep = measured & m
            pred = {
                name: v[keep] for name, v in models.items() if not np.isnan(v[m]).all()
            }
            y = end[keep] - base[keep]
            changes.append(y)
            data = _cohort(base[keep], end[keep], pred)
            data["missing_final"] = int((m & ~np.isfinite(end)).sum())
            data["missing_start"] = int((m & ~np.isfinite(base)).sum())
            data["strata"] = {
                label: _gap(s[keep], y, pred) for label, s in study.strata(x).items()
            }
            data["restrictions"] = {}
            for label, s in study.restrictions(x, forecast).items():
                use = s[keep]
                if use.sum() < MIN_CELL:
                    data["restrictions"][label] = None
                    continue
                data["restrictions"][label] = {
                    "n": int(use.sum()),
                    "mean_change": r(y[use].mean()),
                    "mae": {
                        name: r(np.abs((v - y)[use]).mean()) for name, v in pred.items()
                    },
                }
            if "kinetics" in pred:
                data["threshold"] = {
                    k: _threshold(mixture, measured[m], end[keep])
                    for k, mixture in [
                        ("integrated", forecast.mixture),
                        ("log_sd", forecast.alternative),
                    ]
                }
            d[arm] = data
        a, b = changes
        contrast = _bootstrap(a, SEED) - _bootstrap(b, SEED + 1)
        lo, hi = np.quantile(contrast, [0.025, 0.975])
        d["arm_difference"] = {
            "observed": r(a.mean() - b.mean()),
            "low": r(lo),
            "high": r(hi),
            "expected": {
                name: r(
                    p[measured & x["active"]].mean() - p[measured & ~x["active"]].mean()
                )
                for name, p in models.items()
                if np.isfinite(p).all()
            },
        }
        result[key] = d
    return result
