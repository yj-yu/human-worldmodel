"""Frozen, person-level scoring rules for the Chicago mHealth experiment.

Intervals describe sampling variability conditional on one trial and the
declared algorithms. All first-period fits for primary intervals are
refitted within randomized-sequence-stratified bootstrap draws.
"""

from __future__ import annotations

import numpy as np

from human_worldmodel.trials import landmark as lm

MIN_CELL = 15
B = 5000
SEED = 2990299
COMPARISONS = (
    ("update", "entry"),
    ("update", "latest"),
    ("update", "two_labs"),
    ("entry", "start_fit"),
    ("context", "update"),
    ("two_labs", "latest"),
)
SCORED = (
    "start",
    "arm_change",
    "start_fit",
    "entry",
    "latest",
    "two_labs",
    "update",
    "context",
)


def r(x):
    return round(float(x), 7)


def groups(x):
    e = x["latino"]
    f = x["female"]
    a = x["age"] >= 60
    gender = (("female", f), ("male", ~f))
    age = (("age_ge60", a), ("age_lt60", ~a))
    ethnicity = (("latino_hispanic", e), ("african_american", ~e))
    return {
        "latino_hispanic": e,
        "african_american": ~e,
        "female": f,
        "male": ~f,
        "age_ge60": a,
        "age_lt60": ~a,
        "program_first": x["first"],
        "usual_first": ~x["first"],
        **{
            k + "_" + name: m & flag
            for k, m in ethnicity
            for name, flag in (*gender, *age)
        },
        **{k + "_" + name: m & flag for k, m in gender for name, flag in age},
        **{
            k + "_" + name + "_" + band: m & flag & condition
            for k, m in ethnicity
            for name, flag in gender
            for band, condition in age
        },
    }


def _weights(g, n):
    """Sample participant indices within each enrollment sequence."""
    rng = np.random.Generator(np.random.PCG64(SEED))
    counts = np.zeros((n, len(g)))
    for m in (g, ~g):
        narm = int(m.sum())
        counts[:, m] = rng.multinomial(narm, np.full(narm, 1 / narm), size=n)
    return counts


def _ci(v, est):
    lo, hi = np.quantile(v, [0.025, 0.975])
    return {"difference": r(est), "low": r(lo), "high": r(hi)}


def intervals(x, first, test, y, f, *, draws=B):
    """Refit and delete the whole test identity in every weighted sample."""
    m = test.available & np.isfinite(y)
    masks = {
        "all": m,
        **{
            name: mask & m
            for name, mask in groups(x).items()
            if (mask & m).sum() >= MIN_CELL
        },
    }
    key = "update-entry"
    summaries = {name: {key: []} for name in masks}
    for a, b in COMPARISONS[1:]:
        summaries["all"][a + "-" + b] = []
    weights = _weights(x["first"], draws)
    for start in range(0, draws, 32):
        w = weights[start : start + 32]
        err = {
            name: np.abs(lm.leave_person_out(first, x["h12"], test, name, w) - y)
            for name in lm.FEATURES
        }
        err["latest"] = np.abs(y - test.mid)[None, :]
        for name, rows in summaries.items():
            ok = masks[name]
            u = w[:, ok]
            freq = u.sum(axis=1)
            if np.any(freq == 0):
                raise ValueError("Empty bootstrap group")
            for pair, values in rows.items():
                a, b = pair.split("-")
                values.extend(((err[a] - err[b])[:, ok] * u).sum(axis=1) / freq)

    def raw(mask, pair):
        a, b = pair.split("-")
        return (np.abs(f[a] - y) - np.abs(f[b] - y))[mask].mean()

    summary = {
        name: {pair: _ci(v, raw(masks[name], pair)) for pair, v in pairs.items()}
        for name, pairs in summaries.items()
    }
    gaps = {}
    for a, b in (
        ("latino_hispanic", "african_american"),
        ("female", "male"),
        ("age_ge60", "age_lt60"),
        ("program_first", "usual_first"),
    ):
        if a in summaries and b in summaries:
            diff = np.asarray(summaries[a][key]) - summaries[b][key]
            gaps[a + "-" + b] = _ci(diff, raw(masks[a], key) - raw(masks[b], key))
    return summary, gaps


