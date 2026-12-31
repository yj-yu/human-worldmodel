"""Score frozen conditional glucose paths. Only aggregate quantities leave memory."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from . import load_update as u
from . import sparse_collection as renal
from . import sparse_collection_study as old

FREEZE = "a3125541b142269d6f19f175d46fcc81d8f1a3d6"
DIGEST = "824d429b839cae5f2eac136140d868f2826847970233a3f64679735389d401da"
OUTPUT = Path(__file__).with_name("load_update_results.json")
SEED = 7560120
REPEATS = 10000


def paired(current, base, y):
    diff = np.abs(current - y) - np.abs(base - y)
    n = len(diff)
    draws = np.random.default_rng(SEED).integers(n, size=(REPEATS, n))
    leave = (diff.sum() - diff) / (n - 1)
    return {
        "delta": diff.mean(),
        "ci": np.quantile(diff[draws].mean(axis=1), [0.025, 0.975]).tolist(),
        "better": int((diff < 0).sum()),
        "same": int((diff == 0).sum()),
        "omitTarget": [leave.min(), leave.max()],
    }


def bootstrap(train, test):
    """GP with 60 versus the survey on this same person, refit in each resample."""
    x, y = train
    tx, ty = test
    known = {60: ty[:, 1]}
    truth = ty[:, -1]
    ref = abs(tx[:, 1] - truth)

    def error(idx):
        m = u.train(x[idx], y[idx])
        forecast = m.predict(tx, known)
        return abs(forecast.point[:, -1] - truth) - ref

    n, m = len(x), len(tx)
    omit = [error(np.arange(n) != i).mean() for i in range(n)]
    rng = np.random.default_rng(SEED)
    both = np.empty(REPEATS)
    for j in range(REPEATS):
        diff = error(rng.integers(n, size=n))
        both[j] = diff[rng.integers(m, size=m)].mean()
    return {
        "omitSource": [min(omit), max(omit)],
        "bothCI": np.quantile(both, [0.025, 0.975]).tolist(),
    }


def scores(q, y):
    diff = q - y
    return {
        "mae": abs(diff).mean(),
        "bias": diff.mean(),
        "rmse": np.sqrt(np.mean(diff * diff)),
    }


def intervals(y, a, b):
    d = np.maximum(a - y, 0) + np.maximum(y - b, 0)
    r = {
        "coverage": np.mean(d == 0),
        "width": (b - a).mean(),
        "score": (b - a + 10 * d).mean(),
        "below": int((y < a).sum()),
        "above": int((y > b).sum()),
    }
    high = y >= 180
    if high.sum() >= 10:
        r.update(high=int(high.sum()), aboveHigh=int((y[high] > b[high]).sum()))
    return r


def path(x, y, post, factors):
    p = post.point
    a, b = post.interval(factors)
    target = renal.mass(np.column_stack([x[:, 0], y]))
    mg = renal.mass(np.column_stack([x[:, 0], p]))
    return {
        **scores(p[:, -1], y[:, -1]),
        **intervals(y[:, -1], a[:, -1], b[:, -1]),
        "massMAE": abs(mg - target).mean(),
        "logMAE": abs(np.log1p(mg) - np.log1p(target)).mean(),
    }


def direct(train, obs, fasting, known):
    """Fit only to the training outcomes. Query has no endpoint."""
    if obs not in u.MASKS.values() or set(known) != set(obs):
        raise ValueError("Unexpected observation set")
    x, y = train
    z = np.column_stack([x[:, 0], *u.reveal(y, obs).values()])
    test = np.column_stack([fasting, *[known[j] for j in obs]])
    mean, sd, base, beta = u.mean_fit(z, y[:, -1])
    return np.maximum(0, base + ((test - mean) / sd) @ beta)


def perturb(fit, x, y):
    m = u.Joint.read(fit["joint"])
    n = len(x)

    def err(xx, reading):
        z = m.predict(xx, {60: reading}).point[:, -1]
        return abs(z - y[:, -1]).mean()

    out = {}
    for feature in ("sample", "survey"):
        losses = []
        for j in range(1, n):
            xx = x.copy()
            reading = y[:, 1]
            if feature == "sample":
                reading = np.roll(reading, j)
            else:
                xx[:, 1] = np.roll(x[:, 1], j)
            losses.append(err(xx, reading))
        out[feature] = {"mean": np.mean(losses), "range": [min(losses), max(losses)]}
    return out


def score(train, test, fits):
    tx, y = test
    n = len(y)
    fasting, endpoint = tx[:, 0], y[:, -1]
    out = {
        "n": n,
        "trainingMean": scores(train[1][:, -1].mean(), endpoint),
        "masks": {},
    }
    paired_features = "GP" in fits
    if paired_features:
        out["survey"] = scores(tx[:, 1], endpoint)
        out["perturbed"] = perturb(fits["GP"], tx, y)
    points = {}
    for key, obs in u.MASKS.items():
        known = u.reveal(y, obs)
        last = known[obs[-1]] if obs else fasting
        guesses = {
            "last": last,
            "midpoint": (fasting + last) * 0.5,
            "direct": direct(train, obs, fasting, known),
        }
        stats = {k: scores(v, endpoint) for k, v in guesses.items()}
        for name, v in fits.items():
            x = tx if name == "GP" else tx[:, :1]
            p = u.Joint.read(v["joint"]).predict(x, known)
            guesses[name] = p.point[:, -1]
            stats[name] = path(x, y, p, v["factors"][key])
        out["masks"][key] = stats
        points[key] = guesses
    compares = {
        "G-midpoint": (points["60"]["G"], points["60"]["midpoint"]),
        "G-direct": (points["60"]["G"], points["60"]["direct"]),
        "G-before": (points["60"]["G"], points["base"]["G"]),
    }
    if paired_features:
        m = points["60"]["GP"]
        compares.update(
            {
                "GP-survey": (m, tx[:, 1]),
                "before-survey": (points["base"]["GP"], tx[:, 1]),
                "GP-before": (m, points["base"]["GP"]),
                **{
                    "GP-" + k: (m, points["60"][k]) for k in ("G", "midpoint", "direct")
                },
            }
        )
    out["pairs"] = {k: paired(a, b, endpoint) for k, (a, b) in compares.items()}
    return out


def study(folder, hu):
    raw = u.FIT.read_bytes()
    if sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Freeze mismatch")
    fits = json.loads(raw)["sources"]
    panels = u.paired(folder)
    a, b = panels["norway"], panels["sugar"]
    main = score(a, b, fits["norway"])
    main["pairs"]["GP-survey"].update(bootstrap(a, b))

    def passed(key, cutoff):
        v = main["pairs"][key]
        return bool(v["delta"] <= -cutoff and v["ci"][1] < 0)

    extra = {}
    source = u.all_norway(folder)
    for k, (g, t) in old.panels(folder, hu)[0].items():
        y = g[:, [t.index(m) for m in u.CLOCK]]
        extra[k] = score(source, (g[:, 0:1], y), fits["norwayAll"])
    return {
        "plan": u.PLAN,
        "freeze": FREEZE,
        "sha256": DIGEST,
        "primary": passed("GP-survey", 5),
        "feature": passed("GP-G", 2) and passed("GP-midpoint", 2),
        "sugar": main,
        "norway": score(b, a, fits["sugar"]),
        "other": extra,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("challenges", type=Path)
    parser.add_argument("humet", type=Path)
    parser.add_argument("--check", action="store_true")
    a = parser.parse_args()
    r = study(a.challenges, a.humet)
    u.prior.write(OUTPUT, r, a.check)
    print(r["primary"], r["feature"])
    for key in ("GP-survey", "GP-G", "GP-midpoint"):
        print(key, r["sugar"]["pairs"][key])
