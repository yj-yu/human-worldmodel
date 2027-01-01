"""Fit one background scale to four control rates and test study deletion.

The only observed inputs are the published *control-arm* mean change
and percentage below 7%. No Korean outcomes are used for estimation.
"""

from __future__ import annotations

import json
from hashlib import sha256

import numpy as np

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import levels, parallel

from . import cohort_forecast as f
from . import cohort_score as prior
from . import cohort_threshold as t
from . import cohort_threshold_score as rates

PLAN = "c51344defa43bfb74202b3ed8645940f17ed7d4b"
CONTINUOUS = "8347607f39d7e651b0fae49fbc3c93e40eda527f01d97cfbac62c23ce53a6168"
ENDPOINT = "0099532d6aa3d8290c42bdebab27a64b34f2fd3e8b547bafcd96249432309864"
SIGMAS = np.arange(10, 151) / 100


def controls():
    """Select one control summary from each locked registration."""

    def checked(file, digest):
        data = file.read_bytes()
        if sha256(data).hexdigest() != digest:
            raise ValueError("Published summaries changed")
        return json.loads(data)["observed"]

    shifts = checked(prior.OUT, CONTINUOUS)
    endpoints = checked(rates.OUT, ENDPOINT)
    out = {}
    for k in t.SELECT:
        a = shifts[k]["arms"]["0"]
        b = endpoints[k]["arms"]["0"]
        if not (a["title"] == b["title"] == prior.GROUPS[k][0]):
            raise ValueError("Unexpected control group")
        out[k] = {
            "drift": a["change"],
            "rate": b["fraction"],
            "change_n": a["n"],
            "rate_n": b["n"],
        }
    return out


def populations():
    obj = prior.locked()
    prev = rates.locked()
    q = g.generate(f.N, seed=f.SEED)
    out = {}
    for k in t.SELECT:
        w = f.match(q, f.eligible(q, k), obj["baseline"][k]["targets"])
        use = w > 0
        x = q["a1c"][use]
        weights = w[use] / w[use].sum()
        value = expected(x, weights, 0.0, parallel.REFERENCE_SD)
        if any(
            abs(value - v["primary"]["control"]) > 2e-10
            for v in prev["studies"][k].values()
        ):
            raise ValueError("Original control distribution changed")
        out[k] = (x, weights)
    return out


def expected(b, w, mean, sd):
    z = (7 - b - mean) / sd
    return float(w @ np.where(z == 0, 0.5, levels.normal(z)))


def losses(population, control):
    b, w = population
    differences = np.array(
        [expected(b, w, control["drift"], s) - control["rate"] for s in SIGMAS]
    )
    return differences**2


def fit(training, table, observed):
    """Select a common SD and equal-probability shifts from training IDs only."""
    ids = tuple(training)
    if not ids or len(set(ids)) != len(ids) or not set(ids) <= set(t.SELECT):
        raise ValueError("Unexpected training studies")
    mse = np.mean([table[k] for k in ids], axis=0)
    if mse.shape != SIGMAS.shape or not np.all(np.isfinite(mse) & (mse >= 0)):
        raise ValueError("Invalid scores")
    j = int(np.argmin(mse))
    return {
        "training": list(ids),
        "drifts": [observed[k]["drift"] for k in ids],
        "sd": float(SIGMAS[j]),
        "train_mse": float(mse[j]),
        "boundary": j in (0, len(mse) - 1),
    }


def train():
    observed = controls()
    populations_by_id = populations()
    table = {k: losses(populations_by_id[k], v) for k, v in observed.items()}
    full = fit(t.SELECT, table, observed)
    held = {}
    for k in t.SELECT:
        params = fit([j for j in t.SELECT if j != k], table, observed)
        x, w = populations_by_id[k]
        original = expected(x, w, 0.0, parallel.REFERENCE_SD)
        pred = float(
            np.mean([expected(x, w, z, params["sd"]) for z in params["drifts"]])
        )
        held[k] = {"fit": params, "untrained": original, "trained": pred}
    err = {
        m: np.mean([abs(held[k][m] - observed[k]["rate"]) * 100 for k in held])
        for m in ("untrained", "trained")
    }
    return {
        "source_sha256": {"change": CONTINUOUS, "rate": ENDPOINT},
        "control": observed,
        "full": full,
        "leave_one_study_out": held,
        "held_mae_pp": err,
        "grid": {
            "sd": SIGMAS.tolist(),
            "mse": np.mean(list(table.values()), axis=0).tolist(),
        },
    }
