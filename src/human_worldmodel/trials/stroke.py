"""Research model of *recorded* outcomes in the International Stroke Trial.

A discrete two-visit probability tree, never a treatment or dosing rule.
Marginal event models are separate from the mutually exclusive status
states. No race, country, hospital, study prediction or follow-up field
is a predictor. Coefficients describe a historical study population.
"""

from __future__ import annotations

import numpy as np

COLUMNS = (
    "age",
    "female",
    "sbp",
    "delay",
    "waking",
    "aspirin_before",
    "heparin_before",
    "af",
    "alert",
    "scan",
    "face",
    "arm",
    "leg",
    "language",
    "visual_field",
    "spatial",
    "posterior",
    "other",
)
STATES = ("dead14", "later_death", "dependent", "incomplete", "recovered")
STAGES = ("early", "later", "dependence", "recovery")
EVENTS = ("ischaemic", "cerebral_bleed", "other_major_bleed")
METHODS = ("demographic", "clinical")
RIDGE = 4.0
MODERATION = 160.0
VERSION = 1


def check(x):
    a = np.asarray(x, dtype=float)
    if (
        a.ndim != 2
        or a.shape[1] != len(COLUMNS)
        or not 0 < len(a) <= 1000000
        or not np.isfinite(a).all()
    ):
        raise ValueError("Need a valid baseline matrix")
    for j, lo, hi in [(0, 18, 110), (2, 40, 320), (3, 0, 48)]:
        v = a[:, j]
        if not (((v >= lo) & (v <= hi)) | (v == -1)).all():
            raise ValueError(COLUMNS[j])
    if not np.isin(a[:, 1], [0, 1]).all() or not np.isin(a[:, 4:8], [-1, 0, 1]).all():
        raise ValueError("Invalid categorical input")
    if (
        not np.isin(a[:, 8:10], [-1, 0, 1, 2]).all()
        or not np.isin(a[:, 10:], [0, 1, 2]).all()
    ):
        raise ValueError("Invalid presentation")
    return a


def features(x, method="clinical"):
    """Encode fixed, pretreatment fields. Missing continuous values use
    the centering value, with a separate indicator for missingness."""
    x = check(x)
    age, female, sbp, delay, waking, asp, hep, af, alert, scan = x[:, :10].T

    def scaled(v, c, s):
        return np.where(v < 0, 0, (v - c) / s)

    years = scaled(age, 70, 10)
    sex = female - 0.5
    data = [np.ones(len(x)), years, years**2 / 2, age < 0, sex, sex * years]
    if method == "demographic":
        return np.column_stack(data)
    if method != "clinical":
        raise ValueError("Unknown state model")
    pressure = scaled(sbp, 160, 30)
    data.extend([pressure, pressure**2 / 2, sbp < 0, scaled(delay, 24, 12), delay < 0])
    for v in [waking, asp, hep, af]:
        data.extend([v == 1, v < 0])
    data.extend([alert == 1, alert == 2, alert < 0, scan == 1, scan == 2, scan < 0])
    for v in x[:, 10:].T:
        data.extend([v == 1, v == 2])
    # Old age and impaired consciousness, and a pair of motor deficits.
    data.extend(
        [years * (alert == 1), years * (alert == 2), (x[:, 11] == 1) & (x[:, 12] == 1)]
    )
    return np.column_stack(data)


def design(f, aspirin, heparin, *, vary=False):
    a, h = np.broadcast_arrays(
        np.asarray(aspirin, dtype=float), np.asarray(heparin, dtype=float)
    )
    if (
        a.ndim > 1
        or a.size not in (1, len(f))
        or not np.isin(a, [0, 1]).all()
        or not np.isin(h, [0, 1, 2]).all()
    ):
        raise ValueError("Invalid randomization")
    az = np.broadcast_to(a - 0.5, (len(f),))
    hz = np.broadcast_to(h, (len(f),))
    z = np.column_stack([f, az, (hz == 1) - 0.25, (hz == 2) - 0.25])
    if vary:
        z = np.column_stack([z, az[:, None] * f[:, 1:]])
    return z


def logistic(z):
    return np.exp(-np.logaddexp(0.0, -np.asarray(z, dtype=float)))


def fit(z, y, extra=0):
    """Damped Newton solution of summed Bernoulli loss plus L2 penalty."""
    z = np.asarray(z, dtype=float)
    y = np.asarray(y, dtype=float)
    if (
        z.ndim != 2
        or y.shape != (len(z),)
        or not np.isfinite(z).all()
        or not 0 <= extra < z.shape[1]
    ):
        raise ValueError("Bad fit inputs")
    if not np.isin(y, [0, 1]).all() or not 0 < y.sum() < len(y):
        raise ValueError("Two observed classes required")
    penalty = np.full(z.shape[1], RIDGE)
    penalty[0] = 0
    if extra:
        penalty[-extra:] = MODERATION

    def loss(b):
        w = z @ b
        return (np.logaddexp(0.0, w) - y * w).sum() + 0.5 * np.dot(penalty * b, b)

    beta = np.zeros(z.shape[1])
    beta[0] = np.log(y.sum() / (len(y) - y.sum()))
    for _ in range(70):
        p = logistic(z @ beta)
        gradient = z.T @ (p - y) + penalty * beta
        hess = (z.T * (p * (1 - p))) @ z + np.diag(penalty)
        step = np.linalg.solve(hess, gradient)
        if np.max(np.abs(step)) < 1e-10:
            return beta
        current = loss(beta)
        t = 1.0
        while loss(beta - t * step) > current + 1e-10:
            t *= 0.5
            if t < 2**-18:
                raise ArithmeticError("Line search failed")
        beta -= t * step
    raise ArithmeticError("Ridge logistic fit did not converge")


