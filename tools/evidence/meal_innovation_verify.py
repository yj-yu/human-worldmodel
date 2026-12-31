"""Rebuild the pulse update with augmented least squares and weighted quantiles.

Use the independent pandas CGMacros reader. For external records start
from the common sensor/food extracts and reconstruct the analysis window.
No calls into the update fit, prediction, coverage or scoring functions.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import meal_heart_verify as old
from .meal_heart_transfer_data import read_site

ROOT = Path(__file__).parent


def check(value, ref):
    np.testing.assert_allclose(value, ref, rtol=0, atol=1e-8)


def mass(ids):
    n = len(np.unique(ids))
    return np.array([1 / (n * np.count_nonzero(ids == person)) for person in ids])


def regression(person, errors, k):
    # Uncorrelated artificial observations impose the diagonal penalty.
    w = np.sqrt(mass(person))
    a = w[:, None] * errors[:, :k]
    x = np.vstack((a, np.diag(np.linalg.norm(a, axis=0) * np.sqrt(0.1))))
    y = np.vstack((w[:, None] * errors[:, k:], np.zeros((k, 4 - k))))
    return np.linalg.lstsq(x, y, rcond=None)[0]


def radii(person, errors):
    def radius(table):
        return np.quantile(
            abs(table), 0.9, axis=0, method="inverted_cdf", weights=mass(person)
        )

    corrected = errors[:, 1:].copy()
    for who in np.unique(person):
        idx = person == who
        corrected[idx] -= errors[idx, :1] @ regression(person[~idx], errors[~idx], 1)
    return (radius(errors[:, 1:]), radius(corrected))


def diagnostics(ids, session, y, predicted, updated, limits, ref):
    check([len(np.unique(ids)), len(ids)], [ref["participants"], ref["meals"]])

    def average(error):
        return old.group(ids, error).mean(axis=0)

    for k, v in updated.items():
        expected = ref[str(k * 30)]
        later = y[:, k:]
        control = {
            "ridge": predicted[:, k:],
            "last": np.tile(y[:, k - 1 : k], (1, 4 - k)),
            "average": np.tile(y[:, k - 1 : k] / 2, (1, 4 - k)),
        }
        check(average(abs(v - later)), expected["models"]["updated"]["errorByTime"])
        for name, baseline in control.items():
            old.verify_comparison(ids, later, baseline, v, expected["primary"][name])
    for name, limit, v in zip(
        ("ridge", "updated"), limits, (predicted[:, 1:], updated[1]), strict=True
    ):
        hit = abs(v - y[:, 1:]) <= limit
        saved = ref["30"]["bands"][name]
        check(average(hit), saved["coverage"])
        check(average(hit.all(axis=1)), saved["whole"])
    # Explicit ordered pairs. The donor's error is transferred first.
    same = []
    different = []
    group = []
    correction = updated[1] - predicted[:, 1:]
    for i, who in enumerate(ids):
        j = np.nonzero(
            (ids == who) & (session == session[i]) & (np.arange(len(ids)) != i)
        )[0]
        if len(j):
            group.append(who)
            same.append(abs(updated[1][i] - y[i, 1:]).mean())
            other = [abs(predicted[i, 1:] + correction[u] - y[i, 1:]).mean() for u in j]
            different.append(np.mean(other))
    if group:
        diff = old.group(np.array(group), np.array(same) - different)
        check(diff.mean(), ref["matching"]["delta"])


def development(archive, params, result):
    people, _, x, y = old.series(list(old.load_tables(archive)), False)
    pooled = old.regress(people, x, y)
    residual = y - pooled
    for k in (1, 2, 3):
        check(regression(people, residual, k), params["updates"][str(k)]["food"])
    check(radii(people, residual), [params["bands"][k] for k in ("ridge", "updated")])
    updated = {k: pooled[:, k:].copy() for k in (1, 2, 3)}
    widths = np.empty((2, len(x), 3))
    for who in np.unique(people):
        keep = people != who
        e = y[keep] - old.regress(people[keep], x[keep], y[keep])
        for k, forecast in updated.items():
            forecast[~keep] += residual[~keep, :k] @ regression(people[keep], e, k)
        widths[:, ~keep, :] = np.stack(radii(people[keep], e))[:, None, :]
    diagnostics(people, people, y, pooled, updated, widths, result)


def external(folder, key, model, book):
    samples, _ = read_site(folder, key)
    for mode in ["main", "narrow", "long", "strict", "anytime"]:
        meals = []
        for s in samples:
            if mode != "anytime" and not 5 <= s.time % 1440 // 60 < 11:
                continue
            if mode == "narrow" and not 268 <= s.meal[0] <= 712:
                continue
            readings = s.readings[1 if mode == "strict" else 0]
            base = readings[1 if mode == "long" else 0]
            y = np.array(readings[2]) - base
            if np.isfinite(y).all():
                phase = 2 * np.pi * (s.time % 1440) / 1440
                features = [base, np.sin(phase), np.cos(phase), *s.meal]
                meals.append((s.person, s.session, features, y))
        people, session, x, target = map(np.array, zip(*meals, strict=True))
        params = model["ridge"]
        original = np.r_[np.asarray(params["mean"])[None, :], params["slopes"]]
        estimate = old.predict(x, (params["center"], params["scale"], original))
        error = target - estimate
        new = {}
        for k in (1, 2, 3):
            weight = model["updates"][str(k)]["food"]
            new[k] = estimate[:, k:] + error[:, :k] @ weight
        bands = [model["bands"][k] for k in ("ridge", "updated")]
        diagnostics(people, session, target, estimate, new, bands, book[mode])
        net = model["neural"]
        z = (np.c_[x, target[:, 0]] - net["center"]) / net["scale"]
        models = []
        for w, b, u, c in net["networks"]:
            models.append(np.dot(np.tanh(np.dot(z, w) + b), u) + c)
        fitted = np.mean(models, axis=0) * net["sigma"] + net["mean"]
        check(
            old.group(people, abs(fitted - target[:, 1:])).mean(axis=0),
            book[mode]["30"]["models"]["neural"]["errorByTime"],
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("archive", "brno", "duke"):
        parser.add_argument(key, type=Path)
    opt = parser.parse_args()
    model = json.loads((ROOT / "meal_innovation_fit.json").read_text())
    scores = json.loads((ROOT / "meal_innovation_results.json").read_text())
    development(opt.archive, model, scores["cgmacros"])
    print("Checked grouped fits, bands and held-person estimates", flush=True)
    for key in ("brno", "duke"):
        external(getattr(opt, key), key, model, scores[key])
        print(key, "all windows agree", flush=True)
