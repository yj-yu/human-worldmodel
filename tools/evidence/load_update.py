"""Learn a joint profile, then condition on any revealed subset of early draws.

Concentrations are plasma mg/dL. Released fits contain only group coefficients,
marginal coverage factors, and covariance. The 120-minute assay is never input.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from dataclasses import dataclass
from itertools import combinations
from pathlib import Path

import numpy as np

from . import challenge_data as challenge
from . import load_forecast as prior

PLAN = "047353d3caa1067aed6f4886fbff1e759edf7592"
SURVEY = "7cc5273e3470166307bfbd434162a289380b883e922b34f2297e132468bc4e55"
FIT = Path(__file__).with_name("load_update_fit.json")
CLOCK = (30, 60, 90, 120)
MASKS = {
    "+".join(str(t) for t in obs) or "base": obs
    for n in range(4)
    for obs in combinations(CLOCK[:-1], n)
}
RIDGE = 0.10


def check(x, n):
    x = np.asarray(x, float)
    if (
        x.ndim != 2
        or x.shape[1] != n
        or len(x) == 0
        or not np.isfinite(x).all()
        or np.min(x) < 0
    ):
        raise ValueError("Expected complete nonnegative columns")
    return x


def mean_fit(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    mean, sd, base = x.mean(axis=0), x.std(axis=0), y.mean(axis=0)
    sd = np.where(sd < 1e-12, 1.0, sd)
    z = (x - mean) / sd
    beta = np.linalg.solve(
        z.T @ z + RIDGE * len(x) * np.eye(x.shape[1]), z.T @ (y - base)
    )
    return mean, sd, base, beta


@dataclass(frozen=True)
class Posterior:
    point: np.ndarray
    covariance: np.ndarray
    hidden: np.ndarray

    def interval(self, factors):
        f = np.asarray(factors, dtype=float)
        if f.shape != (len(self.hidden),) or not np.isfinite(f).all() or np.min(f) < 0:
            raise ValueError("One scale for each hidden draw")
        radius = np.zeros(len(CLOCK))
        radius[self.hidden] = f * np.sqrt(self.covariance.diagonal()[self.hidden])
        return np.maximum(0, self.point - radius), self.point + radius


@dataclass(frozen=True)
class Joint:
    mean: np.ndarray
    sd: np.ndarray
    base: np.ndarray
    beta: np.ndarray
    covariance: np.ndarray

    def predict(self, x, known):
        """x includes fasting, optionally the survey median. Known maps minutes to readings."""
        x = check(x, len(self.mean))
        if not isinstance(known, dict) or not set(known).issubset(CLOCK[:-1]):
            raise ValueError("Only minutes 30, 60 or 90 can be revealed")
        y = self.base + ((x - self.mean) / self.sd) @ self.beta
        o = [i for i, t in enumerate(CLOCK) if t in known]
        h = np.array([i for i in range(4) if i not in o])
        c = self.covariance.copy()
        if o:
            v = check(np.column_stack([known[CLOCK[i]] for i in o]), len(o))
            if len(v) != len(x):
                raise ValueError("Mismatched draws")
            gain = np.linalg.solve(c[np.ix_(o, o)], c[np.ix_(o, h)])
            y[:, h] += (v - y[:, o]) @ gain
            y[:, o] = v
            c[np.ix_(h, h)] -= c[np.ix_(h, o)] @ gain
            c[:, o] = 0
            c[o, :] = 0
        return Posterior(np.maximum(0, y), c, h)

    def export(self):
        return {k: v.tolist() for k, v in vars(self).items()}

    @classmethod
    def read(cls, params):
        return cls(**{k: np.array(v, float) for k, v in params.items()})


def train(x, y):
    x = np.asarray(x, float)
    if x.ndim != 2 or x.shape[1] not in (1, 2) or len(x) < 5:
        raise ValueError("Expect fasting with or without survey forecast")
    x = check(x, x.shape[1])
    y = check(y, 4)
    if len(x) != len(y):
        raise ValueError("Training sample sizes differ")
    mean, sd, base, beta = mean_fit(x, y)
    r = y - base - ((x - mean) / sd) @ beta
    cov = r.T @ r / len(x)
    cov = 0.9 * cov + 0.1 * np.diag(cov.diagonal()) + 0.01 * np.eye(len(CLOCK))
    return Joint(mean, sd, base, beta, cov)


def reveal(y, obs):
    return {t: y[:, CLOCK.index(t)] for t in obs}


def calibrate(x, y):
    """External to each left-out person, including standardization and covariance."""
    errors = {name: [] for name in MASKS}
    for j in range(len(y)):
        keep = np.arange(len(y)) != j
        m = train(x[keep], y[keep])
        for name, obs in MASKS.items():
            p = m.predict(x[j : j + 1], reveal(y[j : j + 1], obs))
            h = p.hidden
            e = abs(y[j, h] - p.point[0, h]) / np.sqrt(p.covariance.diagonal()[h])
            errors[name].append(e)
    return {
        k: np.sort(v, axis=0)[int(np.ceil(0.8 * len(v))) - 1].tolist()
        for k, v in errors.items()
    }


def frozen(x, y):
    model = train(x, y)
    return {"joint": model.export(), "factors": calibrate(x, y), "n": len(x)}


def survey():
    raw = prior.FIT.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SURVEY:
        raise ValueError("Survey weights changed")
    return json.loads(raw)["models"]["body_net"]


def paired(folder):
    fit = survey()
    panels = {}
    for name, (features, panel) in prior.data.external(folder, profiles=True).items():
        n = {"norway": 53, "sugar": 94}[name]
        if len(panel) != n or not np.array_equal(features[:, 0], panel[:, 0]):
            raise ValueError("Mismatched profiles")
        pred, _ = prior.model.predict(fit, features)
        panels[name] = (np.column_stack([features[:, 0], pred[:, 1]]), panel[:, 1:])
    return panels


def all_norway(folder):
    g = challenge.development(folder)[0][:, :, 0]
    return g[:, 0:1], g[:, 1:]


def fit(folder):
    panels = paired(folder)
    out = {
        "plan": PLAN,
        "sha256": SURVEY,
        "clock": list(CLOCK),
        "ridge": RIDGE,
        "sources": {},
    }
    for name, (x, y) in panels.items():
        out["sources"][name] = {
            mode: frozen(x[:, :d], y) for d, mode in [(1, "G"), (2, "GP")]
        }
    out["sources"]["norwayAll"] = {"G": frozen(*all_norway(folder))}
    return out


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("challenges", type=Path)
    parser.add_argument("--check", action="store_true")
    a = parser.parse_args()
    prior.write(FIT, fit(a.challenges), a.check)
    print(
        "Two directions and one larger glucose-only fit",
        hashlib.sha256(FIT.read_bytes()).hexdigest(),
    )