def stages(y, *, separate_endpoints=False):
    """Derive the four conditional response labels and risk sets.

    Outcome 1 death, 2 dependent, 3 independent without full recovery,
    4 recovered, negative for unknown. Day 14 status coded 0, 1, -1.

    Only after checking a visit conflict, separate_endpoints retains the
    recorded visit-specific labels. Entry to the later-death stage still
    requires an explicit record of survival at day 14.
    """
    early, final = (np.asarray(y[k]) for k in ("early", "final"))
    if (
        not np.isin(early, [-1, 0, 1]).all()
        or not np.isin(final, [-1, 1, 2, 3, 4]).all()
    ):
        raise ValueError("Invalid follow-up status")
    if early.ndim != 1 or early.shape != final.shape:
        raise ValueError("Status shape")
    if not separate_endpoints and ((early == 1) & (final > 1)).any():
        raise ValueError("Inconsistent survival")
    return {
        "early": (early >= 0, early == 1),
        "later": ((early == 0) & (final > 0), final == 1),
        "dependence": (final > 1, final == 2),
        "recovery": (final >= 3, final == 4),
    }


def learn(x, aspirin, heparin, y, *, separate_endpoints=False):
    risk = stages(y, separate_endpoints=separate_endpoints)
    complete = y["final"] > 0
    adverse = y["final"] <= 2
    out = {"version": VERSION}
    for method in METHODS:
        f = features(x, method)
        z = design(f, aspirin, heparin)
        if len(z) != len(complete):
            raise ValueError("Rows do not match")
        out[method] = {k: fit(z[ix], label[ix]) for k, (ix, label) in risk.items()}
    out["constant"] = float(adverse[complete].mean())
    out["direct"] = fit(z[complete], adverse[complete])
    augmented = design(f, aspirin, heparin, vary=True)
    out["interactions"] = fit(augmented[complete], adverse[complete], f.shape[1] - 1)
    out["events"] = {}
    for k in EVENTS:
        val = np.asarray(y[k])
        if val.shape != complete.shape or not np.isin(val, [-1, 0, 1]).all():
            raise ValueError("Invalid event coding")
        obs = val >= 0
        out["events"][k] = fit(z[obs], val[obs])
    return out


def probabilities(q, *, alive14=False):
    """Five mutually exclusive probabilities at baseline or in survivors."""
    early, late, dep, rec = np.asarray(q, dtype=float).T
    if not np.isfinite(q).all() or np.min(q) < 0 or np.max(q) > 1:
        raise ValueError("Stage probabilities outside [0,1]")
    if alive14:
        early = np.zeros_like(early)
    survival = (1 - early) * (1 - late)
    return np.column_stack(
        [
            early,
            (1 - early) * late,
            survival * dep,
            survival * (1 - dep) * (1 - rec),
            survival * (1 - dep) * rec,
        ]
    )


def forward(model, x, aspirin, heparin, method="clinical", *, alive14=False):
    if model.get("version") != VERSION:
        raise ValueError("Incompatible study model")
    z = design(features(x, method), aspirin, heparin)
    prob = logistic(z @ np.asarray([model[method][k] for k in STAGES]).T)
    return probabilities(prob, alive14=alive14)


def outcomes(model, x, aspirin, heparin):
    state = forward(model, x, aspirin, heparin)
    simple = forward(model, x, aspirin, heparin, "demographic")
    alive = forward(model, x, aspirin, heparin, alive14=True)
    f = features(x)
    z = design(f, aspirin, heparin)
    out = {
        "states": state,
        "given_survival": alive,
        "clinical": state[:, :3].sum(axis=1),
        "demographic": simple[:, :3].sum(axis=1),
        "constant": np.full(len(f), model["constant"]),
        "day14": state[:, 0],
        "death": state[:, :2].sum(axis=1),
    }
    for k in EVENTS:
        out[k] = logistic(z @ model["events"][k])
    for k in ["direct", "interactions"]:

        def prob(a, k=k):
            return logistic(design(f, a, heparin, vary=k == "interactions") @ model[k])

        out[k] = prob(aspirin)
        p1, p0 = prob(1), prob(0)
        out[k + "_center"] = (p1 + p0) / 2
        out[k + "_difference"] = p1 - p0
    return out
