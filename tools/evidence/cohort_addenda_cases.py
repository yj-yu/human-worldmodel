"""Post-hoc checks of the locked ADDENDA-BHS2 results for research only.

No tuning is applied to the original forecasts. Separately ask what
leave-one-out mean correction can recover, which recorded predictors
changed absolute loss, and which published summaries can be replicated.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from math import comb
from pathlib import Path

import numpy as np

from . import cohort_addenda as trial
from . import cohort_addenda_fit as fit
from . import cohort_addenda_metrics as met
from . import cohort_addenda_score as score
from . import cohort_addenda_source as src
from . import cohort_safepak as sp
from . import cohort_safepak_visits as visits
from .cohort_addenda import r

FILE = Path(__file__).with_name("cohort_addenda_cases.json")
# Kimura-Medorima et al., Supplementary Table 1. Mean changes and SE,
# dapagliflozin first. Changes adjusted for baseline.
SUPPLEMENT = {
    "a1c": [[-0.778, 0.107], [-0.799, 0.104]],
    "fpg": [[-41.901, 4.049], [-30.603, 3.923]],
}
EXTRA = fit.FEATURES[2:]


def ancova(active, base, change):
    """Ordinary least squares with a common slope and centered baseline."""
    ok = np.isfinite(change) & np.isfinite(base)
    a = active[ok]
    b = base[ok]
    y = change[ok]
    if min(a.sum(), (~a).sum()) < trial.MIN_CELL:
        raise ValueError("Small arm")
    design = np.column_stack([a, ~a, b - b.mean()])
    beta, _, rank, _ = np.linalg.lstsq(design, y, rcond=None)
    if rank < 3:
        raise ValueError("Singular baseline adjustment")
    resid = y - design @ beta
    cov = np.linalg.inv(design.T @ design) * (resid @ resid / (len(y) - 3))
    return {
        "n": len(y),
        "means_se": [
            [r(v), r(s)]
            for v, s in zip(beta[:2], np.sqrt(np.diag(cov))[:2], strict=True)
        ],
        "contrast": r(beta[0] - beta[1]),
    }


def reconciliation(x, c, end):
    out = {}
    for k, j in (("a1c", 242), ("fpg", 241)):
        change = end[k] - x[k]
        raw = ancova(x["active"], x[k], change)
        separate = ancova(x["active"], x[k], c[j])
        if not np.array_equal(np.round(separate["means_se"], 3), SUPPLEMENT[k]):
            raise ValueError("Cannot reproduce Supplementary Table 1")
        out[k] = {
            "paired": raw,
            "difference_field": separate,
            "table": SUPPLEMENT[k],
            "difference_field_count": int(np.isfinite(c[j]).sum()),
            "paired_medians": {
                key: r(np.nanmedian(change[s])) for key, s in trial.arms(x).items()
            },
        }
    return out


def expected_mse(error, m):
    """Uniform pilot of size m and a disjoint random test participant.

    E[(e_test - mean(e_pilot))²] = (1 + 1/m) * sample_var(e)
    for sampling without replacement from fixed participant errors.
    """
    if type(m) is not int or not 1 <= m < len(error):
        raise ValueError("Invalid pilot size")
    return (1 + 1 / m) * error.var(ddof=1)


def loo(error):
    """Predict each error using the mean of every other error."""
    return error - (error.sum() - error) / (len(error) - 1)


def calibration(error):
    met._check(error)
    z = loo(error)
    raw_mse = (error**2).mean()
    ratio = error.var(ddof=1)
    n = len(error)
    return {
        "n": n,
        "raw_mae": r(np.abs(error).mean()),
        "raw_rmse": r(np.sqrt(raw_mse)),
        "loo_mae": r(np.abs(z).mean()),
        "loo_rmse": r(np.sqrt((z**2).mean())),
        "variance": r(ratio),
        "pilot_rmse": {
            str(m): r(np.sqrt(expected_mse(error, m))) for m in (4, 8, 16, 32) if m < n
        },
        "first_smaller_mse": next(
            (m for m in range(1, n) if expected_mse(error, m) < raw_mse), None
        ),
    }


def _gradients(tab, x, trained, k):
    """Refit all 16 subsets of the four extra inputs on training data only."""
    q = sp.baseline(tab)
    idx = fit.LABELS.index(k)
    i, _, field, _ = visits.PAIRS[idx]
    y = visits.numeric(tab, i, field + "_V3")
    lo, hi = visits.BOUNDS[idx]
    keep = sp.supported(q) & (y >= lo) & (y <= hi)
    y = y[keep] - q[k][keep]
    q = sp.subset(q, keep)
    z = fit._design(q) / fit.UNITS
    params = trained["fits"][k]
    t = np.clip(fit.complete(x), params["lower"], params["upper"]) / fit.UNITS
    for a in trial.arms(q).values():
        z[a] -= z[a].mean(axis=0)
        y[a] -= y[a].mean()
    for a in trial.arms(x).values():
        t[a] -= t[a].mean(axis=0)
    result = {}
    for item in range(1 << len(EXTRA)):
        use = [0, 1] + [i + 2 for i in range(len(EXTRA)) if item & (1 << i)]
        u = z[:, use]
        coef = np.linalg.solve(u.T @ u + trained["penalty"] * np.eye(len(use)), u.T @ y)
        result[item] = t[:, use] @ np.round(coef, 10)
    return result


def shapley(losses):
    """Marginal contributions to loss, averaged over all entry orders."""
    n = len(EXTRA)
    if set(losses) != set(range(1 << n)):
        raise ValueError("Incomplete subset grid")
    contributions = {}
    for j, k in enumerate(EXTRA):
        bit = 1 << j
        contributions[k] = sum(
            (losses[mask | bit] - losses[mask]) / (n * comb(n - 1, mask.bit_count()))
            for mask in losses
            if not mask & bit
        )
    if not np.allclose(
        sum(contributions.values()),
        losses[(1 << n) - 1] - losses[0],
        rtol=0,
        atol=1.0e-9,
    ):
        raise ValueError("Attribution identity failed")
    return contributions


def cases(x, out, end, training, trained):
    tab = sp.workbook(training)
    result = {}
    for key, pred in out.increments.items():
        actual = end[key] - x[key]
        z = _gradients(tab, x, trained, key)
        common = pred["common"]
        for mask, label in [(0, "labs"), (15, "profile")]:
            if not np.allclose(common + z[mask], pred[label], atol=1.0e-9, rtol=0):
                raise ValueError("Original prediction not recovered")
        results = {}
        for arm, a in trial.arms(x).items():
            m = a & np.isfinite(actual)
            losses = {j: np.abs((common + v - actual)[m]) for j, v in z.items()}
            pooled = {
                name: calibration((v - actual)[m])
                for name, v in pred.items()
                if np.isfinite(v[m]).all()
            }
            info = {
                "pilot": pooled,
                "added_loss": {
                    name: met.interval(v) for name, v in shapley(losses).items()
                },
            }
            if key == "a1c" and arm == fit.ARMS[0]:
                # This offset is determined only by the original forecasts.
                offset = (pred["integrated"] - pred["kinetics"])[a].mean()
                shifted = pred["kinetics"] + offset
                diff = np.abs((pred["integrated"] - actual)[m]) - np.abs(
                    (shifted - actual)[m]
                )
                info["integrated_attribution"] = {
                    "shift": r(offset),
                    "mae_shifted": r(np.abs((shifted - actual)[m]).mean()),
                    "integrated_minus_shifted": met.interval(diff),
                }
            results[arm] = info
        result[key] = results
    return result


def audit(trial_file, training):
    doc = score.evaluate(trial_file, training)
    if doc != json.loads(score.SCORE.read_bytes()):
        raise ValueError("Verify original scoring first")
    x, f, lock = trial.run(trial_file, training)
    c = src._columns(trial_file, score.OUTCOME)
    end, _ = score.read_pairs(x, c)
    return {
        "status": "exploratory after unmasking",
        "release": src.DOI,
        "license": doc["license"],
        "credit": doc["credit"],
        "scoring_sha256": hashlib.sha256(score.SCORE.read_bytes()).hexdigest(),
        "supplement": "12933_2026_3142_MOESM1_ESM.docx",
        "supplement_sha256": "2a0ad40899d6875656d5f157ec15625ce9835ea37f864267a44c3a5c0b7f5e36",
        "replication": reconciliation(x, c, end),
        "diagnostics": cases(x, f, end, training, lock["training"]),
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("trial", type=Path)
    cli.add_argument("training", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    doc = audit(args.trial, args.training)
    if args.write:
        with FILE.open("x") as stream:
            stream.write(
                json.dumps(doc, indent=2, allow_nan=False, ensure_ascii=False) + "\n"
            )
    elif json.loads(FILE.read_bytes()) != doc:
        raise ValueError("Case analysis changed")
    for k, d in doc["replication"].items():
        print(k, d["difference_field"])


if __name__ == "__main__":
    main()
