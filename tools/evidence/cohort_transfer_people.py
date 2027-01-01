"""Generate trial-matched synthetic profiles from baseline summaries alone."""

from __future__ import annotations

import numpy as np

from human_worldmodel.trials import margins, transfer, transport
from human_worldmodel.trials import response as r

from . import cohort_transfer_source as src

N = 32768
SEED = 124528
JAPAN = ("jp10", "jp25")


def limits(key):
    if key not in src.KEYS:
        raise ValueError("Unknown study")
    bounds = {**r.LIMITS, "height": (130, 208)}
    if key == "fdc":
        bounds.update(egfr=(45, 135), bmi=(18.5, 48))
    if key == "italy":
        bounds.update(a1c=(6.51, 10.5))
    if key == "early":
        bounds.update(age=(20, 65), bmi=(24, 48), a1c=(7, 9))
    if key in JAPAN:
        bounds.update(bmi=(18, 40), a1c=(7, 10), egfr=(45, 135))
    return bounds


def bands(key, b):
    if key == "fdc":
        return {"bmi": ([24, 28], b["bmi"])}
    if key == "italy":
        return {"egfr": ([60], [b["kidney"], b["n"] - b["kidney"]])}
    if key == "early":
        return {"bmi": ([28], b["bmi"])}
    if key in JAPAN:
        # Duration is a whole year and the first bin includes year 5.
        return {
            k: (cuts, b[k])
            for k, cuts in {
                "age": [50, 65],
                "duration": [6, 11],
                "bmi": [25, 30],
                "a1c": [8, 9],
            }.items()
        }
    raise ValueError("Unknown study")


def draws(key, b, *, n=N, seed=SEED, independent=False, uniform=False):
    """Rounded quantiles define bin proportions, not measurements."""
    ranges = limits(key)
    splits = bands(key, b)

    def grid(k, step):
        low, high = ranges[k]
        return np.linspace(low, high, 1 + round((high - low) / step))

    def fit(k, step):
        mean, sd = b["moments"].get(k, (None, None))
        below = ()
        if k in splits:
            cuts, counts = splits[k]
            below = list(zip(cuts, np.cumsum(counts)[:-1] / sum(counts), strict=True))
        return transport.fit(grid(k, step), mean=mean, sd=sd, n=b["n"], below=below)

    if key == "fdc":
        q = b["quartiles"]
        ages = transport.quartiles(grid("age", 1), q["age"], uniform=uniform)
        laws = {
            "bmi": fit("bmi", 0.05),
            "height": fit("height", 0.1),
            "a1c": transport.quartiles(grid("a1c", 0.01), q["a1c"], uniform=uniform),
            "egfr": fit("egfr", 0.1),
            "fpg": transport.quartiles(
                grid("fpg", 0.1), np.array(q["fpg_mmol"]) * r.MM, uniform=uniform
            ),
        }
    else:
        ages = fit("age", 1)
        laws = {
            k: fit(k, step)
            for k, step in (("a1c", 0.01), ("bmi", 0.05), ("egfr", 0.1), ("fpg", 0.1))
            if k in b["moments"]
        }
    pop = transport.cohort(
        n,
        seed=seed,
        ages=ages,
        laws=laws,
        female_share=b["female"] / b["n"],
        independent=independent,
    )
    if key == "early":
        pop["duration"] = np.full(n, 0.5)
    if key == "fdc":
        years = transport.quartiles(
            grid("duration", 0.05), b["quartiles"]["duration"], uniform=uniform
        )
        pop["duration"] = years.transport(pop["duration"])
    valid = pop["duration"] <= pop["age"] - 20
    return {k: v[valid] for k, v in pop.items()}


def constraints(key, q, b):
    n = b["n"]
    cols = {"female": q["female"] - b["female"] / n}
    for k, (mean, sd) in b["moments"].items():
        centered = q[k] - mean
        cols[k] = centered
        cols[k + "_spread"] = centered**2 - sd**2 * (n - 1) / n
    for k, (cuts, counts) in bands(key, b).items():
        for i, c in enumerate(cuts):
            cols[f"{k}_cdf{i}"] = (q[k] < c) - sum(counts[: i + 1]) / sum(counts)
    for k, cuts in b.get("quartiles", {}).items():
        x = q["fpg"] / r.MM if k == "fpg_mmol" else q[k]
        for i, c in enumerate(cuts):
            cols[f"{k}_q{i + 1}"] = (x < c) - (i + 1) / 4
    return cols


def population(key, b, **flags):
    q = draws(key, b, **flags)
    c = constraints(key, q, b)
    x = np.column_stack(list(c.values()))
    bal = margins.fit(x)
    w = bal.weights
    check = {
        "drawn": flags.get("n", N),
        "kept": len(w),
        "equalities": len(c),
        "max_error": float(np.max(np.abs(w @ x))),
        "ess": float(1 / (w @ w)),
        "largest": float(w.max()),
        "in_range": float(w @ transfer.within(q)),
        "means": {
            k: float(w @ q[k])
            for k in (
                "age",
                "duration",
                "bmi",
                "height",
                "weight",
                "female",
                "a1c",
                "egfr",
                "fpg",
            )
        },
    }
    return q, bal, check


def cells(q):
    """Disjoint strata within each partition, including unpublished cells."""
    return {
        "sex": {"female": q["female"], "male": ~q["female"]},
        "age": {"younger": q["age"] < 60, "older": q["age"] >= 60},
        "baseline": {"lower": q["a1c"] < 8.5, "higher": q["a1c"] >= 8.5},
        "bmi": {
            "normal": q["bmi"] < 24,
            "overweight": (q["bmi"] >= 24) & (q["bmi"] < 28),
            "obesity": q["bmi"] >= 28,
        },
    }
