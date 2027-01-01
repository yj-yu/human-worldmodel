"""Training study omissions for fed late sampling. No automatic promotion."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import exposure_entry as e
from . import exposure_formulations as f
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
d = f.a.d
model = f.a.model
PANEL = (1, 2, 6)
BASE = (1, 2, 4)
GRID = tuple(
    (s, r) for s in (0.0, 0.04, 0.08, 0.16, 0.32) for r in (0.09, 0.06, 0.04, 0.02)
)
# Mexican cohorts used in the prior are deliberately absent.
TRIALS = {
    "chen_fed": "Chen2020",
    "li_fed": "Li2020",
    "gem0": "Macha2014",
    "13171293": "Sheng",
    "tablet": "1245.79",
    "seman": "Seman2013",
    "fixed": "1276.5",
    "macha": "Macha2015a",
    **{k: a.trial for k, a in f.src.ARMS.items() if 4 in a.t},
}


def inputs(curated, external, figures):
    f.src.verify(figures)
    groups = f.train.inputs(curated, external)
    groups.update(
        {k: (a.read(), a.mg, 1) for k, a in f.src.ARMS.items() if k in TRIALS}
    )
    if set(groups) != set(TRIALS):
        raise ValueError("Unexpected study set")
    return groups


def prepare(data, order=3):
    hours = tuple(sorted({h for (v, mg, repeats) in data.values() for h in v}))
    out = {}
    for k, (v, mg, repeats) in data.items():
        net = model.bank(hours, repeats, 4, "release", order)
        t = np.array(sorted(v))
        if (
            not {*PANEL, 4}.issubset(t)
            or sum(t > 6) < 3
            or t.max() > 24
            or min(t) <= 0
            or min(v.values()) <= 0
        ):
            raise ValueError("Study clock or value")
        out[k] = (net, mg, t, np.array([v[h] for h in t]))
    return out


def panel_values(t, y, panel):
    return [float(y[k]) for k in np.searchsorted(t, panel)]


def metrics(t, obs, pred, net):
    idx = np.searchsorted(net.clock, t)
    if not np.array_equal(t, net.clock[idx]):
        raise ValueError("Incorrect forecast clock")
    return d.W.score(pred[idx], obs, t, 6) | {"n": int(np.sum(t > 6))}


def estimates(group, setting, interval=False):
    net, mg, t, y = group
    panel = PANEL
    inputs = panel_values(t, y, panel)
    late = t[t > 6]
    ix = np.searchsorted(net.clock, late)
    methods = {}
    calib = e.forecast(
        net,
        mg,
        panel,
        inputs,
        spread=setting[0],
        six=setting[1],
        intervals=late if interval else (),
    )
    methods["entry"] = calib["plasma"]
    for hours in e.PANELS:
        name = "h" + "".join(map(str, hours))
        adj = e.update(net, mg, hours, panel_values(t, y, hours), 0.0, 0.09)
        methods[name] = mg * (adj.prob @ net.plasma)
    base = net.forecast(mg, inputs[:2])["plasma"]
    j = np.searchsorted(net.clock, 6)
    prior = mg * (net.weights @ net.plasma)
    methods["scale"] = base * (inputs[-1] / base[j])
    methods["scaled_prior"] = prior * (inputs[-1] / prior[j])
    methods["precision"] = mg * (
        e.update(net, mg, panel, inputs, 0.0, setting[1]).prob @ net.plasma
    )
    methods["regional"] = model.bank(
        tuple(net.clock), net.events, 1, "direct", 3
    ).forecast(mg, panel_values(t, y, BASE))["plasma"]
    scores = {k: metrics(t, y, p, net) for k, p in methods.items()}
    truth = y[t > 6]
    if interval:
        lo, hi = calib["intervals"].T
        scores["entry"]["inside"] = int(np.sum((lo <= truth) & (truth <= hi)))
    return {
        "mg": mg,
        "events": net.events,
        "inputs": panel_values(t, y, (1, 2, 4, 6)),
        "peak": y.max(),
        "time": late,
        "observed": truth,
        "methods": {k: v[ix] for k, v in methods.items()},
        "scores": scores,
        "setting": setting,
        "entry": {
            **{
                k: calib[k]
                for k in ("area", "bound", "effective", "fraction", "intervals")
            },
            **{k: calib[k][ix] for k in ("oral", "entered", "excluded", "urinary")},
        },
    }


def grid(groups):
    result = {}
    for k, (n, mg, t, y) in groups.items():
        h = panel_values(t, y, PANEL)
        costs = []
        for s, r in GRID:
            z = e.update(n, mg, PANEL, h, s, r)
            scores = metrics(t, y, mg * ((z.prob * z.mean) @ n.plasma), n)
            costs.append(scores["normalized"])
        result[k] = np.array(costs)
    return result


def by_trial(rows):
    trials = {}
    for k, y in rows.items():
        trials.setdefault(TRIALS[k], []).append(y)
    return trials


def select(costs, skip=None):
    fold = [
        np.mean(rows, axis=0) for key, rows in by_trial(costs).items() if key != skip
    ]
    if len(fold) < 2:
        raise ValueError("Two or more training studies")
    risk = np.mean(fold, axis=0)
    return GRID[int(risk.argmin())], risk


def summarize(predictions):
    by = by_trial(predictions)
    names = next(iter(predictions.values()))["scores"].keys()
    trial = {
        k: {m: d.pooled([a["scores"][m] for a in arms]) for m in names}
        for k, arms in by.items()
    }
    summary = {m: d.pooled([s[m] for s in trial.values()]) for m in names}
    return {"trials": trial, "pooled": summary}


def train(data, order=3, interval=True):
    groups = prepare(data, order)
    costs = grid(groups)
    final, risk = select(costs)
    results = {}
    for k, g in groups.items():
        fold, _ = select(costs, TRIALS[k])
        results[k] = estimates(g, fold, interval)
    return {
        "order": order,
        "panel": PANEL,
        "choice": final,
        "grid": GRID,
        "study_mean": risk,
        "per_arm": costs,
        "profiles": results,
        **summarize(results),
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for folder in ("curated", "previous", "reviews"):
        p.add_argument(folder, type=Path)
    p.add_argument("--order", type=int, choices=(3, 5), default=3)
    p.add_argument("--out", type=Path, required=True)
    a = p.parse_args()
    res = train(inputs(a.curated, a.previous, a.reviews), a.order)
    a.out.write_text(json.dumps(simplify(res), indent=2, allow_nan=False) + "\n")
    print(res["choice"])
    for k, v in res["pooled"].items():
        print(
            k,
            *(round(v[j], 6) for j in ("normalized", "mae", "bias", "factor")),
            v.get("inside", "-"),
            v["n"],
        )
