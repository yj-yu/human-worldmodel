"""Audit CRPS changes by sex and age, deleting one participant before refitting.

Keep the sample and forecasts from cohort_noise. The paired-loss bootstrap
there holds fits fixed. Here delete one participant, including those
assigned to usual care, and repeat both training and validation for
the three smooth single-normal scores.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from . import cohort_noise as n
from . import cohort_safepak_learn as learn
from .exposure_train import simplify

FILE = Path(__file__).with_suffix(".json")
MODELS = n.MODELS[:3]
GROUPS = ("all", "female", "male", "age_ge55", "age_lt55")


def fast(rows):
    """Ridge single and double deletion identities with one linear solve.

    For outer i and inner j, solve (I - H[{i,j},{i,j}]) e = r[{i,j}]
    for the two residuals on refitting without i and j. r is the
    in-sample residual and H the full smoother. Only e[j] enters sigma_i.
    """
    x = learn.design(rows["features"])
    a = rows["active"]
    if (
        a.dtype.kind != "b"
        or a.shape != (len(x),)
        or a.sum() <= n.MIN
        or (~a).sum() < n.MIN
    ):
        raise ValueError("Insufficient training arms")
    y = rows["outcome"]
    z = rows["offset"]
    if (
        y.shape != a.shape
        or z.shape != a.shape
        or not np.isfinite(y).all()
        or not np.isfinite(z).all()
    ):
        raise ValueError("Expected complete observations")
    penalty = learn.PENALTY * np.eye(x.shape[1])
    penalty[0, 0] = 0
    l = np.linalg.solve(x.T @ x + penalty, x.T)
    h = x[a] @ l[:, a]
    r = y[a] - z[a] - x[a] @ (l @ (y - z))
    v = 1 - np.diag(h)
    det = v[:, None] * v[None, :] - h * h.T
    np.fill_diagonal(det, 1.0)
    if v.min() <= 1e-10 or det.min() <= 1e-10:
        raise ValueError("Unstable deletion")
    pair = (v[:, None] * r[None, :] + h.T * r[:, None]) / det
    np.fill_diagonal(pair, 0.0)
    sd = np.sqrt((pair**2).sum(axis=1) / (len(r) - 1))
    if not np.all((sd >= 0.01) & (sd <= 10)):
        raise ValueError("Unstable scale")
    center = y[a] - r / v
    return {
        "simulated": n.dist.gaussian((rows["baseline"] + z)[a], n.NOMINAL),
        "adjusted": n.dist.gaussian(center, n.NOMINAL),
        "wide": n.dist.gaussian(center, sd),
    }


def evaluate(rows):
    a = rows["active"]
    y = rows["outcome"][a]
    f = rows["female"][a]
    g = rows["age"][a] >= 55
    masks = (np.ones(len(y), dtype=bool), f, ~f, g, ~g)
    if any(m.dtype.kind != "b" or m.sum() < n.MIN for m in masks):
        raise ValueError("Insufficient group for deletion")
    fc = fast(rows)
    scores = np.stack([fc[k].crps(y) for k in MODELS])
    return (
        np.array([int(m.sum()) for m in masks]),
        np.array([scores[:, m].mean(axis=1) for m in masks]),
    )


def differences(scores):
    # Last two rows are subgroup differences of *score improvements*.
    d = np.stack([scores[:, 2] - scores[:, k] for k in (1, 0)], axis=1)
    return np.vstack([d, d[1] - d[2], d[3] - d[4]])


def audit(rows):
    counts, scores = evaluate(rows)
    d = differences(scores)
    variance = np.zeros_like(d)
    a = rows["active"]
    for arm in (a, ~a):
        replicates = []
        for i in np.flatnonzero(arm):
            _, x = evaluate(n.sp.subset(rows, np.arange(len(a)) != i))
            replicates.append(differences(x))
        x = np.stack(replicates)
        variance += ((len(x) - 1) / len(x)) * ((x - x.mean(axis=0)) ** 2).sum(axis=0)
    delta = {}
    for j, label in enumerate([*GROUPS, "female-male", "older-younger"]):
        diff = {}
        for k, base in enumerate(["adjusted", "simulated"]):
            b = d[j, k]
            se = np.sqrt(variance[j, k])
            diff["wide-" + base] = {
                "estimate": b,
                "se": se,
                "lo": b - 1.96 * se,
                "hi": b + 1.96 * se,
            }
        delta[label] = diff
    return {
        "n": dict(zip(GROUPS, counts.tolist(), strict=True)),
        "crps": {
            k: dict(zip(MODELS, row, strict=True))
            for k, row in zip(GROUPS, scores, strict=True)
        },
        "changes": delta,
    }


def run(tab):
    rows = n.sample(tab)
    data = n.read()
    result = {"source_fit": sha256(n.FILE.read_bytes()).hexdigest()}
    for k, q in [("all", rows), ("sensitivity", n.sp.subset(rows, ~rows["repeated"]))]:
        check = audit(q)
        if any(
            abs(v - data[k]["scores"][m]["crps"]) > 1e-9
            for m, v in check["crps"]["all"].items()
        ):
            raise ValueError("Fast and nested deletion disagree")
        result[k] = check
    return simplify(result)


def read():
    return json.loads(FILE.read_bytes())


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    result = run(n.sp.workbook(args.source))
    if args.write:
        FILE.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    if result != read():
        raise ValueError("Stale audit")
    for k in ("all", "sensitivity"):
        for label, v in result[k]["changes"].items():
            print(k, label, result[k]["n"].get(label, "-"), v["wide-adjusted"])


if __name__ == "__main__":
    main()
