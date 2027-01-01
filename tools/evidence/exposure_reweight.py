"""Condition a distribution of conservative regional flows on early group means.

This is a retrospective replay. Locked comparator data were examined
before this regional extension. No benefit for tissue inference follows
from an improvement in the plasma endpoint.
"""

from __future__ import annotations

import argparse
import itertools
import json
import math
from functools import lru_cache
from pathlib import Path

import numpy as np

from human_worldmodel.biology.regional import INDEX, STATES, Circulation

from . import exposure_circuits as train
from . import exposure_regional as r
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
LOCK = json.loads(train.OUT.read_text())
CLOCK = LOCK["reveal"]
SIGMA = LOCK["observation"]
REFERENCE = r.OUT.with_name("exposure_forward.json")


def prior(meal, order=3, amplitude_only=False):
    """Gaussian quadrature in log coordinates, exposure included."""
    fields = [(key, v) for key, v in LOCK["profiles"].items() if v["meal"] == meal]
    if not fields or order not in (1, 3, 5):
        raise ValueError("Invalid study or quadrature")
    sd = LOCK["log_sd"]

    def nodes(n):
        x, w = np.polynomial.hermite_e.hermegauss(n)
        return list(zip(x, w / np.sqrt(2.0 * np.pi), strict=True))

    k = nodes(1 if amplitude_only else order)
    for key, v in fields:
        p = Circulation(**v["pk"])
        ref = p.disposition()
        for (x, wx), (y, wy), (z, wz), (u, wu) in itertools.product(
            k, k, k, nodes(order)
        ):
            speed = math.exp(sd["tempo"] * z)
            gain = math.exp(sd["exposure"] * u)
            q = train.build(
                ref["auc"] * gain,
                p.ka * speed * math.exp(sd["input"] * x),
                p.transit * speed * math.exp(sd["arrival"] * y),
                p.scale / (gain * speed),
                p.slow / (gain * speed),
                p.ps / gain,
                ref["availability"],
                ref["urine"],
            )
            yield key, q, float(wx * wy * wz * wu) / len(fields)


def paths(p, mg, events, t):
    # Integer counts of hundredths of an hour match all sampled times
    # in this replay, including nominal 0.33 and 0.67 hours.
    dy = np.diff(np.r_[0, np.rint(np.asarray(t) * 100.0).astype(int)])
    dt = r.matrix(p, 0.01)
    jumps = {k: np.linalg.matrix_power(dt, int(k)) for k in np.unique(dy)}
    u = np.eye(len(STATES))[0] * mg
    y = u.copy()
    if events > 1:
        day = np.linalg.matrix_power(dt, 2400)
        for _ in range(events - 1):
            y = y @ day + u
    history = []
    for k in dy:
        y = y @ jumps[k]
        history.append(y)
    return np.array(history)


def validate_clock(t, *, limit=72):
    if (
        limit not in (72, 96)
        or t.ndim != 1
        or not len(t)
        or not np.isfinite(t).all()
        or np.min(t) < 0.0
        or np.max(t) > limit
        or np.any(np.diff(t) <= 0.0)
        or not np.allclose(t * 100.0, np.rint(t * 100.0), atol=1e-7, rtol=0)
    ):
        raise ValueError("Invalid sampling times")


def update(weights, pred, history):
    n = len(history)
    if n > len(CLOCK) or any(
        type(x) not in (float, int) or not 0.001 <= x <= 5000.0 for x in history
    ):
        raise ValueError("Supply a prefix of positive group means")
    if not n:
        return weights.copy()
    e = (np.log(history) - np.log(pred[:, :n])) / np.asarray(SIGMA[:n])
    ll = -0.5 * np.sum(e * e, axis=1)
    w = weights * np.exp(ll - ll.max())
    return w / w.sum()


def quantiles(w, y):
    """Discrete pointwise central range of latent curves."""
    order = np.argsort(y, axis=0)
    out = []
    for j, k in enumerate(order.T):
        cdf = np.cumsum(w[k])
        out.append(y[k[np.searchsorted(cdf, [0.05, 0.95])], j])
    return np.asarray(out).T


