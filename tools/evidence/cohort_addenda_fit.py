"""Learn week-12 prognostic gradients on a separate, open derivation study.

The exported parameters carry no background treatment mean or treatment
coefficient. Drug-specific mean changes have a different source. See
EXPOSURE_COHORT_ADDENDA_PLAN.md for the limited transfer assumptions.
"""

from __future__ import annotations

import numpy as np

from . import cohort_safepak as sp
from . import cohort_safepak_learn as learn
from . import cohort_safepak_visits as visits

FEATURES = ("a1c", "fpg", "age", "bmi", "duration", "female")
UNITS = (1.0, 40.0, 10.0, 5.0, 5.0, 1.0)
LABELS = ("a1c", "fpg")
ARMS = ("dapagliflozin", "glibenclamide")


def _design(x):
    return np.column_stack([x[k] for k in FEATURES]).astype(float)


def columns(endpoint):
    if endpoint not in LABELS:
        raise ValueError("Unknown endpoint")
    return {
        "baseline": [LABELS.index(endpoint)],
        "labs": [0, 1],
        "profile": list(range(len(FEATURES))),
    }


def _learn(q, endpoint, outcome):
    # Removing each training group's mean is equivalent to conditioning
    # on separate unpenalized intercepts. Coefficients describe within-arm
    # associations. The same gradient is transported to both target arms.
    a = q["active"]
    count = int(a.sum())
    if min(count, len(q["age"]) - count) < 30:
        raise ValueError("Insufficient derivation data")
    x = _design(q)
    lo, hi = x.min(axis=0), x.max(axis=0)
    z = x / UNITS
    y = outcome - q[endpoint]
    if not np.isfinite(z).all() or not np.isfinite(y).all():
        raise ValueError("Invalid training measurements")
    for m in (a, ~a):
        y[m] -= y[m].mean()
        z[m] -= z[m].mean(axis=0)
    estimates = {}
    for key, ids in columns(endpoint).items():
        sub = z[:, ids]
        penalty = learn.PENALTY * np.eye(len(ids))
        beta = np.linalg.solve(sub.T @ sub + penalty, sub.T @ y)
        estimates[key] = np.round(beta, 10).tolist()
    return {
        "n": len(y),
        "active": count,
        "lower": lo.tolist(),
        "upper": hi.tolist(),
        "slope": estimates,
    }


def train(source):
    tab = sp.workbook(source)
    x = sp.baseline(tab)
    sp.verify_lock(x)
    select = sp.supported(x)
    fits = {}
    for idx, k in enumerate(LABELS):
        # Only read visit 3 (week 12) in the derivation data.
        i, _, field, _ = visits.PAIRS[idx]
        y = visits.numeric(tab, i, field + "_V3")
        lo, hi = visits.BOUNDS[idx]
        m = select & (y >= lo) & (y <= hi)
        fits[k] = _learn(sp.subset(x, m), k, y[m])
    return {
        "doi": sp.DOI,
        "sha256": sp.SHA,
        "license": "CC BY 4.0",
        "credit": "Aziz Ul Hasan Aamir, SAFE-PAK, Mendeley Data v1, 2022. Eligibility subset and new within-arm models.",
        "penalty": learn.PENALTY,
        "features": list(FEATURES),
        "units": list(UNITS),
        "fits": fits,
    }


def complete(x):
    """Within each arm, substitute its pre-treatment mean for absent predictors."""
    a = x["active"]
    values = _design(x)
    if np.isinf(values).any():
        raise ValueError("Non-finite predictor")
    for j, k in enumerate(FEATURES):
        if not np.isnan(values[:, j]).any():
            continue
        if k not in ("fpg", "duration"):
            raise ValueError("Required baseline field missing")
        for group in (a, ~a):
            available = group & np.isfinite(values[:, j])
            if not available.any():
                raise ValueError("No observed reference for this group")
            values[group & ~available, j] = values[available, j].mean()
    return values


def shapes(x, trained, endpoint):
    # Center across all release baselines before learning which endpoints
    # are actually measured. Saturate at derivation support in each column.
    data = trained["fits"][endpoint]
    values = complete(x)
    bounded = np.clip(values, data["lower"], data["upper"])
    scaled = bounded / UNITS
    d = {}
    for key, idx in columns(endpoint).items():
        pred = scaled[:, idx] @ np.array(data["slope"][key])
        for group in (x["active"], ~x["active"]):
            pred[group] -= pred[group].mean()
        d[key] = pred
    return d, np.any(bounded != values, axis=1)
