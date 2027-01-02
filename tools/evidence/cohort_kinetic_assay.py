"""Post hoc interval audit using aggregate results only.

The locked experiment evaluated latent ranges. Here the measurement
model acts on future draws as well. This is an exploratory change of
estimand after all six profiles have been seen.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import kinetic_assay, kinetic_update

from . import cohort_kinetic_lock as lock
from . import cohort_kinetic_plan as plan
from . import cohort_kinetic_score as scoring
from . import cohort_kinetic_source as source

FILE = plan.FILE.with_name("cohort_kinetic_assay.json")
RULES = {
    "prior": [],
    "all_five": [0, 1, 2, 3, 4],
    "omit_first": [1, 2, 3, 4],
    "pair": [1, 4],
    "latest": [4],
}


def interval_score(values, interval):
    """Central 80 percent interval score. Width and both miss penalties."""
    lo, _, hi = interval
    return hi - lo + 10 * np.maximum(0, lo - values) + 10 * np.maximum(0, values - hi)


def summarize(values, interval):
    lo, cen, hi = interval
    below = values < lo
    above = values > hi
    score = interval_score(values, interval)
    return {
        "inside": int((~(above | below)).sum()),
        "below": int(below.sum()),
        "above": int(above.sum()),
        "width": float((hi - lo).mean()),
        "mae": float(abs(cen - values).mean()),
        "bias": float((cen - values).mean()),
        "interval_score": float(score.mean()),
        "score_by_time": score.mean(axis=0).tolist(),
        "width_by_time": (hi - lo).mean(axis=0).tolist(),
    }


def compare(values, before, after):
    diff = (interval_score(values, after) - interval_score(values, before)).mean(axis=1)
    loo = (diff.sum() - diff) / (len(diff) - 1)
    return {
        "difference": float(diff.mean()),
        "better": int((diff < 0).sum()),
        "worse": int((diff > 0).sum()),
        "drop_one": [float(loo.min()), float(loo.max())],
    }


def intervals(bank, early, indices):
    """Only readouts through hour two enter the posterior probabilities."""
    later = bank[:, 5:]
    if not indices:
        weights = np.full(len(bank), 1 / len(bank))
        items = [kinetic_update.Conditional(weights, float(len(bank)), 1 / len(bank))]
    else:
        items = [
            kinetic_update.condition(bank[:, indices], row[indices]) for row in early
        ]

    def stack(fn):
        q = np.stack([fn(item, later) for item in items], axis=1)
        return np.repeat(q, len(early), axis=1) if not indices else q

    return stack(kinetic_update.Conditional.quantiles), stack(
        kinetic_assay.measurement_interval
    )


def evaluate(directory, cache=None):
    frozen, values = scoring.read(directory, cache)
    doc = json.loads(scoring.FILE.read_bytes())
    early = source.read(directory)
    bank = lock.prior(cache)
    rows = {}
    measures = {}
    for name, idx in RULES.items():
        latent, lab = intervals(bank, early, idx)
        if name in frozen:
            ref = frozen[name]
            np.testing.assert_allclose(
                latent, np.stack([ref.low, ref.median, ref.high]), atol=1e-9, rtol=0
            )
        old = summarize(values, latent)
        new = summarize(values, lab)
        if (
            name in frozen
            and old["inside"] != doc["primary"]["summary"][name]["inside"]
        ):
            raise ValueError("Check original score")
        rows[name] = {
            "latent": old,
            "measurement": new,
            "paired": compare(values, latent, lab),
        }
        measures[name] = lab
    return lock.rounded(
        {
            "version": 1,
            "status": "posthoc",
            "target": "future observed parent ng/mL",
            "score_sha256": sha256(scoring.FILE.read_bytes()).hexdigest(),
            "credit": plan.CREDIT,
            "reuse": doc["reuse"],
            "changes": "Marginal measurement quantiles, coverage and interval scoring.",
            "inputs": len(bank),
            "n": len(early),
            "targets": values.size,
            "hours": plan.HELD.tolist(),
            "rules": RULES,
            "summary": rows,
            "relative_to_prior": {
                k: compare(values, measures["prior"], z)
                for k, z in measures.items()
                if k != "prior"
            },
        }
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--cache", type=Path)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--write", action="store_true")
    action.add_argument("--check", action="store_true")
    args = parser.parse_args()
    d = evaluate(args.directory, args.cache)
    if args.write:
        FILE.write_text(
            json.dumps(d, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
        )
    if json.loads(FILE.read_bytes()) != d:
        raise ValueError("Check interval audit output")
    for key, value in d["summary"].items():
        a, b = value["latent"], value["measurement"]
        print(
            key,
            a["inside"],
            b["inside"],
            a["width"],
            b["width"],
            a["interval_score"],
            b["interval_score"],
        )
