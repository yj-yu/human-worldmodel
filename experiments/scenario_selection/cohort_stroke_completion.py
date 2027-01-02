"""Post hoc audit of synthetic completions in the historical stroke trial.

The held scores were already known when this question was formulated.
No participant, event, date, hospital number or draw is persisted.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from human_worldmodel.trials import stroke
from tools.evidence import cohort_stroke_fit as fit
from tools.evidence import cohort_stroke_metrics as metrics
from tools.evidence import cohort_stroke_score as original
from tools.evidence import cohort_stroke_source as src

import stroke_completion as comp

FILE = Path(__file__).parent / "report" / "cohort_stroke_completion.json"
DRAWS = 256
SEED = 731421
BATCH = 128


def simulate(par, x, arms, y, *, draws=DRAWS, seed=SEED, batch=BATCH):
    """Reuse each array of uniforms at all nested prefixes. Independent people."""
    if not 2 <= draws <= 4096 or not 1 <= batch <= 200:
        raise ValueError("Invalid integration dimensions")
    outcome = par["outcomes"]
    enrollment = par["enrollment"]
    rng = np.random.Generator(np.random.PCG64(seed))
    result = {k: {} for k in comp.BLOCKS}
    for start in range(0, len(x), batch):
        sl = slice(start, start + batch)
        m = len(x[sl])
        u = rng.random((m * draws, len(comp.ORDER)))
        a, h = np.repeat(arms[sl], draws, axis=0).T
        for block in comp.BLOCKS:
            prefix = comp.prefix(x[sl], block)
            z = comp.complete(enrollment, np.repeat(prefix, draws, axis=0), u)
            f = stroke.forward(outcome, z, a, h)
            p = f[:, :3].sum(axis=1).reshape(m, draws)
            values = comp.losses(y[sl], p)
            values["risk"] = p.mean(axis=1)
            # Each half separately estimates the single-draw risk. This is a
            # Monte Carlo diagnostic, not participant-level uncertainty.
            for j, part in enumerate(np.array_split(p, 2, axis=1)):
                values[f"half{j}"] = ((part - y[sl, None]) ** 2).mean(axis=1)
            for name, v in values.items():
                result[block].setdefault(name, []).append(v)
    return {
        block: {name: np.concatenate(q) for name, q in rows.items()}
        for block, rows in result.items()
    }


def intervals(values, sites):
    estimates = metrics.bootstrap(np.column_stack(list(values.values())), sites)
    return dict(zip(values, estimates, strict=True))


def revision(y, before, after, sites):
    """Separate the size of the edit from its alignment with the old error."""
    d = after - before
    cost = d * d
    alignment = 2 * d * (y - before)
    change = (after - y) ** 2 - (before - y) ** 2
    if not np.allclose(change, cost - alignment, rtol=0, atol=2e-15):
        raise ArithmeticError("Squared error decomposition failed")
    return intervals({"cost": cost, "alignment": alignment, "change": change}, sites)


def analyze(x, arms, y, sites, pred, par, *, draws=DRAWS, batch=BATCH):
    results = simulate(par, x, arms, y, draws=draws, batch=batch)
    full = (pred["clinical"] - y) ** 2
    demo = (pred["demographic"] - y) ** 2
    if not np.allclose(full, results["scan"]["finite"], atol=2e-14, rtol=0):
        raise ValueError("Full record must reproduce the original forecast")
    stages = {}
    earlier = None
    for name, row in results.items():
        single, avg, infinity, variance = [
            row[k] for k in ["single", "finite", "integrated", "variance"]
        ]
        if not np.allclose(single - infinity, variance, rtol=0, atol=2e-14):
            raise ArithmeticError("Monte Carlo decomposition failed")
        v = {
            "single": single,
            "finite": avg,
            "integrated": infinity,
            "variance": variance,
            "single_minus_demo": single - demo,
            "integrated_minus_demo": infinity - demo,
            "integrated_minus_full": infinity - full,
            "single_minus_full": single - full,
        }
        if earlier is not None:
            v["integrated_minus_previous"] = infinity - earlier
        stages[name] = {
            "known": comp.BLOCKS[name],
            "mean": row["risk"].mean(),
            "brier": intervals(v, sites),
            "mc_halves": [row["half0"].mean(), row["half1"].mean()],
        }
        earlier = infinity
    m = pred["direct_center"]
    shift = arms[:, 0] - 0.5
    base = m + shift * pred["direct_difference"]
    rich = m + shift * pred["interactions_difference"]
    if not np.allclose(base, pred["direct"], atol=1e-14, rtol=0):
        raise ValueError("Check residual score centering")
    return {
        "n": len(y),
        "clusters": len(np.unique(sites)),
        "observed": y.mean(),
        "demographic": demo.mean(),
        "full": full.mean(),
        "stages": stages,
        "revisions": {
            "observed_presentation": revision(
                y, pred["demographic"], pred["clinical"], sites
            ),
            "main_contrast": revision(y, m, base, sites),
            "interaction_contrast": revision(y, base, rich, sites),
        },
    }


def score(directory):
    x, arms, site, test, forecast, par, _ = original.masked(directory)
    *again, labels = src.load(directory, score=True)
    if not all(
        np.array_equal(l, r) for l, r in zip(again, (x, arms, site, test), strict=True)
    ):
        raise ValueError("Change in trial source")
    keep = labels["final"] > 0
    ix = test & keep
    y = (labels["final"][ix] <= 2).astype(float)
    pred = {k: v[keep[test]] for k, v in forecast.items()}
    result = analyze(x[ix], arms[ix], y, site[ix], pred, par)
    first = json.loads(fit.SCORE.read_bytes())["evaluation"]
    # The split counts every held cluster. Only 143 of the 145 have
    # a known six-month endpoint and enter the paired hospital bootstrap.
    total_clusters = len(np.unique(site[test]))
    result["held_clusters"] = total_clusters
    if (
        result["n"] != first["complete"]
        or total_clusters != first["hospitals"]
        or result["clusters"] != 143
    ):
        raise ValueError("Change in eligible records")
    for name, key in (("clinical", "full"), ("demographic", "demographic")):
        if abs(first["models"][name]["brier"] - result[key]) > 1e-9:
            raise ValueError("Original scores no longer agree")
    return fit.simplify(
        {
            "credit": src.CREDIT,
            "license": src.LICENSE,
            "status": "Post hoc same-split sensitivity analysis. Outcomes already known. No treatment recommendation.",
            "lock": original.LOCK,
            "draws": DRAWS,
            "seed": SEED,
            "order": [stroke.COLUMNS[j] for j in comp.ORDER],
            "resamples": metrics.B,
            "evaluation": result,
        },
        10,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    kind = parser.add_mutually_exclusive_group(required=True)
    kind.add_argument("--write", action="store_true")
    kind.add_argument("--check", action="store_true")
    opts = parser.parse_args()
    audit = score(opts.directory)
    fit.put(FILE, audit, opts.write)
    for key, row in audit["evaluation"]["stages"].items():
        print(
            key,
            *[
                round(row["brier"][v]["mean"], 6)
                for v in ("single", "integrated", "variance")
            ],
        )
