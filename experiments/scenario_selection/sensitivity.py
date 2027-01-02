"""Same-split sensitivity study for the paper. No clinical rows are written."""

import json

import numpy as np
from tools.evidence import cohort_stroke_fit as fit
from tools.evidence import cohort_stroke_score as orig

import cohort_stroke_completion as cc


def analyze(study, seed):
    x, a, s, t, p, par, _ = orig.masked(study)
    *base, out = orig.src.load(study, score=True)
    assert all(np.array_equal(l, r) for l, r in zip(base, (x, a, s, t), strict=True))
    ok = out["final"] > 0
    yes = t & ok
    P = {k: v[ok[t]] for k, v in p.items()}
    X, A, S, Y = x[yes], a[yes], s[yes], (out["final"][yes] <= 2).astype(float)
    assert len(Y) == 6051 and len(np.unique(S)) == 143
    F = (Y - P["clinical"]) ** 2
    D = (Y - P["demographic"]) ** 2
    C = (Y - P["constant"]) ** 2

    def bstrap(v):
        return cc.intervals(v, S)

    z = cc.simulate(par, X, A, Y, draws=256, seed=seed)
    rows = {}
    prev = None
    for key, b in z.items():
        B, U, V = b["integrated"], b["single"], b["variance"]
        q = {
            "single_vs_constant": U - C,
            "gap": V - (B - F),
            "spread": V,
            "gain": B - F,
            "variance_of_mean": V / 256,
            "single_vs_actual": U - F,
            "mean_vs_demographic": B - D,
            "single_vs_demographic": U - D,
        }
        if prev is not None:
            q["spread_drop"] = prev["variance"] - V
            q["measured_gain"] = prev["integrated"] - B
            q["discrepancy"] = q["spread_drop"] - q["measured_gain"]
        row = {
            "paired": bstrap(q),
            "budget": [
                float((B + V / k).mean()) for k in (1, 2, 4, 8, 16, 32, 64, 128, 256)
            ],
            "sigma": float(np.sqrt(V.mean())),
        }
        rows[key] = row
        prev = b

    # Secondary analysis. Score a decision at group level. Avoid dividing
    # identical age/sex cells on Monte Carlo noise. All persons in each cell
    # receive the same anticipated variance. Entire boundary cells can be
    # selected with a common probability to meet the exact expected budget.
    def policy_score(score, frac):
        n = len(Y)
        cut = np.sort(score)[::-1][round(frac * n) - 1]
        mask = score > cut
        boundary = score == cut
        w = mask + (frac * n - mask.sum()) / boundary.sum() * boundary
        assert abs(w.mean() - frac) < 1e-11 and w.min() >= 0 and w.max() <= 1.001
        return w

    initial = z["age_sex"]
    bucket = np.column_stack((X[:, :2], A))
    _, labels, count = np.unique(
        bucket, axis=0, return_counts=True, return_inverse=True
    )
    v = (np.bincount(labels, weights=initial["variance"]) / count)[labels]
    r = P["demographic"]
    g = initial["integrated"] - F
    probes = {}
    for f in (0.1, 0.25, 0.5, 0.75):
        w = policy_score(v, f)
        writ = policy_score(r * (1 - r), f)
        wright = policy_score(r, f)
        probes[str(f)] = bstrap(
            {
                "at_random": f * g,
                "by_dispersion": w * g,
                "by_uncertainty": writ * g,
                "by_risk": wright * g,
                "vs_random": (w - f) * g,
                "vs_uncertainty": (w - writ) * g,
                "vs_risk": (w - wright) * g,
                "nominal": w * v,
            }
        )
    return {"seed": seed, "blocks": rows, "selection": probes}


def compute(study, seed):
    record = fit.simplify(analyze(study, seed), 10)
    if seed == cc.SEED:
        ref = json.loads(cc.FILE.read_bytes())["evaluation"]["stages"]
        for k, m in record["blocks"].items():
            assert abs(m["budget"][0] - ref[k]["brier"]["single"]["mean"]) < 2e-9
            assert abs(m["budget"][-1] - ref[k]["brier"]["finite"]["mean"]) < 2e-9
    return record
