"""Evaluate the locked prefix study, using only aggregate outputs."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import prefix_gaussian as g
else:
    import prefix_gaussian as g

h = g.h
prior = h.prior
fit = h.fit
LOCK = "184948d6a20d0c371fd88395746ae236a223248c"
DIGEST = "92d64f8eea0a590a6660ab92374847df1b8d18642769ea38b34d7cdd0f6de7ad"
PAIRS = (
    ("full", "endpoint"),
    ("endpoint", "naive"),
    ("recent", "endpoint"),
    ("full", "recent"),
    ("early", "endpoint"),
    ("full", "early"),
    ("endpoint", "survival"),
    ("full", "survival"),
    ("full", "naive"),
    ("hazard_origin", "frequency"),
    ("hazard_endpoint", "hazard_origin"),
    ("hazard_recent", "hazard_endpoint"),
    ("hazard_full", "hazard_recent"),
    ("hazard_full", "hazard_endpoint"),
    ("hazard_full", "full"),
    ("full", "frequency"),
)


def locked(data):
    raw = h.FROZEN.read_bytes()
    snapshot = json.loads(raw)
    if sha256(raw).hexdigest() != DIGEST or snapshot != h.release(data):
        raise ValueError("Reproduce the locked hazard coefficients first")
    return h.Hazards(
        {k: np.array(v) for k, v in snapshot["coefficients"].items()},
        np.array(snapshot["frequency"]),
    )


def predictions(data, folds, nets):
    ids = data.ids
    out, more = {}, {}
    ess = [{}, {}]
    for who, (gaussian, hazards) in folds.items():
        test = np.ones(len(ids), bool) if who is None else ids == who
        if not test.any():
            raise ValueError("No test starts")
        mean = 25 * (data.x[test] @ gaussian.readout)
        for j, (net, place) in enumerate(zip(nets, (out, more), strict=True)):
            probs, frac = g.evaluate(
                mean, gaussian.second, data.delta[test, : h.AT], net
            )
            for key, values in probs.items():
                prior.fill(place, test, key, values, width=h.N)
                ess[j][key] = min(ess[j].get(key, 1.0), frac[key])
        for key, values in hazards.forecasts(data.terms[test]).items():
            prior.fill(out, test, key, values, width=h.N)
    return out, more, ess


def assess(data, folds, nets, seed):
    out, more, ess = predictions(data, folds, nets)
    ids = data.ids
    visit = data.visits
    report = prior.summarize(ids, visit, out, seed)
    report.pop("full_minus")
    report["seed"] = seed
    check = prior.summarize(ids, visit, more, seed)
    people, inv, count = np.unique(ids, return_inverse=True, return_counts=True)

    def score(m):
        diff = out[m] - visit
        return np.bincount(inv, weights=(diff**2).mean(axis=1)) / count

    sample = np.random.default_rng(seed).integers(
        len(people), size=(prior.REPS, len(people))
    )

    def contrast(a, b):
        diff = score(a) - score(b)
        leave = (diff.sum() - diff) / (len(diff) - 1)
        return {
            "delta": float(diff.mean()),
            "improved": int(np.sum(diff < 0)),
            "tied": int(np.sum(diff == 0)),
            "interval95": np.quantile(
                diff[sample].mean(axis=1), [0.025, 0.975]
            ).tolist(),
            "omit_one": [float(leave.min()), float(leave.max())],
        }

    report["contrasts"] = {a + "_minus_" + b: contrast(a, b) for a, b in PAIRS}

    def result(r, k):
        return r["models"][k]["score"]

    report["numerics"] = {
        "designs": ess,
        "check_primary": result(check, "full") - result(check, "endpoint"),
        "max_probability_change": {
            k: float(np.max(np.abs(more[k] - out[k]))) for k in more
        },
        "absolute_score_change": {
            k: abs(result(check, k) - result(report, k)) for k in more
        },
    }
    return report


def study(brno, duke):
    training = fit.data.load(brno, "brno").single
    tr = fit.Development(training)
    gaussian = prior.locked(tr)
    original = h.Data.select(training)
    hazard = locked(original)
    nets = [g.Net.sample(*q) for q in g.DESIGNS]
    gain = g.Conditional.build(gaussian.second, (0, 1, 2)).gain
    report = {
        "protocol": h.PLAN,
        "fit_commit": LOCK,
        "fit_sha256": DIGEST,
        "gaussian_fit": prior.DIGEST,
        "bootstrap": prior.REPS,
        "designs": [{"points": 2**p, "seed": s} for p, s in g.DESIGNS],
        "sensitivity": {str(20 + i * 5): gain[i].tolist() for i in (0, 2, 5, 8)},
    }
    previous = json.loads(fit.RESULTS.read_bytes())
    for site, seed in [("brno", 38123), ("duke", 38124)]:
        if site == "brno":
            data = original
            folds = {q: (tr.estimate(q), h.estimate(data, q)) for q in tr.base.ids}
        else:
            data = h.Data.select(fit.data.load(duke, "duke").single)
            folds = {None: (gaussian, hazard)}
        result = assess(data, folds, nets, seed)
        for key in ("people", "starts", "visitors", "by_quarter"):
            if prior.rounded(result[key]) != previous[site]["after15"][key]:
                raise ValueError("Check survivor sample")
        print(
            site,
            result["people"],
            result["starts"],
            "primary",
            result["contrasts"]["full_minus_endpoint"],
            flush=True,
        )
        report[site] = result
    return prior.rounded(report)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("brno", type=Path)
    cli.add_argument("duke", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    fit.base.write(h.RESULTS, study(args.brno, args.duke), args.check)
