# SPDX-License-Identifier: MIT
"""Independent bank draws for the frozen predictions in design-sampling-check.md.

Uses the original conditional logits, direct evaluation of the outcome
model and candidate comparisons in sampled banks. No report, event
probability or outcome label is used to choose or score a pair here.
"""

from __future__ import annotations

import numpy as np

SEED = 41729736
BANKS = 2048
DRAWS = 256
PROFILES = 256
LANGUAGE = 32
ABSENT = np.flatnonzero((np.arange(PROFILES) & LANGUAGE) == 0)
FLOORS = ("strict", "quarter", "close")


def grid():
    # The original record order, not the order of the fitted logits.
    x = np.zeros((3**10, 18))
    x[:, 8:] = np.indices((3,) * 10).reshape(10, -1).T
    flags = np.column_stack((x[:, 8] != 0, x[:, 9] == 2, x[:, 10:16] == 1))
    codes = flags @ (1 << np.arange(8))
    observed = (x[:, 9] != 0) & (x[:, 10:16] < 2).all(axis=1)
    return x, codes, observed


def evaluate(x, history, arms, fitted):
    from human_worldmodel.trials import stroke
    from human_worldmodel.trials import stroke_population as pop

    x[:, :8] = history
    risk = stroke.forward(fitted["outcomes"], x, *arms)[:, :3].sum(axis=1)
    mass = np.ones(len(x))
    z = pop.roots(np.where(x[:, 0] < 0, 70, x[:, 0]), x[:, 1])
    for j, stage in zip(pop.STEPS, fitted["enrollment"]["stages"], strict=True):
        if j != stage["j"]:
            raise ValueError("Invalid stage order")
        values = x[:, j]
        if j >= 8:
            if list(stage["levels"]) != [0, 1, 2] or len(stage["coefficients"]) != 2:
                raise ValueError("Invalid category order")
            left = np.ones_like(mass)
            chosen = np.zeros_like(mass)
            for level, beta in enumerate(stage["coefficients"]):
                prob = stroke.logistic(z @ beta)
                chosen += np.where(values == level, left * prob, 0)
                left *= 1 - prob
            mass *= np.where(values == 2, left, chosen)
        z = pop.expand(z, pop.simplify(values, j), j)
    if not (mass > 0).all() or not ((risk >= 0) & (risk <= 1)).all():
        raise ArithmeticError("Invalid model probabilities")
    return mass, risk


def limit(d):
    # Enumerate every pair, with an explicit strict bracket.
    a = -d[d < 0, None]
    b = d[d > 0]
    return np.max(np.minimum(a, b) / (a + b))


def events(delta, codes, complete):
    """Return an indicator at each floor, counting a bank at most once."""
    n = len(delta)
    tag = PROFILES * np.arange(n)[:, None] + codes

    def occupied(mask):
        where = tag[complete & mask]
        return np.bincount(where, minlength=n * PROFILES).reshape(n, PROFILES) > 0

    bracket = occupied(delta < 0) & occupied(delta > 0)
    yes = bracket[:, ABSENT] & bracket[:, ABSENT + LANGUAGE]
    best = np.zeros(n)
    for i, j in zip(*np.nonzero(yes), strict=True):
        group = ABSENT[j]
        lower = limit(delta[i, complete[i] & (codes[i] == group)])
        upper = limit(delta[i, complete[i] & (codes[i] == group + LANGUAGE)])
        best[i] = max(best[i], min(lower, upper))
    return np.column_stack((best > 0, best >= 0.25, best >= 0.45))


def sample(row, cdf):
    rng = np.random.Generator(np.random.PCG64(np.random.SeedSequence([SEED, row])))
    return np.searchsorted(cdf, rng.random((BANKS, DRAWS)), side="right")


def run(study):
    from tools.evidence import cohort_stroke_fit as fit

    import ist_pairs as ist

    x, arms, _, _, _, par = ist.prepared(study)
    states, codes, observed = grid()
    histogram = np.zeros((3, 2, 2), dtype=np.int64)
    residual = 0.0
    sums = np.zeros(6)
    for i, (history, assignment) in enumerate(zip(x[:, :8], arms, strict=True)):
        if i % 100 == 0:
            print("Checking sampled banks", i, len(x), flush=True)
        mass, risk = evaluate(states, history, assignment, par)
        target = mass @ risk
        cdf = np.cumsum(mass)
        residual = max(residual, abs(cdf[-1] - 1.0))
        if residual > 1e-10 or (np.diff(cdf) < 0).any():
            raise ArithmeticError("Invalid cumulative probability")
        # Normalize total probability to remove rounding in the cumulative sum.
        cdf /= cdf[-1]
        index = sample(i, cdf)
        draws = risk[index]
        flags = codes[index]
        present = observed[index]
        mean = draws.mean(axis=1)
        fixed = events(draws - target, flags, present)
        own = events(draws - mean[:, None], flags, present)
        for j in range(len(FLOORS)):
            joint = 2 * fixed[:, j] + own[:, j]
            histogram[j] += np.bincount(joint, minlength=4).reshape(2, 2)
        sums += [
            mass[observed].sum(),
            present.mean(),
            target,
            mean.mean(),
            abs(mean - target).mean(),
            ((mean - target) ** 2).mean(),
        ]
    total = len(x) * BANKS
    report = {
        "seed": SEED,
        "n": len(x),
        "banks_per_recipient": BANKS,
        "bank_size": DRAWS,
        "banks": total,
        "candidates": total * DRAWS,
        "max_cdf_error": residual,
        "means": dict(
            zip(
                (
                    "complete",
                    "sample_complete",
                    "target",
                    "sample_mean",
                    "absolute_error",
                    "squared_error",
                ),
                sums / len(x),
                strict=True,
            )
        ),
        "events": {},
    }
    for label, table in zip(FLOORS, histogram, strict=True):
        if table.sum() != total:
            raise ArithmeticError("Counting error")
        report["events"][label] = {
            "integrated": int(table[1].sum()),
            "empirical": int(table[:, 1].sum()),
            "both": int(table[1, 1]),
        }
    return fit.simplify(report, 12)
