"""Choose the time scale using known fed groups. Report ablations and omissions.

The four development curves have all been inspected. Only the subsequent
locked follow-up can test transfer. See EXPOSURE_RELEASE_PLAN.md.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import exposure_curated as src
from . import exposure_release as model
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
W = model.w
SPEEDS = model.SPEEDS
FAMILIES = ("release", "direct", "pulse")
PRIMARY = ("chen_fed", "li_fed", "gem0", "13171293")


def dev(folder):
    result = {}
    for k in PRIMARY[:3]:
        result[k] = (src.read(folder, k), 10 if k == "chen_fed" else 25, 1)
    item = json.loads(W.REFERENCE.read_text())["trials"][PRIMARY[-1]]
    y = dict(zip(item["time"], item["observed"], strict=True))
    result[PRIMARY[-1]] = (
        {t: v for t, v in y.items() if 0 < t <= 24},
        item["mg"],
        item["events"],
    )
    return result


def inputs(values, cut):
    if cut not in W.CLOCK or any(h not in values for h in W.CLOCK if h <= cut):
        raise ValueError("Missing input")
    return [float(values[h]) for h in W.CLOCK if h <= cut]


def evaluate(obs, t, cp, lo, hi, after):
    ix = t > after
    n = int(ix.sum())
    if (
        n < 3
        or t.max() > 24
        or t.min() <= 0
        or obs.min() <= 0
        or not np.isfinite(obs).all()
    ):
        raise ValueError("Insufficient or ineligible observations")
    metrics = W.score(cp, obs, t, after)
    inside = int(((lo <= obs) & (obs <= hi) & ix).sum())
    return {**metrics, "inside": inside, "n": n}


def group(net, mg, values, cut, details=False):
    history = inputs(values, cut)
    y = net.forecast(mg, history)
    t = np.array(sorted(values))
    ix = np.searchsorted(net.clock, t)
    if not np.array_equal(t, net.clock[ix]):
        raise ValueError("Study did not use forecast clock")
    cp, lo, hi = (y[k][ix] for k in ("plasma", "low", "high"))
    obs = np.array([values[h] for h in t])
    score = evaluate(obs, t, cp, lo, hi, 4)
    if not details:
        return score
    ok = t > cut
    return {
        "matched": score,
        "remaining": evaluate(obs, t, cp, lo, hi, cut),
        "time": t[ok],
        "plasma": cp[ok],
        "low": lo[ok],
        "high": hi[ok],
        "observed": obs[ok],
        "history": history,
        "cumulative_parent": y["parent"][ix[ok]],
        "unreleased": y["holding"][ix[ok]],
        **{k: y[k] for k in ("error", "effective", "fraction", "duration", "area")},
    }


def pooled(rows):
    out = {
        k: np.mean([row[k] for row in rows])
        for k in ("normalized", "mae", "bias", "log")
    }
    out["factor"] = np.exp(out["log"])
    for k in ("n", "inside"):
        if k in rows[0]:
            out[k] = sum(v[k] for v in rows)
    return out


def label(family, speed):
    return family + str(speed)


def score_grid(data):
    t = tuple(sorted({h for v, _, _ in data.values() for h in v}))
    test = {}
    for family in FAMILIES:
        for speed in SPEEDS:
            scores = {}
            for name, (v, mg, events) in data.items():
                net = model.bank(t, events, speed, family)
                scores[name] = {str(cut): group(net, mg, v, cut) for cut in (2, 4)}
            test[label(family, speed)] = scores
    return test


def loss(rows, names):
    return np.mean([rows[k][str(cut)]["normalized"] for k in names for cut in (2, 4)])


def choose(grid, names):
    return min(SPEEDS, key=lambda x: loss(grid[label("release", x)], names))


def select(grid):
    held = {}
    for k in PRIMARY:
        a = choose(grid, [i for i in PRIMARY if i != k])
        held[k] = {"speed": a, "scores": grid[label("release", a)][k]}
    learned = choose(grid, PRIMARY)
    report = {
        k: {
            "loss": loss(rows, PRIMARY),
            **{s: pooled([v[s] for v in rows.values()]) for s in ("2", "4")},
        }
        for k, rows in grid.items()
    }
    return learned, {
        "sensitivity": report,
        "leave_one_out": held,
        "pooled": {
            s: pooled([v["scores"][s] for v in held.values()]) for s in ("2", "4")
        },
    }


def compare(data, speed):
    t = tuple(sorted({h for v, _, _ in data.values() for h in v}))
    out = {}
    for key, (v, mg, events) in data.items():
        a = model.bank(t, events, 1, "direct")
        b = model.bank(t, events, speed, "release")
        y0 = a.forecast(mg, [])["plasma"]
        y1 = b.forecast(mg, [])["plasma"]
        rows = {}
        obs = np.array([v[h] for h in sorted(v)])
        times = np.array(sorted(v))
        ix = np.searchsorted(a.clock, times)
        for cut in (1, 2, 4):
            ref = group(a, mg, v, cut, True)
            fitted = group(b, mg, v, cut, True)
            curves = {
                "prior": y0[ix],
                "release_prior": y1[ix],
                "last": y0[ix] * v[cut] / y0[np.searchsorted(a.clock, cut)],
            }
            scores = {k: W.score(y, obs, times, 4) for k, y in curves.items()}
            rows[str(cut)] = {"regional": ref, "release": fitted, "baselines": scores}
        out[key] = {"mg": mg, "events": events, "rows": rows}
    return out


def combine(trials, keys=None, window="matched"):
    x = list(trials.values()) if keys is None else [trials[k] for k in keys]
    result = {}
    for s in ("1", "2", "4"):
        rows = [i["rows"][s] for i in x]
        outcome = {
            k: pooled([q[k][window] for q in rows]) for k in ("regional", "release")
        }
        if window == "matched":
            for k in rows[0]["baselines"]:
                outcome[k] = pooled([q["baselines"][k] for q in rows])
        result[s] = outcome
    return result


def train(folder):
    data = dev(folder)
    raw = score_grid(data)
    speed, info = select(raw)
    trial = compare(data, speed)
    return {
        "origin": src.COMMIT,
        "speed": speed,
        "durations": model.DURATIONS,
        "fractions": model.FRACTIONS,
        **info,
        "development": trial,
        "matched": combine(trial),
        "remaining": combine(trial, window="remaining"),
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--out", type=Path, required=True)
    args = p.parse_args()
    data = train(args.folder)
    args.out.write_text(json.dumps(simplify(data), indent=2, allow_nan=False) + "\n")
    print(
        "Selected",
        data["speed"],
        "omissions",
        [v["speed"] for v in data["leave_one_out"].values()],
    )
    for k in ("1", "2", "4"):
        print(
            k,
            {
                m: round(float(v["normalized"]) * 100, 3)
                for m, v in data["matched"][k].items()
            },
        )
