"""Rebuild small SAFE-PAK trial replay models. No individual records leave memory.

Use only after checking the full report. Performance in the UI comes from
leave-one-out predictions, never from running these refits on their own rows.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from human_worldmodel.trials import followup

from . import cohort_safepak as sp
from . import cohort_safepak_learn as learn
from . import cohort_safepak_score as scoring
from . import cohort_safepak_visits as visits


def support(z):
    """Ridge leverage for a new point, centered to separate the intercept.

    This flags unusual covariate combinations. It is not a probability,
    calibrated prediction interval or measure of treatment benefit.
    """
    center = z.mean(axis=0)
    u = z - center
    mat = np.linalg.inv(u.T @ u + np.eye(u.shape[1]) * learn.PENALTY)
    distance = np.sum((u @ mat) * u, axis=1)
    return {
        "center": center.round(10).tolist(),
        "matrix": mat[np.triu_indices(len(center))].round(10).tolist(),
        "p95": round(float(np.quantile(distance, 0.95)), 10),
    }


def fit(x, y, earlier, tau):
    a = x["active"]
    n = len(a)
    if min(a.sum(), (~a).sum()) < scoring.MIN_CELL:
        raise ValueError("Suppressed training sample")
    z = learn.predictors(x)
    full = np.column_stack((z, a))
    simple = np.column_stack((x["a1c"], a))
    with_visit = np.column_stack((full, earlier))

    def coefs(design, offset=0.0):
        return learn.ridge(design, y, offset)[0].round(10).tolist()

    return {
        "n": n,
        "active": int(a.sum()),
        "simple": coefs(simple),
        "full": coefs(full),
        "offset": coefs(full, a * tau),
        "visit": coefs(with_visit),
        "baseline_support": support(full),
        "followup_support": support(with_visit),
    }


def train(tab):
    if scoring.score(tab) != json.loads(scoring.FILE.read_bytes()):
        raise ValueError("SAFE-PAK evaluation mismatch")
    x = sp.baseline(tab)
    keep = sp.supported(x)
    q = sp.subset(x, keep)
    assumed = sp.increments(q)[24]["mix"][:, 0]
    y = visits.visits(tab)[0]
    end, early = (y[k][keep, 0] for k in (24, 12))
    observed = np.isfinite(end)
    if not np.all(np.isfinite(early[observed])):
        raise ValueError("Separate training cohorts required for incomplete pairs")
    repeated = visits.repeats(tab)[keep].all(axis=1)

    def fitted(m):
        return fit(sp.subset(q, m), end[m], early[m], assumed[m])

    return {
        "version": 1,
        "source": sp.DOI,
        "sha256": sp.SHA,
        "license": "CC BY 4.0",
        "credit": "Aziz Ul Hasan Aamir, SAFE-PAK v1, Mendeley Data 2022. Subset, model fits and aggregates.",
        "penalty": learn.PENALTY,
        "features": list(learn.FEATURES),
        "units": list(learn.UNITS),
        "common": round(float(assumed.mean()), 10),
        "all": fitted(observed),
        "sensitivity": fitted(observed & ~repeated),
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    model = train(sp.workbook(args.source))
    if args.write:
        followup.FILE.write_text(
            json.dumps(model, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
        )
    elif json.loads(followup.FILE.read_bytes()) != model:
        raise SystemExit("Rebuild SAFE-PAK coefficients")
    for k in ("all", "sensitivity"):
        print(k, model[k]["n"], model[k]["active"], model[k]["visit"][-1])


if __name__ == "__main__":
    main()
