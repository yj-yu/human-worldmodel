"""Post hoc arm-size check of trial contrasts, with fresh enrollment per draw.

Keep every forecast frozen. Estimate sampling spread under the synthetic
unadjusted parallel trial model. Published denominators and one placebo SD
are used after outcome inspection. This is neither a confidence interval
for a treatment effect nor validation of a prediction interval.
"""

from __future__ import annotations

import argparse
import json
import math
from hashlib import sha256
from pathlib import Path
from statistics import NormalDist

import numpy as np

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import parallel

from . import cohort_forecast as f
from . import cohort_score as s
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
SEED = 1245109
DRAWS = 20000
LEVELS = (0.0, parallel.REFERENCE_SD, 1.0)


def variance(u, v, w, n_a, n_b, size, sigma):
    """Split the unconditional variance for iid cohorts and complete allocation.

    The variance of a paired cohort mean is the recruitment term. Average
    conditional randomization variance accounts for the remainder.
    """
    if not (
        n_a > 0
        and n_b > 0
        and n_a + n_b <= size
        and math.isfinite(sigma)
        and sigma >= 0
    ):
        raise ValueError("Invalid arm counts or noise")

    def moment(x):
        return float(w @ ((x - w @ x) ** 2))

    people = moment(u - v) / size
    total = (moment(u) + sigma**2) / n_a + (moment(v) + sigma**2) / n_b
    if total < people - 1e-10:
        raise ValueError("Impossible negative allocation variance")
    return {
        "recruitment": people,
        "allocation": max(0.0, total - people),
        "total": total,
    }


def trial_draws(d, weights, n, seed, draws):
    """Simulate arm means only. Reuse each placebo draw across contrasts.

    Disjoint iid recruits in parallel arms have the same distribution as
    iid enrollment followed by allocation to fixed counts. Aggregate one
    independent Gaussian background per arm by its exact sampling law.
    """
    rng = np.random.Generator(np.random.PCG64(seed))
    cdf = np.cumsum(weights)
    cdf /= cdf[-1]
    model, noise = {}, {}
    for a, count in n.items():
        values = d[a]
        out = np.zeros(draws)
        if a != "0":
            for start in range(0, draws, 512):
                k = min(draws - start, 512)
                ids = np.searchsorted(cdf, rng.random((k, count)), side="right")
                out[start : start + k] = values[ids].mean(axis=1)
        model[a] = out
        noise[a] = rng.standard_normal(draws) / math.sqrt(count)
    return model, noise


def scale(reference):
    """A normal-reference scale from contrast limits, for description only."""
    if reference is None:
        return None
    low, high = reference["interval"]
    level = reference["level"]
    if not low < reference["estimate"] < high or not 0 < level < 100:
        raise ValueError("Incompatible reported interval")
    return (high - low) / (2 * NormalDist().inv_cdf(0.5 + level / 200))


def population(q, states, locked, key):
    spec = s.b.STUDIES[key]
    record = locked["studies"][key]
    weights = f.match(q, f.eligible(q, key), locked["baseline"][key]["targets"])
    keep = weights > 0
    p = states["metformin" if spec.metformin else "none"]["base"]
    d = {"0": np.zeros(keep.sum())}
    w = weights[keep]
    for amount in spec.arms:
        a = str(amount)
        d[a] = f.simulate(p, spec, amount)["delta_a1c"][keep]
        if abs(w @ d[a] - record["arms"][a]["predicted"]["matched"]) > 1e-7:
            raise ValueError("Cannot reproduce the locked forecast")
    return d, w


def study(d, w, observed, seed, draws):
    n = {a: observed["arms"][a]["n"] for a in d}
    N = sum(n.values())
    model, noise = trial_draws(d, w, n, seed, draws)
    out = {}
    for b in d:
        for a in d:
            if int(a) <= int(b):
                continue
            truth = observed["arms"][a]["change"] - observed["arms"][b]["change"]
            paired = float(w @ (d[a] - d[b]))
            direct = observed["direct"].get(a) if b == "0" else None
            terms = {
                "observed": truth,
                "paired": paired,
                "error": paired - truth,
                "reference_scale": scale(direct),
                "scenarios": {},
            }
            delta = model[a] - model[b]
            residual = noise[a] - noise[b]
            for sigma in LEVELS:
                vals = delta + sigma * residual
                var = variance(d[a], d[b], w, n[a], n[b], N, sigma)
                spread = math.sqrt(var["total"])
                quantiles = np.quantile(vals, [0.025, 0.5, 0.975])
                terms["scenarios"][str(sigma)] = {
                    "variance": var,
                    "sd": spread,
                    "mc_sd": float(vals.std(ddof=1)),
                    "mean": float(vals.mean()),
                    "q": quantiles,
                    "above_zero": int(np.sum(vals > 0)),
                    "at_least_observed": int(np.sum(vals >= truth)),
                    "outside": not bool(quantiles[0] <= truth <= quantiles[-1]),
                }
            out[f"{a}-{b}"] = terms
    return {"n": n, "contrasts": out}, (model, noise)


