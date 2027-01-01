"""Learn residual scales and a distributional ensemble on SAFE-PAK only.

The published, unmodified source stays outside the repository. Outputs
contain aggregate scores, residual scales and one mixture weight. No row
identifiers, held-out predictions or residual samples are saved.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import followup
from human_worldmodel.trials import probability as dist

from . import cohort_safepak as sp
from . import cohort_safepak_learn as learn
from . import cohort_safepak_score as score
from . import cohort_safepak_visits as visits
from .exposure_train import simplify

FILE = Path(__file__).with_suffix(".json")
MODELS = ("simulated", "adjusted", "wide", "rescaled", "ensemble")
NOMINAL = 0.60
TARGETS = (7.0, 6.5)
MIN = 20


def sample(tab):
    """Use the same complete pairs and offsets as the archived ridge fit."""
    base = sp.baseline(tab)
    mask = sp.supported(base)
    q = sp.subset(base, mask)
    y = visits.visits(tab)[0]
    endpoint = y[24][mask, 0]
    usable = np.isfinite(endpoint)
    # Some week 12 observations lack an endpoint. They cannot be scored.
    if not np.isfinite(y[12][mask, 0][usable]).all():
        raise ValueError("Incomplete pairs")
    repeated = visits.repeats(tab)[mask].all(axis=1)
    a = q["active"]
    change = sp.increments(q)[24]["mix"][:, 0]
    return {
        k: v[usable]
        for k, v in {
            "features": np.column_stack([learn.predictors(q), a]),
            "outcome": endpoint,
            "baseline": q["a1c"],
            "offset": a * change,
            "active": a,
            "repeated": repeated,
            "female": q["female"],
            "age": q["age"],
        }.items()
    }


def train(rows):
    """The scale minimizes Gaussian log loss on active-arm LOO errors.

    The spread here is the square root of the uncentered second moment.
    A systematic mean error contributes to this scale. It must not be
    interpreted as a physiological between-person standard deviation.
    """
    a = rows["active"]
    if a.dtype.kind != "b" or a.ndim != 1 or a.sum() < MIN or (~a).sum() < MIN:
        raise ValueError("Need supported groups in both arms")
    beta, pred = learn.ridge(rows["features"], rows["outcome"], rows["offset"])
    observed = rows["outcome"][a]
    first = (rows["baseline"] + rows["offset"])[a]
    second = pred[a]

    def scale(x):
        value = np.sqrt(np.mean((x - observed) ** 2))
        if not 0.01 <= value <= 10:
            raise ValueError("Unstable scale")
        return float(value)

    s, t = scale(first), scale(second)
    share = dist.min_crps_share(first, NOMINAL, second, t, observed)
    return beta, {"simulated_sd": s, "adjusted_sd": t, "share": share}


def split(rows, index):
    """Deletion before every estimated step, including scale and stacking."""
    keep = np.arange(len(rows["active"])) != index
    if (~keep).sum() != 1 or not rows["active"][~keep].all():
        raise ValueError("Expected one held-out member of the active arm")
    beta, fit = train(sp.subset(rows, keep))
    d = rows["offset"][index]
    return {
        "simulated": rows["baseline"][index] + d,
        "adjusted": learn.design(rows["features"][~keep])[0] @ beta + d,
        **fit,
    }


def predictions(first, second, fit):
    a = dist.gaussian(first, NOMINAL)
    b = dist.gaussian(second, NOMINAL)
    c = dist.gaussian(second, fit["adjusted_sd"])
    d = dist.gaussian(first, fit["simulated_sd"])
    e = dist.Forecast(first, NOMINAL, second, fit["adjusted_sd"], fit["share"])
    return dict(zip(MODELS, (a, b, c, d, e), strict=True))


def held(rows):
    records = [split(rows, i) for i in np.flatnonzero(rows["active"])]
    v = {k: np.array([row[k] for row in records]) for k in records[0]}
    return predictions(v["simulated"], v["adjusted"], v)


def metrics(y, predictions):
    """Nested out-of-sample scores for the two threshold definitions."""
    if len(y) < MIN or not np.isfinite(y).all():
        raise ValueError("No supported outcomes")
    crps = {key: fc.crps(y) for key, fc in predictions.items()}
    if any(
        s.shape != y.shape or not np.isfinite(s).all() or (s < 0).any()
        for s in crps.values()
    ):
        raise ValueError("Invalid held-out score")

    def values(k, fc):
        lo = fc.quantile(0.10)
        hi = fc.quantile(0.90)
        return {
            "mae": np.mean(abs(fc.mean() - y)),
            "bias": np.mean(fc.mean() - y),
            "crps": crps[k].mean(),
            "width": np.mean(hi - lo),
            "interval_score": np.mean(
                hi - lo + 10 * np.maximum(0, np.maximum(lo - y, y - hi))
            ),
            "covered": int(np.sum((lo <= y) & (y <= hi))),
            "coverage": np.mean((lo <= y) & (y <= hi)),
            "below": np.mean(y < lo),
            "above": np.mean(y > hi),
        }

    def target(limit):
        z = y < limit if limit == 7.0 else y <= limit

        def calc(fc):
            p = fc.cdf(limit)
            return {"predicted": p.mean(), "brier": ((z - p) ** 2).mean()}

        return {
            "yes": int(z.sum()),
            "observed": z.mean(),
            "models": {k: calc(fc) for k, fc in predictions.items()},
        }

    def gap(a, b):
        return score.paired_ci(crps[a] - crps[b])

    return {
        "n": len(y),
        "scores": {k: values(k, fc) for k, fc in predictions.items()},
        "targets": {str(k): target(k) for k in TARGETS},
        "crps_diff": {
            a + "-" + b: gap(a, b)
            for a, b in (
                ("wide", "adjusted"),
                ("wide", "simulated"),
                ("ensemble", "simulated"),
                ("rescaled", "simulated"),
            )
        },
    }


def study(rows, reference):
    beta, fit = train(rows)
    if not np.allclose(beta, reference["offset"], rtol=0, atol=6e-10):
        raise ValueError("Unexpected source model")
    p = held(rows)
    y = rows["outcome"][rows["active"]]
    metrics_all = metrics(y, p)
    return {"sample": len(rows["outcome"]), "fit": fit, **metrics_all}


def run(tab):
    v = sample(tab)
    source = followup.FILE.read_bytes()
    ref = json.loads(source)
    return simplify(
        {
            "source": sp.DOI,
            "workbook": sp.SHA,
            "model": sha256(source).hexdigest(),
            "sigma": NOMINAL,
            "license": ref["license"],
            "credit": ref["credit"],
            "all": study(v, ref["all"]),
            "sensitivity": study(sp.subset(v, ~v["repeated"]), ref["sensitivity"]),
        }
    )


def read():
    record = json.loads(FILE.read_bytes())
    if (
        record["source"] != sp.DOI
        or record["workbook"] != sp.SHA
        or record["model"] != sha256(followup.FILE.read_bytes()).hexdigest()
        or record["sigma"] != NOMINAL
        or set(record["all"]["scores"]) != set(MODELS)
    ):
        raise ValueError("Unrecognized residual fit")
    return record


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    data = run(sp.workbook(args.source))
    if args.write:
        FILE.write_text(
            json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
        )
    if data != read():
        raise ValueError("Review residual fit")
    for key in ("all", "sensitivity"):
        v = data[key]
        print(key, v["n"], v["fit"], v["crps_diff"]["wide-adjusted"])


if __name__ == "__main__":
    main()
