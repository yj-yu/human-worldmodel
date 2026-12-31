"""Condition on a pulse rate. Learn only on visits from the training people."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .ejection_clock_source import Window

LAMBDA = 0.1
TASKS = ("talk", "math")
VISITS = ("ftsst", "tsst")
FEATURES = {
    "typical": (),
    "stage": ("stress", "math"),
    "rate": ("currentRate",),
    "known": ("stress", "math", "earlyRate", "currentRate"),
    "early": ("stress", "math", "earlyRate", "currentRate", "earlyMs"),
    "update": ("stress", "math", "diffRate"),
}
NBOOT = 10000
SEED = 70176


@dataclass(frozen=True)
class Challenge:
    # axes: people × two visits (friendly, stress) × (interview, arithmetic).
    early_rate: np.ndarray
    early_ms: np.ndarray
    current_rate: np.ndarray
    y: np.ndarray

    def __post_init__(self):
        size = len(self.y)
        for a in (self.early_rate, self.early_ms, self.current_rate, self.y):
            if a.shape != (size, 2, 2) or not np.isfinite(a).all():
                raise ValueError("Expected two visits and two tasks per person")
        if np.any(self.early_rate[..., 0] != self.early_rate[..., 1]) or np.any(
            self.early_ms[..., 0] != self.early_ms[..., 1]
        ):
            raise ValueError("The same pause precedes both tasks")

    def __len__(self):
        return len(self.y)

    def get(self, idx):
        return Challenge(
            self.early_rate[idx],
            self.early_ms[idx],
            self.current_rate[idx],
            self.y[idx],
        )

    def predictors(self):
        n = len(self)
        stress = np.broadcast_to(np.arange(2.0)[None, :, None], (n, 2, 2))
        math = np.broadcast_to(np.arange(2.0)[None, None, :], (n, 2, 2))
        return design(stress, math, self.early_rate, self.early_ms, self.current_rate)


def complete(data: dict[tuple[str, str, str], Window]):
    x = []
    for person in sorted({k[0] for k in data}):
        if any((person, v, t) not in data for v in VISITS for t in (*TASKS, "pause_1")):
            continue
        visits = []
        for visit in VISITS:
            b = data[person, visit, "pause_1"]
            visits.append(
                [
                    (
                        b.rate,
                        b.interval,
                        data[person, visit, t].rate,
                        data[person, visit, t].interval,
                    )
                    for t in TASKS
                ]
            )
        x.append(visits)
    if not x:
        raise ValueError("No complete participants")
    return Challenge(*np.moveaxis(np.asarray(x, float), -1, 0))


def design(stress, math, early_rate, early_ms, current_rate):
    d = {
        "stress": stress,
        "math": math,
        "earlyRate": early_rate,
        "earlyMs": early_ms,
        "currentRate": current_rate,
        "diffRate": np.asarray(current_rate) - early_rate,
    }
    return {k: np.asarray(v, float).reshape(-1) for k, v in d.items()}


def ridge(x, y, alpha=LAMBDA):
    """Return raw slopes for mean squared error plus a scaled penalty."""
    if (
        x.ndim != 2
        or not len(x)
        or y.shape != (len(x),)
        or not np.isfinite(x).all()
        or not np.isfinite(y).all()
        or not np.isfinite(alpha)
        or alpha <= 0
    ):
        raise ValueError("Invalid regression")
    mean = x.mean(0)
    sd = x.std(0)
    constant = np.ptp(x, axis=0) == 0
    sd[constant] = 1
    z = (x - mean) / sd
    z[:, constant] = 0
    b = (
        np.linalg.solve(
            z.T @ z + (alpha * len(x)) * np.eye(x.shape[1]), z.T @ (y - y.mean())
        )
        / sd
    )
    return float(y.mean() - mean @ b), b


def fit(d: Challenge):
    x = d.predictors()
    y = d.y.ravel()
    delta = y - x["earlyMs"]
    result = {}
    for name, keys in FEATURES.items():
        a = np.stack([x[k] for k in keys], axis=1) if keys else np.empty((len(y), 0))
        offset, b = ridge(a, delta if name == "update" else y)
        result[name] = {"constant": offset, **dict(zip(keys, b, strict=True))}
    dx = x["diffRate"]
    den = dx @ dx
    result["change"] = {
        "constant": 0.0,
        "diffRate": float(dx @ delta / den) if den else 0.0,
    }
    result["carry"] = {"constant": 0.0}
    return result


def estimate(params, x):
    out = {}
    for method, c in params.items():
        y = np.full(x["currentRate"].shape, c["constant"], dtype=float)
        for k, v in c.items():
            if k != "constant":
                y += v * x[k]
        if method in ("change", "update", "carry"):
            y += x["earlyMs"]
        out[method] = y
    return out


def heldout(d):
    if len(d) < 3:
        raise ValueError("Need three or more participants")
    yhat = []
    coeff = []
    for j in range(len(d)):
        train = d.get(np.arange(len(d)) != j)
        params = fit(train)
        # Only the covariates cross the prediction boundary.
        yhat.append(estimate(params, d.get([j]).predictors()))
        coeff.append(params["early"]["earlyMs"])
    return {
        key: np.stack([r[key] for r in yhat]).reshape(d.y.shape) for key in yhat[0]
    }, np.asarray(coeff)


def scores(d, yp):
    out = {}
    for key, hat in yp.items():
        delta = hat - d.y
        ae = np.abs(delta)
        obs = (d.y[:, 1] - d.y[:, 0]).mean(1)
        est = (hat[:, 1] - hat[:, 0]).mean(1)
        out[key] = {
            "mae": ae.mean(),
            "rmse": np.sqrt((delta**2).mean()),
            "bias": delta.mean(),
            "byVisit": dict(zip(VISITS, ae.mean((0, 2)), strict=True)),
            "byTask": dict(zip(TASKS, ae.mean((0, 1)), strict=True)),
            "contrastMAE": abs(est - obs).mean(),
            "contrastEstimate": est.mean(),
            "contrastTarget": obs.mean(),
            "contrastSameSign": int(np.sum(est * obs > 0)),
        }
    return out


def change(d, yp, against):
    def e(k):
        return np.abs(yp[k] - d.y).mean((1, 2))

    return e("early") - e(against)


def paired(v):
    indices = np.random.default_rng(SEED).integers(len(v), size=(NBOOT, len(v)))
    return {
        "mean": v.mean(),
        "ci": np.quantile(v[indices].mean(1), [0.025, 0.975]),
        "better": int(np.sum(v < 0)),
    }


def compare(d, full=False):
    yp, coeff = heldout(d)
    refs = ("known", "carry")
    pairs = {k: paired(change(d, yp, k)) for k in refs}
    result = {
        "n": len(d),
        "scores": scores(d, yp),
        "versus": pairs,
        "earlyWeight": [coeff.min(), coeff.max()],
    }
    if full:
        rng = np.random.default_rng(SEED + 1)
        perm = np.stack([rng.permutation(len(d)) for _ in range(NBOOT)])
        wrong = yp["early"] + coeff[:, None, None] * (d.early_ms[perm] - d.early_ms)
        err = np.abs(wrong - d.y).mean((1, 2, 3))
        exact = result["scores"]["early"]["mae"]
        result["assignment"] = {
            "mae": err.mean(),
            "range95": np.quantile(err, [0.025, 0.975]),
            "asGood": int(np.sum(err <= exact + 1e-12)),
            "draws": NBOOT,
        }
        deletion = {k: [] for k in refs}
        for j in range(len(d)):
            t = d.get(np.arange(len(d)) != j)
            alt, _ = heldout(t)
            for k in refs:
                deletion[k].append(change(t, alt, k).mean())
        result["refit"] = {k: [min(x), max(x)] for k, x in deletion.items()}
        result["promising"] = len(d) >= 10 and all(
            v["ci"][1] < 0 and 3 * v["better"] >= 2 * len(d) for v in pairs.values()
        )
    return result