class RegionalBank:
    def __init__(self, meal, mg, events, times, order=3, amplitude_only=False):
        if (
            type(events) is not int
            or events not in (1, 5)
            or type(mg) not in (int, float)
            or not 1.0 <= mg <= 25.0
        ):
            raise ValueError("Outside experiment")
        self.mg = mg
        self.events = events
        self.t = np.array(times, dtype=float)
        validate_clock(self.t)
        grid = np.union1d(self.t, CLOCK)
        self.fields, self.variants, w = zip(*prior(meal, order, amplitude_only))
        self.weights = np.array(w)
        h = np.array([paths(p, mg, events, grid) for p in self.variants])
        var = 1000.0 / np.array([p.capacity()["vein"] for p in self.variants])
        cp = h[:, :, INDEX["vein"]] * var[:, None]
        self.probes = cp[:, np.searchsorted(grid, CLOCK)]
        idx = np.searchsorted(grid, self.t)
        self.design = cp[:, idx]
        self.amounts = h[:, idx, :]

    def condition(self, history):
        w = update(self.weights, self.probes, history)
        cp = w @ self.design
        a = np.einsum("k,kij->ij", w, self.amounts)
        # The states refer to one labeling. The alternative permutes
        # the fat and matched muscle beds, then relocates the store.
        other = a.copy()
        i, j = INDEX["segment"], INDEX["fat"]
        other[:, [i, j]] = a[:, [j, i]]
        from dataclasses import replace

        p = self.variants[0]
        q = replace(p, site="fat")
        by_field = {
            k: sum(v for name, v in zip(self.fields, w, strict=True) if name == k)
            for k in dict.fromkeys(self.fields)
        }
        lo, hi = quantiles(w, self.design)
        return {
            "plasma": cp,
            "low": lo,
            "high": hi,
            "mass": [p.ledger(y.tolist()) for y in a],
            "other": [q.ledger(y.tolist()) for y in other],
            "weights": by_field,
            "effective": 1.0 / (w @ w),
            "residual": np.abs(a.sum(axis=1) - self.mg * self.events).max(),
        }


@lru_cache(maxsize=10)
def design(meal, mg, events, times, order=3, amplitude_only=False):
    return RegionalBank(meal, mg, events, times, order, amplitude_only)


def score(est, actual, t, cut):
    ok = (t > cut) & (t <= 24.0)
    e = (est - actual)[ok]
    return {
        "mae": abs(e).mean(),
        "normalized": abs(e).mean() / actual.max(),
        "bias": e.mean(),
        "log": np.abs(np.log(est[ok] / actual[ok])).mean(),
    }


def replay(trial, order=3):
    args = (trial["meal"], trial["mg"], trial["events"], tuple(trial["time"]))
    full = design(*args, order)
    amp = design(*args, order, True)
    v = np.array(trial["observed"])
    t = full.t
    prior_cp = full.weights @ full.design
    prior_probes = full.weights @ full.probes
    reports = {}
    history = []
    for n, cut in enumerate(CLOCK, 1):
        history.append(float(v[trial["time"].index(cut)]))
        row = full.condition(history)
        amp_cp = amp.condition(history)["plasma"]
        gain = np.exp(np.mean(np.log(history / prior_probes[:n])))
        forecasts = {
            "prior": prior_cp,
            "gain": prior_cp * gain,
            "simple": prior_cp * history[-1] / prior_probes[n - 1],
            "support": amp_cp,
            "bank": row["plasma"],
        }
        match = t == 24.0
        end = int(np.nonzero(match)[0][0]) if match.any() else -1
        f = (t > cut) & (t <= 24.0)
        reports[str(int(cut))] = {
            "history": history.copy(),
            "weights": row["weights"],
            "effective": row["effective"],
            "residual": row["residual"],
            "metrics": {k: score(x, v, t, cut) for k, x in forecasts.items()},
            "n": int(f.sum()),
            "inside": int(np.sum(f & (row["low"] <= v) & (v <= row["high"]))),
            "predicted": row["plasma"][f],
            "low": row["low"][f],
            "high": row["high"][f],
            "end": {
                "hour": t[end],
                "muscle_store": row["mass"][end],
                "fat_store": row["other"][end],
            },
        }
    return {"prior": prior_cp, "rows": reports}


def aggregate(results):
    rows = {}
    for t in ("1", "2", "4"):
        items = [results[k]["rows"][t] for k in r.REFERENCES]
        scores = {}
        for method in items[0]["metrics"]:
            s = {
                metric: np.mean([v["metrics"][method][metric] for v in items])
                for metric in ("mae", "normalized", "log", "bias")
            }
            s["multiplicative"] = math.exp(s.pop("log"))
            scores[method] = s
        rows[t] = {
            "n": sum(z["n"] for z in items),
            "inside": sum(z["inside"] for z in items),
            "score": scores,
        }
    return rows


def run(sensitivity=True):
    data = json.loads(REFERENCE.read_text())["trials"]
    reports = {k: replay(v) for k, v in data.items()}
    out = {"trials": reports, "summary": aggregate(reports)}
    if sensitivity:
        out["order_five"] = aggregate({k: replay(data[k], 5) for k in r.REFERENCES})
    return simplify(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    report = run()
    args.out.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    for cut, r0 in report["summary"].items():
        print(
            cut,
            r0["inside"],
            r0["n"],
            {k: round(d["normalized"] * 100.0, 3) for k, d in r0["score"].items()},
        )


if __name__ == "__main__":
    main()
