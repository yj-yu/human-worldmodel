"""Exploratory stroke controls. Match each feature mean without fixing its joint law."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from human_worldmodel.trials import stroke
from tools.evidence import cohort_stroke_fit as fit

import cohort_stroke_completion as cc
import ist_pairs as ist
import moments
import pairs
import stroke_completion as comp
import support

FILE = Path(__file__).parent / "report" / "moments.json"


def compute(study):
    x, arms, site, _, _, par = ist.prepared(study)
    rng = np.random.default_rng(cc.SEED)
    b = cc.DRAWS
    rows = {"flags": [], "joints": [], "combined": []}
    mirror = []
    for i in range(0, len(x), cc.BATCH):
        sl = slice(i, i + cc.BATCH)
        n = len(x[sl])
        u = rng.random((n * b, len(comp.ORDER)))
        z = comp.complete(
            par["enrollment"], np.repeat(comp.prefix(x[sl], "age_sex"), b, axis=0), u
        )
        state = stroke.forward(par["outcomes"], z, *np.repeat(arms[sl], b, axis=0).T)
        bank = state[:, :3].sum(axis=1).reshape(n, b)
        mirror.extend(pairs.exact(bank)["mirror_var"])
        features = ist.flags(z)
        h = np.column_stack([v for k, v in features.items() if "+" not in k])
        j = np.column_stack([v for k, v in features.items() if "+" in k])
        assert h.shape == j.shape == (n * b, 16)
        for name, t in (
            ("flags", h),
            ("joints", j),
            ("combined", np.column_stack((h, j))),
        ):
            for p, v in zip(bank, t.reshape(n, b, -1), strict=True):
                rows[name].append(moments.moment_bounds(p, v))
    output = {}
    for tag, v in rows.items():
        lower = np.array([r["lower"] for r in v])
        primal = np.array([r["objective"] for r in v])
        output[tag] = {
            "estimates": cc.intervals(
                {
                    "lower": lower,
                    "primal": primal,
                    "lower_minus_mirror": lower - mirror,
                },
                site,
            ),
            "max_gap": float(abs(primal - lower).max()),
            "max_residual": max(r["residual"] for r in v),
        }
    return fit.simplify(output, 12)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("study", type=Path)
    args = parser.parse_args()
    support.freeze(FILE, compute(args.study))
