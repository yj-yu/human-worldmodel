"""Complete a partially observed synthetic stroke record in fitted field order.

This is a retrospective research exercise. It does not infer a person's
actual missing findings. Unknown in the source is an observed code. A hidden
field is omitted altogether, including its missingness indicator.
"""

from __future__ import annotations

import numpy as np
from human_worldmodel.trials import generator, stroke
from human_worldmodel.trials import stroke_population as pop

ORDER = (0, 1, *pop.STEPS)
BLOCKS = {
    "age_sex": 2,
    "history": 8,
    "alertness": 9,
    "motor": 12,
    "other_deficits": 17,
    "scan": 18,
}


def prefix(x, block):
    """Project onto the requested prefix, leaving all unobserved cells unread."""
    if block not in BLOCKS:
        raise ValueError("Unknown prefix")
    return np.asarray(x)[:, ORDER[: BLOCKS[block]]].copy()


def complete(model, observed, u):
    """One completion per row. Input columns follow ORDER, outputs stroke.COLUMNS.

    Provide one independent uniform per original field index, using the same
    slots for a paired comparison of prefixes. Measured pressure and delay
    remain exact for prognosis. Their bins serve as conditioning values
    for the next field, matching how the enrollment generator was trained.
    """
    given = np.asarray(observed, dtype=float)
    u = np.asarray(u, dtype=float)
    if (
        given.ndim != 2
        or given.shape[1] not in BLOCKS.values()
        or not 0 < len(given) <= 1_000_000
        or u.shape != (len(given), len(ORDER))
        or not ((u >= 0) & (u < 1)).all()
    ):
        raise ValueError("Expected an observed prefix and uniforms in [0, 1)")
    if model.get("version") != stroke.VERSION:
        raise ValueError("Unexpected enrollment model version")
    n, keep = given.shape
    x = np.zeros_like(u)
    x[:, ORDER[:keep]] = given
    z = pop.roots(np.where(x[:, 0] < 0, 70, x[:, 0]), x[:, 1])
    for pos, (j, stage) in enumerate(zip(pop.STEPS, model["stages"], strict=True), 2):
        if stage["j"] != j:
            raise ValueError("Unexpected field order")
        v = x[:, j]
        if pos >= keep:
            levels = stage["levels"]
            v[:] = levels[-1]
            tail = np.ones(n)
            for value, beta in zip(levels[:-1], stage["coefficients"], strict=True):
                start = 1 - tail
                tail *= 1 - stroke.logistic(z @ beta)
                v[(u[:, j] >= start) & (u[:, j] < 1 - tail)] = value
        if pos + 1 < len(ORDER):
            z = pop.expand(z, pop.simplify(v, j), j)
    return stroke.check(x)


def sample(model, observed, draws=256, seed=pop.SEED):
    """Repeat a single prefix using the portable generator's uniform slots."""
    row = np.asarray(observed, dtype=float)
    if row.ndim != 1:
        raise ValueError("One observed prefix is required")
    u = generator.uniforms(seed, draws)[:, : len(ORDER)]
    return complete(model, np.repeat(row[None, :], draws, axis=0), u)


def losses(y, forecasts):
    """Paired Brier risks for one draw, a finite mean and the integrated mean.

    Results are per record. Subtract the finite Monte Carlo component from
    the empirical loss of the mean for an unbiased integrated-risk estimate
    with independent draws. Individual corrected terms may be negative.
    """
    p = np.asarray(forecasts, dtype=float)
    y = np.asarray(y)
    if (
        p.ndim != 2
        or p.shape[1] < 2
        or not len(p)
        or y.shape != (len(p),)
        or not np.isin(y, [0, 1]).all()
        or not ((p >= 0) & (p <= 1)).all()
    ):
        raise ValueError("Expected binary outcomes and at least two probabilities each")
    variance = p.var(axis=1, ddof=1)
    finite = (p.mean(axis=1) - y) ** 2
    single = ((p - y[:, None]) ** 2).mean(axis=1)
    return {
        "single": single,
        "finite": finite,
        "integrated": finite - variance / p.shape[1],
        "variance": variance,
    }
