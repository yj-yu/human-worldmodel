"""Small, time-limited predictors for changes in a relative spot signal.

Only calibration features and measurements up to a declared clock time
are exposed at prediction. Targets and the concurrent-plasma comparator
stay in the evaluation code.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

RIDGE = 0.25
KERNEL = 0.05
G = ("g", "dg")
GI = G + ("i", "di")
SETTINGS = {
    "start": ("g",),
    "glucose": G,
    "blood": GI,
    "hour2": GI + ("dg2", "di2"),
    "concurrent": G + ("dg2", "dg3", "dg4"),
    "kernel": G,
    "spot": ("u",),
    "both": ("u", *G),
    "panel": ("u", *GI),
    "earlier": ("past", *G),
}
HOURS = {"start": 0, "spot": 0, "hour2": 2, "concurrent": 4}
CHANGE = ("carry", "mean", "median", "revert", *SETTINGS)
END = ("endMean", "endGlucose")


def features(key, plasma, baseline=None, prior=None):
    """The prediction side may pass only the indicated prefix."""
    hour = HOURS.get(key, 1)
    x = np.asarray(plasma, dtype=float)
    if x.ndim != 4 or x.shape[1:] != (3, hour + 1, 2):
        raise ValueError("Wrong measurement horizon")
    values = {}

    def add(name, v):
        if v is None or v.shape != x.shape[:2] or not np.isfinite(v).all():
            raise ValueError(f"Incomplete {name}")
        values[name] = v

    for name in SETTINGS[key]:
        if name == "u":
            add(name, baseline)
        elif name == "past":
            add(name, prior)
        else:
            delay = 0
            if name.startswith("d"):
                delay = int(name[2:] or "1")
            insulin = "i" in name
            start = x[:, :, 0, int(insulin)]
            a = x[:, :, delay, int(insulin)]
            if np.any(start < 0) or np.any(a < 0):
                raise ValueError("Negative blood observation")
            if insulin:
                a, start = np.log2(1 + a), np.log2(1 + start)
            add(name, a - start if delay else a)
    return np.stack([values[k] for k in SETTINGS[key]], axis=-1)


def measurements(plasma, targets):
    return {
        k: features(
            k,
            plasma[:, :, : HOURS.get(k, 1) + 1],
            targets.before if "u" in names else None,
            targets.past if "past" in names else None,
        )
        for k, names in SETTINGS.items()
    }


@dataclass(frozen=True)
class Fit:
    centre: np.ndarray
    scale: np.ndarray
    reference: np.ndarray
    slope: np.ndarray

    def predict(self, x):
        if x.ndim != 3 or x.shape[1:] != self.centre.shape or not np.isfinite(x).all():
            raise ValueError("Unexpected predictor dimensions or values")
        return self.reference + ((x - self.centre) / self.scale) @ self.slope

    def export(self, key):
        return {
            "inputs": list(SETTINGS[key]),
            "hour": HOURS.get(key, 1),
            "center": self.centre.tolist(),
            "scale": self.scale.tolist(),
            "mean": self.reference.tolist(),
            "slope": self.slope.tolist(),
        }


def normalize(x, y):
    if x.ndim != 3 or y.shape != x.shape[:2] or len(y) < 2 or x.shape[1] != 3:
        raise ValueError("Need linked episodes from multiple people")
    if not np.isfinite(x).all() or not np.isfinite(y).all():
        raise ValueError("Nonfinite training row")
    mu = x.mean(0)
    m = y.mean(0)
    a = (x - mu).reshape(-1, x.shape[-1])
    sd = np.sqrt(np.mean(a * a, axis=0))
    sd[np.ptp(x, axis=0).max(axis=0) == 0] = 1
    return mu, sd, m, a / sd, (y - m).ravel()


def fit(x, y):
    mu, sd, m, z, b = normalize(x, y)
    # Divide the data term by n. Condition means incur no penalty.
    gram = z.T @ z + RIDGE * len(z) * np.eye(z.shape[1])
    return Fit(mu, sd, m, np.linalg.solve(gram, z.T @ b))


def kernel(x, y, q):
    mu, sd, m, z, b = normalize(x, y)
    if q.ndim != 3 or q.shape[1:] != mu.shape or not np.isfinite(q).all():
        raise ValueError("Invalid kernel predictors")

    def gram(r):
        return np.exp(-0.25 * ((r[:, None, :] - z[None, :, :]) ** 2).sum(-1))

    solution = np.linalg.solve(gram(z) + KERNEL * len(z) * np.eye(len(z)), b)
    inp = ((q - mu) / sd).reshape(-1, z.shape[1])
    return m + (gram(inp) @ solution).reshape(q.shape[:2])


def held(plasma, outcome):
    """Hold a whole person out, including both uses of the noon sample."""
    x = measurements(plasma, outcome)
    y, end = outcome.change, outcome.end
    if len(y) < 4:
        raise ValueError("Too few people for holdouts")
    p = {k: np.empty_like(y) for k in (*CHANGE, *END)}
    for i in range(len(y)):
        train = np.arange(len(y)) != i
        p["carry"][i] = 0
        p["mean"][i] = y[train].mean(0)
        p["median"][i] = np.median(y[train], axis=0)
        p["revert"][i] = -outcome.before[i]
        p["endMean"][i] = end[train].mean(0)
        for k, v in x.items():
            trainx, trainy, q = v[train], y[train], v[i : i + 1]
            pred = (
                kernel(trainx, trainy, q)
                if k == "kernel"
                else fit(trainx, trainy).predict(q)
            )
            p[k][i] = pred[0]
        z = x["glucose"]
        p["endGlucose"][i] = fit(z[train], end[train]).predict(z[i : i + 1])[0]
    return p


def assignments(plasma, outcome):
    """Hold out both people, then compare own and swapped calibration.

    Retain per-recipient mean losses only. A complete donor forecast is
    different from swapping only the blood inputs to a recipient's model.
    """
    y = outcome.change
    z = features("glucose", plasma[:, :, :2])
    joint = features("both", plasma[:, :, :2], outcome.before)
    keys = ("own", "other", "bothOwn", "bothOther", "otherBlood")
    err = {k: np.zeros(len(y)) for k in keys}
    for i in range(len(y)):
        for j in range(i):
            pair = np.array([i, j])
            train = ~np.isin(np.arange(len(y)), pair)
            a = fit(z[train], y[train]).predict(z[pair])
            model = fit(joint[train], y[train])
            b = model.predict(joint[pair])
            q = joint[pair].copy()
            q[:, :, 1:] = z[pair[::-1]]
            c = model.predict(q)
            for k, forecast in zip(keys, (a, a[::-1], b, b[::-1], c), strict=True):
                err[k][pair] += np.abs(forecast - y[pair]).mean(1) / (len(y) - 1)
    return err
