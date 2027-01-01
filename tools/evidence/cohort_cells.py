"""Evaluate baseline measurement contrasts between joint demographic strata.

See EXPOSURE_COHORT_CELLS_PLAN.md. Only aggregate support and absolute
errors leave memory. No observed cell means or survey case counts by cell.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from itertools import combinations
from pathlib import Path

import numpy as np

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import intersections as c

from . import cohort_validation as locked
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
PLAN = OUT.with_name("EXPOSURE_COHORT_CELLS_PLAN.md")
HASH = "89cb09b66d8b87a69f8b1cc16b69703ea3290d37e7bbf5835191a6269ea6ce87"
SEEDS = (240401, 240402)
DRAWS = 512
TABLES = {
    "age": (0,),
    "sex": (1,),
    "group": (2,),
    "age_sex": (0, 1),
    "age_group": (0, 2),
    "sex_group": (1, 2),
    "age_sex_group": (0, 1, 2),
}


def verify():
    model = locked.verify()
    if sha256(PLAN.read_bytes()).hexdigest() != HASH:
        raise ValueError("Unexpected cross-table specification")
    return dict(zip(g.TRAITS, model["training"]["sd"], strict=True))


def eligible(w, mask):
    wt = w[mask]
    return len(wt) >= 30 and wt.sum() ** 2 >= 20 * (wt @ wt)


def support(q, w):
    out = {}
    for name, axes in TABLES.items():
        masks = dict(c.cells(q, axes))
        retain = [k for k, m in masks.items() if eligible(w, m)]
        out[name] = {
            "possible": len(masks),
            "retained": retain,
            "weight": float(sum(w[masks[k]].sum() for k in retain)),
        }
    return out


def labels(keys):
    """Pairs and nested pairs, with the first two dimensions held fixed."""
    pairs = list(combinations(keys, 2))
    local = [(a, b) for a, b in pairs if a.split("/")[:2] == b.split("/")[:2]]
    return pairs, local


def scores(q, w, y, means, retained):
    """Errors of contrasts are absolute differences of signed cell residuals."""
    residual = means - y
    results = {}
    pools = {
        k: []
        for k in ("main", "cross_means", "category_only", "one_way", "one_way_means")
    }
    for name, axes in TABLES.items():
        masks = dict(c.cells(q, axes))
        e = {
            k: np.average(residual[masks[k]], axis=0, weights=w[masks[k]])
            for k in retained[name]["retained"]
        }
        pairs, local = labels(e)
        one = len(axes) == 1
        diffs = [abs(e[a] - e[b]) for a, b in pairs]
        offsets = [abs(v) for v in e.values()]
        pools["one_way" if one else "main"].extend(diffs)
        pools["one_way_means" if one else "cross_means"].extend(offsets)
        if not one:
            pools["category_only"].extend(abs(e[a] - e[b]) for a, b in local)
        results[name] = {"means": pack(offsets), "contrasts": pack(diffs)}
    return {"tables": results, **{k: pack(v) for k, v in pools.items()}}


def pack(rows):
    return {"terms": int(np.size(rows)), "mae": float(np.mean(rows)) if rows else None}


def block(frame, scales, fast):
    from . import cohort_survey as survey

    if fast:
        frame = survey.fasting(frame)
    n = len(frame)
    if n != (201 if fast else 383):
        raise ValueError("Unexpected later sample")
    w = survey.weights(frame, fast)
    q = {k: frame[k].to_numpy() for k in ("age", "female", "group")}
    metrics = ["fpg"] if fast else list(g.TRAITS[:-1])
    y = np.column_stack([frame[k] / scales[k] for k in metrics])
    support_map = support(q, w)
    inputs = {k: v.repeat(DRAWS) for k, v in q.items()}

    def assess(seed):
        z = g.normals(g.uniforms(seed, n * DRAWS))[:, :6]

        def compare(mode):
            values = g.condition(**inputs, innovations=z, mode=mode)
            means = np.column_stack(
                [values[k].reshape(n, DRAWS).mean(axis=1) / scales[k] for k in metrics]
            )
            return scores(q, w, y, means, support_map)

        return {m: compare(m) for m in g.MODES}

    return {
        "n": n,
        "metrics": metrics,
        "support": support_map,
        "seeds": {str(seed): assess(seed) for seed in SEEDS},
    }


def combined(main, fast):
    def both(seed, m, key):
        rows = [b["seeds"][seed][m][key] for b in (main, fast)]
        terms = sum(row["terms"] for row in rows)
        average = (
            sum(row["mae"] * row["terms"] for row in rows if row["terms"]) / terms
            if terms
            else None
        )
        return {"terms": terms, "mae": average}

    return {
        seed: {
            m: {
                k: both(seed, m, k)
                for k in (
                    "main",
                    "cross_means",
                    "category_only",
                    "one_way",
                    "one_way_means",
                )
            }
            for m in g.MODES
        }
        for seed in main["seeds"]
    }


def gate(results):
    keys = ("main", "category_only")
    if any(b["joint"][k]["terms"] == 0 for b in results.values() for k in keys):
        return "unavailable"
    better = all(
        b["joint"][k]["mae"] < b[other][k]["mae"]
        for b in results.values()
        for k in keys
        for other in ("pooled", "independent")
    )
    return "lower" if better else "mixed"


def evaluate(folder):
    from . import cohort_survey as survey

    sd = verify()
    frame = survey.cycle_block(folder, "L")
    main = block(frame, sd, False)
    fast = block(frame, sd, True)
    joined = combined(main, fast)
    return simplify(
        {
            "spec": HASH,
            "model": locked.GENERATOR,
            "replicates": DRAWS,
            "scales": sd,
            "exam": main,
            "fasting": fast,
            "pooled_errors": joined,
            "decision": gate(joined),
        },
        9,
    )


def read():
    scales = verify()
    data = json.loads(OUT.read_text())
    if (
        data["model"] != locked.GENERATOR
        or data["spec"] != HASH
        or data["decision"] != gate(data["pooled_errors"])
        or data["scales"] != simplify(scales, 9)
    ):
        raise ValueError("Inconsistent cell evaluation")
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if args.write and not args.folder:
        parser.error("--write requires --folder")
    record = evaluate(args.folder) if args.folder else read()
    if args.write:
        OUT.write_text(json.dumps(record, indent=2, allow_nan=False) + "\n")
    if read() != record:
        raise ValueError("Results changed")
    print(record["decision"])
    for name in ("exam", "fasting"):
        print(
            name,
            {k: len(row["retained"]) for k, row in record[name]["support"].items()},
        )
    for seed, by_mode in record["pooled_errors"].items():
        for k in ("main", "cross_means", "category_only", "one_way"):
            print(
                seed,
                k,
                by_mode["joint"][k]["terms"],
                *(by_mode[m][k]["mae"] for m in g.MODES),
            )


if __name__ == "__main__":
    main()
