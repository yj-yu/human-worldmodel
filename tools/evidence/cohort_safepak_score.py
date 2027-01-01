"""SAFE-PAK, one held-out trial for the fixed model.

Evaluate the frozen predictors, then internal training, then the post hoc
sensitivity to identical lab fields. Output aggregates only.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np

from . import cohort_safepak as sp
from . import cohort_safepak_learn as learn
from . import cohort_safepak_visits as visits
from .cohort_safepak import rounded as r

FILE = Path(__file__).with_name("cohort_safepak_score.json")
ARM = ("usual", "active")
MIN_CELL = 20


def errors(y, p):
    """Summaries use prediction minus observation."""
    d = p - y
    if not np.isfinite(d).all() or not len(d):
        raise ValueError("Missing error")
    return {
        "bias": r(d.mean()),
        "mae": r(np.abs(d).mean()),
        "rmse": r(np.sqrt(np.square(d).mean())),
    }


def performance(y, guesses):
    if len(y) < MIN_CELL:
        raise ValueError("Insufficient observations")
    return {k: errors(y, v) for k, v in guesses.items()}


def paired_ci(diff):
    if diff.ndim != 1 or len(diff) < MIN_CELL or not np.isfinite(diff).all():
        raise ValueError("Expected observed paired losses")
    g = np.random.Generator(np.random.PCG64(124524))
    draws = g.choice(diff, size=(10000, len(diff)), replace=True).mean(axis=1)
    lo, hi = np.quantile(draws, [0.025, 0.975], method="linear")
    return {"delta": r(diff.mean()), "lo": r(lo), "hi": r(hi)}


def primary(y, individual, common):
    if (
        individual.shape != y.shape
        or common.shape != y.shape
        or not (np.isfinite(individual).all() and np.isfinite(common).all())
    ):
        raise ValueError("Need both forecasts for every eligible participant")
    obs = np.isfinite(y)
    gap = np.abs(y[obs] - individual[obs]) - np.abs(y[obs] - common[obs])
    interval = paired_ci(gap)
    width = np.abs(individual[~obs] - common[~obs]).sum()
    return {
        "eligible": len(y),
        "n": int(obs.sum()),
        "individual": errors(y[obs], individual[obs]),
        "common": errors(y[obs], common[obs]),
        "bootstrap": interval,
        "improvement": bool(interval["hi"] < 0),
        "lower": r((gap.sum() - width) / len(y)),
        "upper": r((gap.sum() + width) / len(y)),
    }


def mean_change(a, y0, y):
    cells = {}
    delta = []
    variance = 0.0
    for label, sel in zip(ARM, (~a, a), strict=True):
        obs = sel & np.isfinite(y)
        if obs.sum() < MIN_CELL:
            raise ValueError("Too few measurements in arm")
        effect = y[obs] - y0[obs]
        delta.append(effect.mean())
        variance += effect.var(ddof=1) / len(effect)
        cells[label] = {
            "eligible": int(sel.sum()),
            "n": len(effect),
            "start": r(y0[obs].mean()),
            "end": r(y[obs].mean()),
            "change": r(effect.mean()),
        }
    return cells, delta[1] - delta[0], variance


def change(a, y0, y):
    cells, gap, var = mean_change(a, y0, y)
    half = 1.96 * math.sqrt(var)
    return {
        "cells": cells,
        "contrast": r(gap),
        "lo": r(gap - half),
        "hi": r(gap + half),
    }


def gradients(x, y, tau):
    res = {}
    a = x["active"]
    for lab, yes in sp.splits(x, tau).items():
        m = np.isfinite(y)
        if min((f & b & m).sum() for f in (yes, ~yes) for b in (a, ~a)) < MIN_CELL:
            res[lab] = {"suppressed": True}
            continue
        by = {}
        gap = []
        variances = []
        for k, z in (("yes", yes), ("no", ~yes)):
            cells, d, v = mean_change(a[z], x["a1c"][z], y[z])
            by[k] = {
                "n_active": cells["active"]["n"],
                "n_usual": cells["usual"]["n"],
                "contrast": r(d),
            }
            gap.append(d)
            variances.append(v)
        observed = gap[0] - gap[1]
        half = 1.96 * math.sqrt(sum(variances))
        res[lab] = {
            "cells": by,
            "model": r(tau[yes].mean() - tau[~yes].mean()),
            "observed": r(observed),
            "lo": r(observed - half),
            "hi": r(observed + half),
        }
    return res


def guesses(x, scenarios, week, k):
    start = x[visits.KINDS[k]]
    a = x["active"]
    inc = scenarios["equal"][week][:, k]
    return {
        "baseline": start,
        "common": start + a * inc.mean(),
        **{name: start + a * p[week][:, k] for name, p in scenarios.items()},
    }


def brier(y, p):
    below = y < 7
    risk = np.asarray([0.5 * math.erfc((v - 7) / (0.6 * math.sqrt(2))) for v in p])
    return {"rate": r(risk.mean()), "brier": r(np.mean((below - risk) ** 2))}


def evaluate(x, y, scenarios, week, k):
    obs = np.isfinite(y)
    start = x[visits.KINDS[k]]
    a = x["active"]
    z = change(a, start, y)
    predictions = guesses(x, scenarios, week, k)
    for label, b in zip(ARM, (~a, a), strict=True):
        m = b & obs
        cur = z["cells"][label]
        cur["models"] = performance(
            y[m],
            {
                s: g[m]
                for s, g in predictions.items()
                if label == "active" or s == "baseline"
            },
        )
        if week == 24 and k == 0:
            names = (
                ("baseline", "common", "equal") if label == "active" else ("baseline",)
            )
            cur["threshold"] = dict(
                observed=r((y[m] < 7).mean()),
                **{s: brier(y[m], predictions[s][m]) for s in names},
            )
    return z


def followup(x, early, y, scenarios, k, keep):
    """Include only those with both visits for *all* paired methods."""
    flag = np.isfinite(early) & np.isfinite(y) & keep
    inc = scenarios["equal"]
    a = x["active"]
    personal = guesses(x, scenarios, 24, k)["equal"]
    update = early + a * (inc[24][:, k] - inc[12][:, k])
    res = {}
    for label, b in zip(ARM, (~a, a), strict=True):
        m = b & flag
        group = performance(
            y[m], {"original": personal[m], "last": early[m], "update": update[m]}
        )
        res[label] = {
            "n": int(m.sum()),
            "models": group,
            "update_vs_last": paired_ci(
                np.abs(update[m] - y[m]) - np.abs(early[m] - y[m])
            ),
            "last_vs_original": paired_ci(
                np.abs(early[m] - y[m]) - np.abs(personal[m] - y[m])
            ),
        }
    return res


def internal(x, y, scenarios, *, earlier=None, keep=None):
    ok = np.isfinite(y)
    if earlier is not None:
        ok &= np.isfinite(earlier)
    if keep is not None:
        ok &= keep
    tau = scenarios["equal"][24][:, 0]
    z = sp.subset(x, ok)
    estimates, risk = learn.trained(
        z,
        y[ok],
        tau[ok],
        tau.mean(),
        earlier=earlier[ok] if earlier is not None else None,
    )
    a = z["active"]
    groups = {}
    for label, sel in zip(ARM, (~a, a), strict=True):
        models = performance(y[ok][sel], {s: p[sel] for s, p in estimates.items()})
        groups[label] = {"n": int(sel.sum()), "models": models}
    return {"cells": groups, "residual_loss": risk}


def recheck(x, y, forecast, repeat):
    """After seeing outcomes: sensitivity only, never replaces the primary."""
    both = repeat[:, :2].all(axis=1)
    many = (repeat.sum(axis=1) >= 15) & both
    full = repeat.all(axis=1)
    r1 = y[12][:, 0]
    r2 = y[24][:, 0]
    valid = np.isfinite(r1) & np.isfinite(r2)
    results = {}
    for label, drop in (("all_18", full), ("both_plus_13", many), ("both", both)):
        keep = ~drop
        # Recompute paired comparisons, using the original, all-214 common effect.
        a = x["active"]
        obs = keep & valid
        g = guesses(x, forecast, 24, 0)
        results[label] = {
            "excluded": int((drop & valid).sum()),
            "n": int(obs.sum()),
            "active_gap": paired_ci(
                np.abs((r2 - g["equal"])[obs & a]) - np.abs((r2 - g["common"])[obs & a])
            ),
            "contrast": change(a[obs], x["a1c"][obs], r2[obs]),
            "followup": {
                s: followup(x, y[12][:, k], y[24][:, k], forecast, k, keep)
                for k, s in enumerate(visits.KINDS)
            },
            "learned": internal(x, r2, forecast, earlier=r1, keep=keep),
        }
    return results


def score(tab):
    x = sp.baseline(tab)
    sp.verify_lock(x)
    sel = sp.supported(x)
    q = sp.subset(x, sel)
    sc = sp.variants(q)
    all_y, missing, complete = visits.visits(tab)
    y = sp.subset(all_y, sel)
    y4 = y[24][:, 0]
    y3 = y[12][:, 0]
    pred = guesses(q, sc, 24, 0)
    a = q["active"]
    paired = {}
    for j, lab in enumerate(visits.KINDS):
        paired[lab] = followup(q, y[12][:, j], y[24][:, j], sc, j, np.ones_like(a))
    rpt = visits.repeats(tab)
    return {
        "source": sp.DOI,
        "sha256": sp.SHA,
        "precommit": "1df63ef3b82104851fccff998afce0a102556023",
        "audit": {
            "before_screen": {
                s: change(x["active"], x[s], all_y[24][:, k])
                for k, s in enumerate(visits.KINDS)
            },
            "missing": missing,
            "completed": int(complete.sum()),
            "completion_disagreement": int(
                (complete != np.isfinite(all_y[24][:, 0])).sum()
            ),
        },
        "primary": primary(y4[a], pred["equal"][a], pred["common"][a]),
        "visits": {
            str(w): {
                s: evaluate(q, y[w][:, k], sc, w, k) for k, s in enumerate(visits.KINDS)
            }
            for w in sp.WEEKS
        },
        "gradients": gradients(q, y4, sc["equal"][24][:, 0]),
        "paired": paired,
        "internal": internal(q, y4, sc),
        "both_visits": internal(q, y4, sc, earlier=y3),
        "post_hoc": {
            "same_18_all": int(rpt.all(axis=1).sum()),
            "same_two_all": int(rpt[:, :2].all(axis=1).sum()),
            "sensitivity": recheck(q, y, sc, rpt[sel]),
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    doc = score(sp.workbook(args.source))
    if args.write:
        FILE.write_text(
            json.dumps(doc, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
        )
    elif doc != json.loads(FILE.read_bytes()):
        raise SystemExit("SAFE-PAK summary differs from the frozen report")
    print(doc["primary"])
    print(doc["internal"])
    print(doc["gradients"])


if __name__ == "__main__":
    main()
