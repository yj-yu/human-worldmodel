"""Frozen end point definitions and hospital-level error measures for IST."""

from __future__ import annotations

import numpy as np

from human_worldmodel.trials import stroke

B = 4000
SEED = 2301903
MINIMUM = 30
BANDS = ("18-59", "60-69", "70-79", "80+")
METHODS = ("constant", "demographic", "clinical", "direct", "interactions")


def auc(y, p):
    """Midrank AUC with tied forecasts."""
    y = np.asarray(y, dtype=bool)
    n = y.sum()
    if n == 0 or n == len(y):
        return None
    _, ix, counts = np.unique(p, return_inverse=True, return_counts=True)
    midranks = np.cumsum(counts) - (counts - 1) / 2
    return float((midranks[ix[y]].sum() - n * (n + 1) / 2) / (n * (len(y) - n)))


def calibration(y, p):
    """Fit log-odds calibration for reporting only. Never return predictions."""
    if np.ptp(p) < 1e-6 or np.ptp(y) == 0:
        return None
    t = np.log(p / (1 - p))
    z = np.column_stack([np.ones(len(t)), t])
    beta = np.array([0.0, 1.0])
    for _ in range(60):
        mu = stroke.logistic(z @ beta)
        h = (z.T * (mu * (1 - mu))) @ z
        if np.linalg.cond(h) > 1e10:
            return None
        step = np.linalg.solve(h, z.T @ (y - mu))
        beta += step
        if np.max(np.abs(step)) < 1e-10:
            return {"intercept": float(beta[0]), "slope": float(beta[1])}
    return None


def metrics(y, p):
    y = np.asarray(y, dtype=float)
    p = np.asarray(p, dtype=float)
    if y.ndim != 1 or y.shape != p.shape or len(y) == 0 or not np.isin(y, [0, 1]).all():
        raise ValueError("Aligned binary outcomes required")
    if not (np.isfinite(p) & (p > 0) & (p < 1)).all():
        raise ValueError("Finite predictions in (0,1)")
    return {
        "n": len(y),
        "events": int(y.sum()),
        "observed": float(y.mean()),
        "predicted": float(p.mean()),
        "brier": float(np.mean((y - p) ** 2)),
        "log_loss": float(-np.mean(y * np.log(p) + (1 - y) * np.log1p(-p))),
        "auc": auc(y, p),
        "calibration": calibration(y, p),
    }


def bootstrap(values, site, *, B=B, seed=SEED):
    """Resample entire held-out hospitals, preserving paired forecasts.

    The ratio is total loss / number of people within a replicate, not
    the unweighted mean of the hospital-level means. No model refits.
    """
    v = np.asarray(values, dtype=float)
    if v.ndim == 1:
        v = v[:, None]
    if v.ndim != 2 or not np.isfinite(v).all() or len(v) != len(site) or len(v) == 0:
        raise ValueError("Expected finite losses and aligned site labels")
    _, ix, n = np.unique(site, return_inverse=True, return_counts=True)
    total = np.column_stack(
        [np.bincount(ix, weights=col, minlength=len(n)) for col in v.T]
    )
    groups = len(n)
    rng = np.random.default_rng(seed)
    draws = rng.integers(groups, size=(B, groups))
    counts = np.array([np.bincount(row, minlength=groups) for row in draws])
    result = counts @ total / (counts @ n)[:, None]
    lo, hi = np.quantile(result, [0.025, 0.975], axis=0)
    return [
        {"mean": float(y), "low": float(a), "high": float(b)}
        for y, a, b in zip(v.mean(axis=0), lo, hi, strict=True)
    ]


def missing(y, p, q):
    """Worst-case bounds on Brier(p)-Brier(q) for unknown binary labels."""
    if not np.isin(y, [-1, 0, 1]).all():
        raise ValueError("Missing must be -1")
    mask = y < 0
    known = (y[~mask] - p[~mask]) ** 2 - (y[~mask] - q[~mask]) ** 2
    zero = p[mask] ** 2 - q[mask] ** 2
    one = (1 - p[mask]) ** 2 - (1 - q[mask]) ** 2
    return {
        "missing": int(mask.sum()),
        "low": float((known.sum() + np.minimum(zero, one).sum()) / len(y)),
        "high": float((known.sum() + np.maximum(zero, one).sum()) / len(y)),
    }


def groups(x):
    age = x[:, 0]
    yield "all", np.ones(len(x), bool)
    for j, k in enumerate(("male", "female")):
        yield k, x[:, 1] == j
    for k, (a, b) in zip(BANDS, [(18, 60), (60, 70), (70, 80), (80, 111)], strict=True):
        age_group = (age >= a) & (age < b)
        yield k, age_group
        for j, s in enumerate(("male", "female")):
            yield k + "/" + s, age_group & (x[:, 1] == j)
    for j, k in enumerate(("alert", "drowsy", "unconscious")):
        yield k, x[:, 8] == j
    for j, k in enumerate(("no_af", "af")):
        yield k, x[:, 7] == j
    yield "arm_leg", (x[:, 11] == 1) & (x[:, 12] == 1)
    yield "motor_clear", (x[:, 11] == 0) & (x[:, 12] == 0)


def reduce(y, p, q):
    # All descriptive cross-tabs require at least 30 people.
    m = metrics(y, p)
    return {
        **{k: m[k] for k in ("n", "observed", "predicted", "brier", "auc")},
        "bias": m["predicted"] - m["observed"],
        "base_brier": float(np.mean((y - q) ** 2)),
    }


