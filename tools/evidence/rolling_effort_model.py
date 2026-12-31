"""Regular-grid sensor models with no command, activity timestamp or personal ID as input."""

from __future__ import annotations

import numpy as np

if __package__:
    from . import effort_model as m
    from . import rolling_effort_data as d
else:
    import effort_model as m
    import rolling_effort_data as d

RULES = ("history", "emg", "motion", "fusion", "placebo")
DETECTORS = ("reference", "emg", "motion", "fusion")
SEEDS = (6601, 6602, 6603)
WEIGHTS = m.HERE / "rolling_effort_fit.json"
RESULT = m.HERE / "rolling_effort_results.json"


def design(history):
    if history.ndim != 3 or history.shape[1:] != (4, 5) or not m.d.positive(history):
        raise ValueError("Expected four positive 30 s bins")
    mean = history.mean(axis=1)
    trend = history[:, 2:].mean(axis=1) - history[:, :2].mean(axis=1)
    inputs = np.stack([mean - m.CENTER, history[:, 3] - mean, trend], axis=1)
    return mean[:, None], np.clip(inputs / m.SCALE, -4, 4).reshape(len(mean), 15)


def extra(ratios):
    if (
        ratios.ndim != 2
        or ratios.shape[1] != 12
        or not np.isfinite(ratios).all()
        or (abs(ratios) > 3).any()
    ):
        raise ValueError("Expected twelve bounded log ratios")
    return {"emg": ratios[:, :8], "motion": ratios[:, 8:], "fusion": ratios}


def forecast_matrices(x, current, placebo):
    prior, past = design(x)
    inputs = {"history": past}
    inputs.update({k: np.column_stack((past, v)) for k, v in extra(current).items()})
    if placebo is not None:
        inputs["placebo"] = np.column_stack((past, extra(placebo)["fusion"]))
    return prior, inputs


def logits(x, beta):
    b = np.asarray(beta)
    if x.ndim != 2 or b.shape != (1 + x.shape[1],):
        raise ValueError("Classifier shape")
    return b[0] + np.abs(x) @ b[1:]


def sigmoid(u):
    return np.exp(-np.logaddexp(0.0, -u))


def logistic(x, label, w):
    """Penalized Newton iteration. Preserve the unpenalized intercept."""
    z = np.column_stack((np.ones(len(x)), np.abs(x)))
    prevalence = np.average(label, weights=w)
    if not 0 < prevalence < 1:
        raise ValueError("Both event classes required")
    b = np.zeros(z.shape[1])
    b[0] = np.log(prevalence / (1 - prevalence))
    penalty = np.eye(len(b))
    penalty[0, 0] = 0.0

    def cost(beta):
        scores = z @ beta
        return (
            w @ (np.logaddexp(0, scores) - label * scores)
            + np.dot(beta[1:], beta[1:]) / 2
        )

    for _ in range(80):
        p = sigmoid(z @ b)
        g = z.T @ (w * (p - label)) + penalty @ b
        if np.max(abs(g)) < 1e-8:
            return b.tolist()
        h = (z.T * (w * p * (1 - p))) @ z + penalty
        step = np.linalg.solve(h, g)
        factor = 1.0
        here = cost(b)
        while cost(b - factor * step) > here + 1.0e-11:
            factor /= 2
            if factor < 1e-12:
                raise ValueError("Unstable detector")
        b -= factor * step
    raise ValueError("Detector failed to converge")


def fit(rows, *, network=True):
    w = m.d.weights(rows.person)
    prior, z = forecast_matrices(rows.history, rows.current, rows.placebo)
    residual = (rows.target - prior) / m.SCALE
    linear = {rule: m.ridge(features, residual, w) for rule, features in z.items()}
    classifiers = {
        rule: logistic(x, rows.event.astype(float), w)
        for rule, x in extra(rows.current).items()
    }
    freq = np.average(rows.event, weights=w)
    classifiers["reference"] = [float(np.log(freq / (1 - freq)))]
    nets = (
        [m.neural(z["fusion"], residual, w, seed, hidden=16) for seed in SEEDS]
        if network
        else []
    )
    return {"coefficients": linear, "net": nets, "detectors": classifiers}


def detect(fit, current):
    inputs = extra(current)
    inputs["reference"] = np.empty((len(current), 0))
    return {k: logits(x, fit["detectors"][k]) for k, x in inputs.items()}


def issue(fit, history, current, placebo=None):
    """Issue first. Clipping, error and classification labels live downstream."""
    prior, z = forecast_matrices(history, current, placebo)
    paths = {
        "mean": np.repeat(prior, 2, axis=1),
        "last": np.repeat(history[:, 3:], 2, axis=1),
    }
    paths.update({k: prior + m.adjust(x, fit["coefficients"][k]) for k, x in z.items()})
    if fit["net"]:
        paths["network"] = prior + m.network(z["fusion"], fit["net"])
    if not all(
        v.shape == (len(history), 2, 5) and np.isfinite(v).all() for v in paths.values()
    ):
        raise ValueError("Incorrect rolling forecast")
    return paths


def train(rows, held=None, *, network=True):
    if held is None:
        return fit(rows, network=network)
    if held not in rows.person:
        raise ValueError("Unknown participant")
    return fit(rows.select(rows.person != held), network=network)


def population(rows):
    fit = train(rows)
    del fit["coefficients"]["placebo"]
    return {
        "format": "hwm.rolling-effort.v1",
        "plan": d.PLAN,
        "source": m.d.raw.DOI,
        "channels": list(m.d.CHANNELS),
        "muscles": list(d.sensors.MUSCLES),
        "sites": list(d.sensors.SITES),
        "origin": 0,
        "issue": d.WIDTH,
        "sensor": [0, 15],
        "reference": [-60, 0],
        "history": [-120, -90, -60, -30, 0],
        "target": [60, 90, 120],
        "center": m.CENTER.tolist(),
        "scale": m.SCALE.tolist(),
        **fit,
    }
