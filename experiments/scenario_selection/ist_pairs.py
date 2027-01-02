"""Audit finite conditional exam banks using only a verified masked IST fit."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from human_worldmodel.trials import stroke
from tools.evidence import cohort_stroke_case as case
from tools.evidence import cohort_stroke_fit as fit
from tools.evidence import cohort_stroke_score as original

import cohort_stroke_completion as cc
import pairs
import stroke_completion as comp

ROOT = Path(__file__).parent


def flags(x):
    """Reproduce the same 16 single and 16 joint indicators as the original check."""
    f = {
        "age75": x[:, 0] >= 75,
        "female": x[:, 1] == 1,
        "af": x[:, 7] == 1,
        "sbp180": x[:, 2] >= 180,
        "delay24": x[:, 3] >= 24,
        "waking": x[:, 4] == 1,
        "aspirin_before": x[:, 5] == 1,
        "impaired": x[:, 8] >= 1,
        "visible": x[:, 9] == 2,
        "face": x[:, 10] == 1,
        "arm": x[:, 11] == 1,
        "leg": x[:, 12] == 1,
        "language": x[:, 13] == 1,
        "visual": x[:, 14] == 1,
        "spatial": x[:, 15] == 1,
        "unknown_face": x[:, 10] == 2,
    }
    f.update({f"{a}+{b}": f[a] & f[b] for a, b in case.PAIRS})
    return f


def second_endpoint(p, r):
    """Exact mean squared deviation on r of the pair preserving mean p.

    For each unordered pair with distances a,b, mass is (a+b)/(nD).
    Center r before forming its weighted sum. A draw exactly at the mean
    is represented by a singleton. Computation runs in small blocks.
    """
    n, b = p.shape
    v = p - p.mean(axis=1, keepdims=True)
    rr = r - r.mean(axis=1, keepdims=True)
    ans = np.zeros(n)
    # Choose sign-specific arrays per participant, avoiding a dense
    # cross product of incompatible candidates.
    for k, d in enumerate(v):
        ia = d > 0
        ib = d < 0
        h = rr[k]
        if ia.any() and ib.any():
            a = d[ia, None]
            z = -d[None, ib]
            cost = (h[ia, None] * z + h[None, ib] * a) ** 2 / (a + z)
            ans[k] = (cost.sum() / a.sum() + np.sum(h[d == 0] ** 2)) / b
        else:
            ans[k] = np.mean(h**2)
    return ans


def prepared(study):
    x, arms, site, test, pred, par, _ = original.masked(study)
    *base, y = original.src.load(study, score=True)
    if not all(
        np.array_equal(l, r) for l, r in zip(base, (x, arms, site, test), strict=True)
    ):
        raise ValueError("Trial changed")
    keep = y["final"] > 0
    ix = keep & test
    target = (y["final"][ix] <= 2).astype(float)
    mark = keep[test]
    return x[ix], arms[ix], site[ix], target, {k: v[mark] for k, v in pred.items()}, par


def compress(study, seed=cc.SEED):
    x, arms, site, y, _, par = prepared(study)
    b = cc.DRAWS
    rng = np.random.default_rng(seed)
    tally = {}
    lengths = {}

    def add(k, a):
        tally.setdefault(k, []).append(a)

    for start in range(0, len(x), cc.BATCH):
        sl = slice(start, start + cc.BATCH)
        n = len(x[sl])
        u = rng.random((n * b, len(comp.ORDER)))
        observed = comp.prefix(x[sl], "age_sex")
        profiles = comp.complete(par["enrollment"], np.repeat(observed, b, axis=0), u)
        a, h = np.repeat(arms[sl], b, axis=0).T
        p = stroke.forward(par["outcomes"], profiles, a, h)
        risk = p[:, :3].sum(axis=1).reshape(n, b)
        mort = p[:, :2].sum(axis=1).reshape(n, b)
        stats = pairs.exact(risk)
        prob = pairs.losses(stats, y[sl])
        for key, v in prob.items():
            add("loss." + key, v)
        for key in ("variance", "mirror_var", "nearest_var", "ignored_var"):
            add("moment." + key, stats[key])
        add(
            "cost.nearest",
            stats["nearest_var"] + (stats["nearest"] - stats["mean"]) ** 2,
        )
        add(
            "cost.ignored",
            stats["ignored_var"] + (stats["ignored"] - stats["mean"]) ** 2,
        )
        add("secondary.single", mort.var(axis=1))
        add("secondary.anchored", second_endpoint(risk, mort))
        add(
            "secondary.nearest",
            (
                ((mort - mort.mean(axis=1, keepdims=True)) ** 2)
                * stats["nearest_weight"]
            ).sum(axis=1),
        )
        ii = np.argsort(risk, axis=1, kind="stable")
        ordered = np.take_along_axis(mort, ii, axis=1)
        add("secondary.mirror", ((ordered + ordered[:, ::-1]) / 2).var(axis=1))
        value = flags(profiles)
        ref = case.moments(profiles)
        for key, v in value.items():
            assert (
                abs(ref["joint" if "+" in key else "marginal"][key] - v.mean()) < 1e-14
            )
        for rule in ("uniform", "nearest_weight", "appearance_weight"):
            w = stats[rule]
            for k, v in value.items():
                add("rate." + rule + "." + k, (w * v.reshape(n, b)).sum(axis=1))
        if start == 0:
            checks = [pairs.check_marginals(q) for q in risk[:40]]
            lengths["mass_error"] = float(np.max([a for a, b0 in checks]))
            lengths["risk_error"] = float(np.max([b0 for a, b0 in checks]))
    result = {k: np.concatenate(v) for k, v in tally.items()}
    assert all(len(e) == len(x) for e in result.values())
    known = json.loads(cc.FILE.read_bytes())["evaluation"]["stages"]["age_sex"]["brier"]
    if seed == cc.SEED:
        for k, v in [("single", "single"), ("integrated", "finite")]:
            assert abs(result["loss." + k].mean() - known[v]["mean"]) < 1e-8
    D = {k: v for k, v in result.items() if not k.startswith("rate.")}
    D["cost.improvement"] = D["loss.iid_pair"] - D["loss.mirror_pair"]
    D["cost.variance"] = D["loss.single"] - D["loss.integrated"]
    D["cost.even"] = D["loss.ignore_weights"] - D["loss.integrated"]
    D["cost.nearest_change"] = D["loss.nearest"] - D["loss.integrated"]
    rates = {rule: {} for rule in ["uniform", "nearest_weight", "appearance_weight"]}
    for k in flags(x):
        for rule, values in rates.items():
            v = result["rate." + rule + "." + k]
            values[k] = float(v.mean())
            if rule != "uniform":
                D["delta." + rule + "." + k] = v - result["rate.uniform." + k]
    return fit.simplify(
        {
            "n": len(x),
            "b": b,
            "seed": seed,
            "checks": lengths,
            "credit": original.src.CREDIT,
            "rates": rates,
            "measures": cc.intervals(D, site),
        },
        11,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("study", type=Path)
    parser.add_argument("--seed", type=int, default=cc.SEED)
    args = parser.parse_args()
    report = compress(args.study, args.seed)
    file = ROOT / "report" / f"ist-pairs-{args.seed}.json"
    text = json.dumps(report, sort_keys=True, indent=2, allow_nan=False) + "\n"
    if file.exists():
        assert file.read_text() == text
    else:
        file.write_text(text)
    for k, v in report["measures"].items():
        if not k.startswith("delta."):
            print(k, v["mean"])