def aspirin(y, a, forecast, site, constant):
    """Contrast calibration with a shared nuisance predictor.

    Only factual outcomes enter the loss. Half is the design fraction.
    The randomization used balancing, so the residual score and
    hospital bootstrap are diagnostics, not an exact permutation test.
    """
    risk = forecast["direct_center"]
    d = forecast["direct_difference"]
    interaction = forecast["interactions_difference"]
    observed = 2 * (2 * a - 1) * (y - risk)

    def loss(value):
        return ((y - risk) - (a - 0.5) * value) ** 2

    zero = loss(0.0)
    constant_loss = loss(constant)
    shared = loss(d)
    changes = loss(interaction)
    names = (
        "balanced_rd",
        "interaction_minus_main",
        "interaction_minus_constant",
        "main_minus_constant",
        "constant_minus_zero",
    )
    c = bootstrap(
        np.column_stack(
            [
                observed,
                changes - shared,
                changes - constant_loss,
                shared - constant_loss,
                constant_loss - zero,
            ]
        ),
        site,
    )

    def block(ix):
        cells = [ix & (a == t) for t in (0, 1)]
        if min(m.sum() for m in cells) < MINIMUM:
            return None
        return {
            "n": int(ix.sum()),
            "allocated": [int(m.sum()) for m in cells],
            "observed": [float(y[m].mean()) for m in cells],
            "crude_rd": float(y[cells[1]].mean() - y[cells[0]].mean()),
            "balanced_rd": bootstrap(observed[ix], site[ix])[0],
            "predicted_main_rd": float(d[ix].mean()),
            "predicted_interaction_rd": float(interaction[ix].mean()),
        }

    def quartiles(key):
        # Quantile edges depend only on frozen forecasts. Tied scores
        # are kept together, without splitting them by later outcomes.
        cut = np.quantile(key, [0.25, 0.5, 0.75])
        group = np.searchsorted(cut, key, side="left")
        return [block(group == j) for j in range(4)]

    return {
        "paired": dict(zip(names, c, strict=True)),
        "all": block(np.ones(len(y), bool)),
        "constant": constant,
        "r_loss": {
            k: float(v.mean())
            for k, v in zip(
                ("zero", "constant", "main", "interactions"),
                (zero, constant_loss, shared, changes),
                strict=True,
            )
        },
        "by_risk": quartiles(risk),
        "by_interaction": quartiles(interaction),
    }


def evaluate(x, arms, site, response, out, constant):
    """Evaluate one frozen, hospital-held set without fitting to its labels."""
    stroke.stages(response, separate_endpoints=True)
    final = response["final"]
    complete = final > 0
    binary = np.where(complete, (final <= 2).astype(int), -1)
    y = binary[complete]
    known = site[complete]
    pred = {k: v[complete] for k, v in out.items()}
    methods = {k: metrics(y, pred[k]) for k in METHODS}
    changes = [
        ("clinical", "demographic"),
        ("clinical", "constant"),
        ("clinical", "direct"),
        ("interactions", "direct"),
        ("direct", "demographic"),
    ]
    loss = {k: (y - pred[k]) ** 2 for k in METHODS}
    diffs = {"-".join(pair): loss[pair[0]] - loss[pair[1]] for pair in changes}
    paired = dict(
        zip(diffs, bootstrap(np.column_stack(list(diffs.values())), known), strict=True)
    )
    margins = missing(binary, out["clinical"], out["demographic"])
    blocks = {
        k: reduce(y[ix], pred["clinical"][ix], pred["demographic"][ix])
        for k, ix in groups(x[complete])
        if ix.sum() >= MINIMUM
    }
    decile = np.minimum(9, (pred["clinical"] * 10).astype(int))
    bins = {
        str(j): reduce(y[ix], pred["clinical"][ix], pred["demographic"][ix])
        for j in range(10)
        if (ix := decile == j).sum() >= MINIMUM
    }
    # Six-month state probabilities collapse both mortality branches.
    actual = final[complete]
    status = pred["states"]
    four = np.column_stack([status[:, :2].sum(axis=1), status[:, 2:]])
    each = np.eye(4)[actual - 1]
    states = {
        "observed": each.mean(axis=0).tolist(),
        "predicted": four.mean(axis=0).tolist(),
        "brier_sum": float(np.mean(np.sum((each - four) ** 2, axis=1))),
        "log_loss": float(-np.mean(np.log(four[np.arange(len(actual)), actual - 1]))),
    }
    endpoint = {"death": metrics(actual == 1, pred["death"])}
    for name in ("early", *stroke.EVENTS):
        a = response[name]
        ix = a >= 0
        key = "day14" if name == "early" else name
        endpoint[key] = metrics(a[ix], out[key][ix])
    survived = response["early"][complete] == 0
    before = pred["clinical"][survived]
    after = pred["given_survival"][survived, :3].sum(axis=1)
    ys = y[survived]
    landmark = {
        "before": metrics(ys, before),
        "after": metrics(ys, after),
        "paired": bootstrap((ys - after) ** 2 - (ys - before) ** 2, known[survived])[0],
    }
    return {
        "all": len(x),
        "hospitals": len(np.unique(site)),
        "complete": len(y),
        "models": methods,
        "brier_difference": paired,
        "missing_bounds": margins,
        "groups": blocks,
        "calibration": bins,
        "other": endpoint,
        "status": states,
        "survivors": landmark,
        "aspirin": aspirin(y, arms[complete, 0], pred, known, constant),
    }
