"""Independent first-visit check using convolution, least squares and conditioning.

No data are written. Reuse the two readers and frozen selection. Verify the
primary and updated scores and bootstrap by a different numerical route.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

import numpy as np

if __package__:
    from . import intake_check as other
    from . import passage_fit as fit
else:
    import intake_check as other
    import passage_fit as fit


def points():
    # Write each integer in the appropriate base and reverse its digits.
    def coord(i, p):
        digits = []
        while i:
            i, d = divmod(i, p)
            digits.append(d)
        return (sum(v * p ** (-1 - j) for j, v in enumerate(digits)) + (p**0.5) % 1) % 1

    cols = []
    for a, b in [(2, 3), (5, 7), (11, 13), (17, 19), (23, 29), (31, 37)]:
        u = np.array([[coord(j, a), coord(j, b)] for j in range(1, 2049)])
        z = np.sqrt(-2 * np.log(u[:, 0])) * np.exp(2j * np.pi * u[:, 1])
        cols.extend([z.real, z.imag])
    v = np.array(cols)
    return np.c_[v, -v]


def eligible(pop):
    return [s for s in pop if np.isfinite(s.target[:12]).all()]


def estimates(records, matrices, exclude):
    coef = other.solve(matrices, exclude)
    rows = [r for r in records if r.person != exclude]
    scores = {}
    for e in rows:
        observed = e.target[:12] - e.history[-1]
        delta = 25 * other.independent(e, "first")[:12] @ coef
        err = observed - delta
        scores.setdefault(e.person, []).append(np.outer(err, err))
    k = (
        np.mean([np.mean(part, axis=0) for part in scores.values()], axis=0)
        + np.eye(12) * 1e-6
    )
    # Gaussian conditional independence at longer lags gives a product of
    # intervening correlations. There is no one-step recursion in this check.
    sd = np.sqrt(np.diag(k))
    rho = np.diag(k, 1) / (sd[1:] * sd[:-1])
    adj = np.eye(12)
    for i in range(12):
        for j in range(i + 1, 12):
            adj[i, j] = adj[j, i] = np.prod(rho[i:j])
    return coef, k, adj * np.outer(sd, sd)


def prediction(mu, k, z, prefix, indices):
    start = len(prefix)
    center = mu[start:]
    cov = k[start:, start:]
    if start:
        gain = k[start:, indices] @ np.linalg.inv(k[np.ix_(indices, indices)])
        center = center + gain @ (prefix[indices] - mu[indices])
        cov = cov - gain @ k[indices, start:]
    v = center[:, None] + np.linalg.cholesky(cov) @ z[: len(center)]
    # First hit or a separate no-hit state. Recover probability at each
    # horizon as the sum of probabilities in preceding bins.
    first = np.argmax(np.vstack([v >= 20, np.ones((1, v.shape[1]), bool)]), axis=0)
    return np.cumsum(np.bincount(first, minlength=len(center) + 1))[:-1] / len(first)


def verify(pop, params, expected, external):
    groups = {}
    z = points()
    for e in eligible(pop):
        person = e.person
        w, full, short = params[None if external else person]
        mean = 25 * other.independent(e, "timed")[:12] @ w
        y = e.target[:12] - e.history[-1]
        hit = next((j for j, q in enumerate(y) if q >= 20), 12)
        truth = (np.arange(12) >= hit).astype(float)
        p = prediction(mean, full, z, [], [])
        r = prediction(mean, short, z, [], [])
        items = {"rise20": {"full": p, "adjacent": r}}
        if hit >= 3:
            items["after15"] = {
                "full": prediction(mean, full, z, y[:3], [0, 1, 2]),
                "last": prediction(mean, full, z, y[:3], [2]),
                "adjacent": prediction(mean, short, z, y[:3], [2]),
                "frozen": (p[3:] - p[2]) / (1 - p[2]),
            }
        for key, models in items.items():
            for name, pred in models.items():
                by = groups.setdefault((key, name), {})
                loss = float(np.mean((truth[-len(pred) :] - pred) ** 2))
                by.setdefault(person, []).append(loss)
    checks = Counter()
    for (key, name), g in groups.items():
        values = expected[key]
        assert (
            values["people"] == len(g) and sum(map(len, g.values())) == values["starts"]
        )
        per_person = np.array([np.mean(g[i]) for i in sorted(g)])
        reference = groups[key, "full"]
        diff = np.array([np.mean(reference[i]) for i in sorted(g)]) - per_person
        checks[key] += values["starts"]
        np.testing.assert_allclose(
            per_person.mean(), values["models"][name]["score"], rtol=0, atol=6e-10
        )
        if name == "full":
            continue
        draw = np.random.default_rng(37202 if external else 37201)
        sample = draw.choice(diff, size=(5000, len(g)), replace=True)
        interval = np.percentile(sample.mean(axis=1), [2.5, 97.5])
        np.testing.assert_allclose(
            interval, values["full_minus"][name]["interval95"], rtol=0, atol=6e-10
        )
        assert int(np.sum(diff < 0)) == values["full_minus"][name]["improved"]
    print("forecasts checked", dict(checks), flush=True)


def check(brno, duke):
    table = json.loads(fit.RESULTS.read_bytes())
    dataset = fit.data.load(brno, "brno").single
    parts = other.matrices(dataset)
    development = eligible(dataset)
    params = {k: estimates(development, parts, k) for k in [None, *parts]}
    frozen = json.loads(fit.FIT.read_bytes())["fit"]
    np.testing.assert_allclose(params[None][0], frozen["weights"], atol=5e-12, rtol=0)
    np.testing.assert_allclose(params[None][1], frozen["second"], atol=1e-9, rtol=0)
    verify(dataset, params, table["brno"], False)
    verify(fit.data.load(duke, "duke").single, params, table["duke"], True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("brno", type=Path)
    cli.add_argument("duke", type=Path)
    args = cli.parse_args()
    check(args.brno, args.duke)