def errors(y, pred):
    if len(y) < MIN_CELL or len(y) != len(pred) or not np.all(np.isfinite(y + pred)):
        raise ValueError("Small group or mismatched measurements")
    e = pred - y
    return {
        "mean": r(pred.mean()),
        "mae": r(np.abs(e).mean()),
        "rmse": r(np.sqrt((e**2).mean())),
        "bias": r(e.mean()),
        "within_05": r((np.abs(e) <= 0.5 + 1.0e-10).mean()),
    }


def _summarize(y, f, radius, sel):
    if sel.sum() < MIN_CELL:
        return None
    return {
        "n": int(sel.sum()),
        "observed_mean": r(y[sel].mean()),
        "models": {name: errors(y[sel], f[name][sel]) for name in SCORED},
        "coverage": r((np.abs(f["update"] - y)[sel] <= radius[sel]).mean()),
        "mean_radius": r(radius[sel].mean()),
    }


def evaluate(x, year, *, draws=B):
    first = lm.period(x, 1)
    test = lm.period(x, year)
    endpoint = x[f"h{year * 12}"]
    y = lm.labs(endpoint)
    f = lm.forecasts(first, x["h12"], test)
    radius = lm.radius(first, x["h12"])
    main = test.available & np.isfinite(y)
    if main.sum() < MIN_CELL:
        raise ValueError("Too few complete periods")
    primary = _summarize(y, f, radius, main)
    ci, gaps = intervals(x, first, test, y, f, draws=draws)
    primary["mae_differences"] = ci["all"]
    cohort = {"all": np.ones_like(main), **groups(x)}
    by = {}
    for name, group in cohort.items():
        if name == "all" or group.sum() < MIN_CELL:
            continue
        paired = main & group
        piece = _summarize(y, f, radius, paired)
        if piece is None:
            continue
        by[name] = {
            "baseline_n": int(group.sum()),
            "complete": int(paired.sum()),
            "entry_mae": piece["models"]["entry"]["mae"],
            "update_mae": piece["models"]["update"]["mae"],
            "latest_mae": piece["models"]["latest"]["mae"],
            "update_bias": piece["models"]["update"]["bias"],
            "coverage": piece["coverage"],
            "update_minus_entry": ci[name]["update-entry"],
        }
    available = {}
    known = np.isfinite(test.start) & np.isfinite(y)
    for key, m in (
        ("all_pairs", known),
        ("missing_midpoint", known & ~np.isfinite(test.mid)),
    ):
        if m.sum() >= MIN_CELL:
            available[key] = {
                "n": int(m.sum()),
                "entry": errors(y[m], f["entry_available"][m]),
                "fallback": errors(y[m], f["fallback"][m]),
            }
    contrasts = {}
    for key, vec in {"observed": y, **{name: f[name] for name in SCORED}}.items():
        delta = vec - test.start
        a = main & test.program
        b = main & ~test.program
        if min(a.sum(), b.sum()) < MIN_CELL:
            continue
        contrasts[key] = r(delta[a].mean() - delta[b].mean())
    return {
        "n": len(y),
        "valid_start": int(np.isfinite(test.start).sum()),
        "valid_midpoint": int(np.isfinite(test.mid).sum()),
        "valid_end": int(np.isfinite(y).sum()),
        "end_invalid": int((np.isnan(y) & np.isfinite(endpoint)).sum()),
        "year": year,
        "complete": primary,
        "availability": available,
        "strata": by,
        "change_contrast": contrasts,
        "incremental_error_gaps": gaps,
    }