def paired_errors(data, simulated, sigma):
    """Keep shared controls in calculations of both arm errors.

    Projection onto a common offset and a between-dose difference.
    Residuals keep the model-minus-observation convention. Reference
    RMS errors assume independent trials and no model error.
    """
    common, between = [], []
    same = []
    for key, study in data.items():
        c = study["contrasts"]
        if "25-10" not in c:
            continue
        model, noise = simulated[key]
        x = {a: vals + sigma * noise[a] for a, vals in model.items()}
        l, h = c["10-0"], c["25-0"]
        r10 = l["paired"] - (x["10"] - x["0"])
        r25 = h["paired"] - (x["25"] - x["0"])
        va, vb = [r["scenarios"][str(sigma)]["variance"]["total"] for r in [l, h]]
        # Covariance between the two treatment minus placebo statistics.
        common_control = sigma**2 / study["n"]["0"]
        difference = va + vb - 2 * common_control
        assert math.isclose(
            difference,
            c["25-10"]["scenarios"][str(sigma)]["variance"]["total"],
            abs_tol=1e-12,
        )
        same.append(l["error"] * h["error"] > 0)
        common.append(
            (
                (l["error"] + h["error"]) / 2,
                (r10 + r25) / 2,
                (va + vb + 2 * common_control) / 4,
            )
        )
        between.append((h["error"] - l["error"], r25 - r10, difference))

    def rms(values):
        observed, synthetic, v = zip(*values, strict=True)
        draw_rms = np.sqrt(np.mean(np.square(synthetic), axis=0))
        return {
            "observed": math.sqrt(np.mean(np.square(observed))),
            "root_mean_variance": math.sqrt(np.mean(v)),
            "mc_rms": math.sqrt(np.mean(np.square(draw_rms))),
            "mc_q": np.quantile(draw_rms, [0.025, 0.5, 0.975]),
        }

    return {
        "studies": len(common),
        "same_direction": int(sum(same)),
        "common": rms(common),
        "between": rms(between),
    }


def summarize(data, sigma, active=False):
    rows = [
        v
        for study in data.values()
        for k, v in study["contrasts"].items()
        if k.endswith("-10") == active
    ]
    v = [r["scenarios"][str(sigma)] for r in rows]
    ratios = [
        r["scenarios"][str(sigma)]["sd"] / r["reference_scale"]
        for r in rows
        if r["reference_scale"]
    ]
    return {
        "n": len(v),
        "outside": sum(r["outside"] for r in v),
        "largest_mean_gap": max(
            abs(a["paired"] - b["mean"]) for a, b in zip(rows, v, strict=True)
        ),
        "largest_sd_gap": max(abs(r["sd"] - r["mc_sd"]) for r in v),
        "sd_scale_count": len(ratios),
        "median_sd_scale_ratio": float(np.median(ratios)) if ratios else None,
        "smaller_than_report": sum(int(x < 1) for x in ratios),
    }


def run(draws=DRAWS):
    locked = s.locked()
    scores = s.read()
    if scores["NCT01370005"]["arms"]["0"]["spread"] != parallel.REFERENCE_SD:
        raise ValueError("Check the placebo scale")
    q = g.generate(f.N, seed=f.SEED)
    states = f.models(q)
    data = {}
    simulations = {}
    for k in locked["fixed"]:
        d, w = population(q, states, locked, k)
        data[k], simulations[k] = study(d, w, scores[k], SEED + int(k[3:]), draws)
    return simplify(
        {
            "forecast": s.DIGEST,
            "score": sha256(s.OUT.read_bytes()).hexdigest(),
            "draws": draws,
            "seed": SEED,
            "sigma": LEVELS,
            "summaries": {
                str(z): {
                    "control": summarize(data, z),
                    "active": summarize(data, z, True),
                    "pairs": paired_errors(data, simulations, z),
                }
                for z in LEVELS
            },
            "studies": data,
        },
        9,
    )


def read():
    archive = json.loads(OUT.read_bytes())
    if (
        archive["forecast"] != s.DIGEST
        or archive["score"] != sha256(s.OUT.read_bytes()).hexdigest()
        or tuple(archive["studies"]) != s.b.PRIMARY
        or archive["sigma"] != list(LEVELS)
        or archive["draws"] != DRAWS
    ):
        raise ValueError("Stale allocation study")
    return archive


if __name__ == "__main__":
    c = argparse.ArgumentParser(description=__doc__)
    c.add_argument("--write", action="store_true")
    args = c.parse_args()
    data = run()
    if args.write:
        OUT.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")
    if data != read():
        raise ValueError("Re-enrollment results changed")
    print(json.dumps(data["summaries"], indent=2))
