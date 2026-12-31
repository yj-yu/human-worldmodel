"""Describe unusual combinations of inputs to frozen recovery fits.

Run locally with verified survey archives. Export matrices, cutoffs and
aggregate errors only. See COOLDOWN_SUPPORT_PLAN.md for the decision rule.
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path

import numpy as np

if __package__:
    from . import cooldown_model as m
    from . import cooldown_replay as replay
    from . import cooldown_score as s
else:
    import cooldown_model as m
    import cooldown_replay as replay
    import cooldown_score as s

PLAN = "5bb69d69fe95272a0fc41f04697587e76b06bd42"
PATH = m.HERE / "cooldown_support.json"
MIX = 0.05
REUSE = {
    "early": "initial",
    "netInitial": "initial",
    "netUpdate": "update",
    "pressureEarly": "pressureInitial",
}


def standardized(fit, rows):
    return (m.source(rows, fit["inputs"]) - fit["mean"]) / fit["scale"]


def distance(z, reference):
    w = np.asarray(reference["precision"], dtype=float)
    a = np.asarray(z, dtype=float)
    if a.ndim != 2 or w.shape != (a.shape[1], a.shape[1]) or not np.isfinite(a).all():
        raise ValueError("Invalid diagnostic inputs")
    d = np.sum(a * (a @ w), axis=1)
    if not np.isfinite(d).all() or (d < 0).any():
        raise ValueError("Invalid diagnostic distance")
    return d


def reference(z):
    """Construct the matrix and its empirical cutoff on the fit sample only."""
    if z.ndim != 2 or len(z) < 20 or z.shape[1] < 1 or not np.isfinite(z).all():
        raise ValueError("A finite training design is required")
    if max(abs(z.mean(axis=0))) > 1e-8 or max(abs(z.std(axis=0) - 1)) > 1e-8:
        raise ValueError("Frozen standardization does not match training sample")
    gram = (1 - MIX) * (z.T @ z) / len(z) + MIX * np.eye(z.shape[1])
    w = np.linalg.inv(gram)
    info = {"precision": np.round((w + w.T) * 0.5, 13).tolist(), "n": len(z)}
    rank = math.ceil(0.95 * len(z))
    values = distance(z, info)
    info["cut"] = round(float(np.sort(values)[rank - 1]), 11)
    return info


def verify(train, rows, support):
    """Recompute all ranks without forming the inverse or using its entries."""
    eye = np.eye(train.shape[1])
    augmented = np.vstack(
        [train * math.sqrt((1 - MIX) / len(train)), eye * math.sqrt(MIX)]
    )
    L = np.linalg.cholesky(augmented.T @ augmented)
    for z in (train, rows):
        u = np.linalg.solve(L, z.T)
        exact = np.sum(u * u, axis=0)
        if not np.allclose(exact, distance(z, support), atol=3e-10, rtol=0):
            raise ValueError("Cholesky distances disagree")
        if z is train:
            rank = (19 * len(z) + 19) // 20
            if abs(sorted(exact)[rank - 1] - support["cut"]) > 3e-10:
                raise ValueError("Training rank changed")
        elif (abs(exact - support["cut"]) < 3e-10).any():
            raise ValueError("Ambiguous evaluation rank")


def summary(point, truth, width, flagged):
    out = {}
    for label, sel in (("usual", ~flagged), ("tail", flagged)):
        count = int(sel.sum())
        if count < 20:
            out[label] = {"n": count}
            continue
        score = s.score(point[sel], truth[sel], width)
        out[label] = {k: score[k] for k in ("n", "mae", "bias", "covered", "coverage")}
    return out


def analyse(folder):
    models = s.locked()["models"]
    base = m.load(folder, "1999")
    train = (base, m.subset(base))
    test = m.load(folder, "2003")
    evaluation = (test, m.subset(test))
    if [len(x) for x in (*train, *evaluation)] != [1031, 975, 1177, 1120]:
        raise ValueError("Unexpected recovery selection")
    specs = {}
    results = {}
    for key in replay.FORECASTS:
        name = REUSE.get(key, key)
        fit, baseline = models[key], models[name]
        if any(fit[k] != baseline[k] for k in ("inputs", "mean", "scale")):
            raise ValueError("Incompatible diagnostic reuse")
        cuff = int(key in m.CUFF)
        z = standardized(fit, train[cuff])
        if name not in specs:
            specs[name] = reference(z)
        ref = specs[name]
        people = evaluation[cuff]
        v = standardized(fit, people)
        verify(z, v, ref)
        rare = distance(v, ref) > ref["cut"]
        results[key] = summary(
            m.predict(fit, people), m.column(people, fit["target"]), fit["radius"], rare
        )
    return {
        "plan": PLAN,
        "digest": s.DIGEST,
        "mix": MIX,
        "models": specs,
        "reuse": REUSE,
        "test": results,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--write", action="store_true")
    args = p.parse_args()
    result = analyse(args.folder)
    output = m.encode(result)
    if args.write:
        PATH.write_text(output, encoding="utf-8")
    elif PATH.read_text(encoding="utf-8") != output:
        raise SystemExit("Support reference differs")
    print("Distances checked using Cholesky factors. Usual / tail")
    for key, strata in result["test"].items():
        print(
            key,
            *(str((v["n"], v.get("mae"), v.get("coverage"))) for v in strata.values()),
        )


if __name__ == "__main__":
    main()
