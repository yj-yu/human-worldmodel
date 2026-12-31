"""Change detectors fitted only to earlier five-second sensor summaries."""

from __future__ import annotations

import numpy as np

if __package__:
    from . import effort_onset_data as d
    from . import rolling_effort_model as old
else:
    import effort_onset_data as d
    import rolling_effort_model as old

SEEDS = (6701, 6702, 6703)
VIEWS = ("waist", "emg", "motion", "both")
METHODS = (*VIEWS, "network")
PATH = old.WEIGHTS.with_name("effort_onset_fit.json")
RESULT = PATH.with_name("effort_onset_results.json")


def contrasts(series):
    """Six or nine candidate boundaries, four tracks for each group."""
    n, steps, width = series.shape
    if steps not in d.STEPS.values() or width not in (1, 4, 8):
        raise ValueError("Sensor group")
    tracks = []
    for j in range(3, steps):
        slow = series[:, j : j + 3].mean(axis=1) - series[:, j - 3 : j].mean(axis=1)
        fast = series[:, j] - series[:, j - 1]
        values = []
        for x in (slow, fast):
            values.append(abs(x).mean(axis=1))
            if width > 1:
                values.append(abs(x.mean(axis=1)))
        tracks.append(np.log1p(10 * np.column_stack(values)))
    q = np.stack(tracks, axis=1)
    peak = q[:, 3:6].max(axis=1)
    z = [q.reshape(n, -1), peak, peak - q[:, :3].max(axis=1)]
    if steps == d.STEPS["later"]:
        z.append(peak - q[:, 6:].max(axis=1))
    return np.column_stack(z)


def inputs(series, mode):
    if (
        mode not in d.MODES
        or series.ndim != 3
        or not len(series)
        or series.shape[1:] != (d.STEPS[mode], 12)
    ):
        raise ValueError("Wrong sequence length for deadline")
    if not np.isfinite(series).all() or (abs(series) > 3).any():
        raise ValueError("Invalid log ratios")
    signals = {
        "waist": contrasts(series[:, :, 8:9]),
        "emg": contrasts(series[:, :, :8]),
        "motion": contrasts(series[:, :, 8:]),
    }
    signals["both"] = np.column_stack((signals["emg"], signals["motion"]))
    return signals


def standardize(x, params):
    return np.clip((x - params["center"]) / params["scale"], -5, 5)


def logit(y, w):
    p = np.average(y, weights=w)
    if not 0 < p < 1:
        raise ValueError("Missing class")
    return np.log(p / (1 - p))


def logistic(x, y, w):
    """Newton steps on the weighted negative log likelihood. Signed x."""
    z = np.column_stack((np.ones(len(x)), x))
    b = np.zeros(z.shape[1])
    b[0] = logit(y, w)
    reg = np.eye(len(b)) * 16
    reg[0, 0] = 0

    def loss(beta):
        u = z @ beta
        return w @ (np.logaddexp(0, u) - y * u) + 8 * np.sum(beta[1:] ** 2)

    for _ in range(80):
        p = old.sigmoid(z @ b)
        g = z.T @ (w * (p - y)) + reg @ b
        if abs(g).max() < 1e-8:
            return b.tolist()
        h = (z.T * (w * p * (1 - p))) @ z + reg
        step = np.linalg.solve(h, g)
        start = loss(b)
        for scale in range(40):
            candidate = b - step * 0.5**scale
            if loss(candidate) <= start + 1e-11:
                b = candidate
                break
        else:
            raise ValueError("Line search")
    raise ValueError("No convergence")


def start_network(width, intercept, seed):
    rng = np.random.Generator(np.random.PCG64(seed))
    return [
        rng.normal(0, 1 / np.sqrt(width), size=(width, 12)),
        np.zeros(12),
        rng.normal(0, 0.1, size=12),
        np.array([intercept]),
    ]


def hidden(x, params):
    a, b, v, c = params
    h = np.tanh(x @ a + b)
    return h, h @ v + c[0]


def gradient(x, y, weights, params):
    a, _, v, _ = params
    h, scores = hidden(x, params)
    error = (old.sigmoid(scores) - y) * weights
    dh = error[:, None] * v * (1 - h * h)
    return [
        x.T @ dh + 0.004 * a,
        dh.sum(axis=0),
        h.T @ error + 0.004 * v,
        np.array([error.sum()]),
    ]


def train_network(x, y, w, seed):
    """Full batch. Normalize the likelihood, not the ridge penalty."""
    params = start_network(x.shape[1], logit(y, w), seed)
    mean = [np.zeros_like(v) for v in params]
    sq = [np.zeros_like(v) for v in params]
    weights = w / w.sum()
    for step in range(1, 121):
        g = gradient(x, y, weights, params)
        for k, a in enumerate(g):
            mean[k] = 0.9 * mean[k] + 0.1 * a
            sq[k] = 0.999 * sq[k] + 0.001 * a * a
            direction = mean[k] / (1 - 0.9**step)
            norm = np.sqrt(sq[k] / (1 - 0.999**step))
            params[k] -= 0.01 * direction / (norm + 1e-8)
    return [p.tolist() for p in params]


def fit(series, mode, y, w):
    data = inputs(series, mode)
    models = {}
    for key, values in data.items():
        center = np.average(values, axis=0, weights=w)
        scale = np.sqrt(np.average((values - center) ** 2, axis=0, weights=w))
        params = {"center": center.tolist(), "scale": np.maximum(scale, 0.1).tolist()}
        x = standardize(values, params)
        params["beta"] = logistic(x, y, w)
        if key == "both":
            params["net"] = [train_network(x, y, w, seed) for seed in SEEDS]
        models[key] = params
    return models


def train(rows, held=None):
    if held is not None:
        if held not in rows.person:
            raise ValueError("Unknown person")
        rows = rows.select(rows.person != held)
    y = rows.event.astype(float)
    w = d.grid.d.weights(rows.person)
    return {
        "reference": float(logit(y, w)),
        "original": old.logistic(rows.ratios, y, w),
        **{
            mode: fit(rows.series[:, :steps], mode, y, w)
            for mode, steps in d.STEPS.items()
        },
    }


def issue(models, series, mode):
    """Require exactly the available measurements. No label or timestamp."""
    out = {}
    for key, values in inputs(series, mode).items():
        params = models[mode][key]
        x = standardize(values, params)
        b = params["beta"]
        out[key] = b[0] + x @ b[1:]
        if key == "both":
            scores = np.stack([hidden(x, net)[1] for net in params["net"]])
            # Log-odds of the mean probability, not the mean log-odds.
            pos = np.logaddexp.reduce(-np.logaddexp(0, -scores), axis=0)
            neg = np.logaddexp.reduce(-np.logaddexp(0, scores), axis=0)
            out["network"] = pos - neg
    return out


def population(fit):
    return {
        "format": "hwm.effort-onset.v1",
        "plan": d.PLAN,
        "previous": d.grid.PLAN,
        "muscles": list(d.grid.sensors.MUSCLES),
        "sites": list(d.grid.sensors.SITES),
        "widthSeconds": d.DURATION,
        "baselineBins": d.BASE,
        "bins": d.STEPS,
        **fit,
    }
