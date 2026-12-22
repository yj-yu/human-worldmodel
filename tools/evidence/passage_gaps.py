"""Fixed-mask outages on all original isolated complete postmeal starts.

Run with one BLAS thread. Keep both approved input releases outside the
checkout. Only person-averaged errors and design checks are written.
See PASSAGE_GAPS_PROTOCOL.md.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from scipy.special import ndtri
from scipy.stats import qmc

from human_worldmodel.learning import _passage as core

if __package__:
    from . import passage_score as origin
else:
    import passage_score as origin

fit = origin.fit
PLAN = "2120f437ae921c000d3bd6da6845a5a55e656f57"
ENGINE = "6c00cc4c2ac7725297318d316e7068c1214544f1"
DEST = Path(__file__).with_suffix(".json")
AT = 3
RISE = 20
FULL = (0, 1, 2)
MASKS = {"middle": (0, 2), "early": (2,), "last": (0, 1)}
REPS = 10000
SOBOL = 38293


def fill(known, values):
    """Shortcut. All levels are differences from the premeal reading."""
    if known == (0, 2):
        a, b = values.T
        return np.column_stack((a, (a + b) / 2, b))
    if known == (2,):
        return values * np.arange(1, 4) / 3
    if known == (0, 1):
        return values[:, [0, 1, 1]]
    raise ValueError("Unknown outage")


def conditional(mean, lower, known, values):
    mu, l = core.given(mean, lower, known, values)
    idx = [i for i in range(core.STEPS) if i not in known]
    # Verify the reordered innovations with a direct covariance calculation.
    obs = list(known)
    k = lower @ lower.T
    gain = np.linalg.solve(k[np.ix_(obs, obs)], k[np.ix_(obs, idx)]).T
    other = mean[:, idx] + (values - mean[:, obs]) @ gain.T
    cov = k[np.ix_(idx, idx)] - gain @ k[np.ix_(obs, idx)]
    if not (
        np.allclose(other, mu, atol=1e-9, rtol=0)
        and np.allclose(cov, l @ l.T, atol=1e-9, rtol=0)
    ):
        raise ValueError("Inconsistent conditional moments")
    expected = np.empty_like(mean)
    expected[:, known] = values
    expected[:, idx] = mu

    def cumulative(draws=None):
        p = np.empty_like(expected)
        p[:, known] = values >= RISE
        p[:, idx] = core.cumulative(mu, core.offsets(l, draws), RISE)
        return np.maximum.accumulate(p, axis=1)

    return expected, cumulative


def predict(mean, lower, known, values, sobol=None):
    """The caller never supplies a hidden value to either method."""
    out = {}
    for label, seen, x in [
        ("integrate", known, values),
        ("fill", FULL, fill(known, values)),
    ]:
        expected, probs = conditional(mean, lower, seen, x)
        out[label] = (expected, probs())
        if sobol is not None:
            out[label + "_sobol"] = (expected, probs(sobol))
    return out


def folds_for(design, folds, sobol):
    out = {key: {} for key in MASKS}
    shared = {}

    def save(d, key, mask, values):
        dst = d.setdefault(
            key, tuple(np.full_like(design.target, np.nan) for _ in values)
        )
        for a, v in zip(dst, values, strict=True):
            if np.isfinite(a[mask]).any():
                raise ValueError("Multiple predictions at one origin")
            a[mask] = v

    for person, params in folds.items():
        mask = (
            design.ids == person
            if person is not None
            else np.ones(len(design.ids), bool)
        )
        if not mask.any():
            continue
        mu = 25 * (design.x[mask] @ params.readout)
        lower = core.factor(params.second)
        observed = design.target[mask, :AT]
        base = core.cumulative(mu, core.offsets(lower), RISE)
        save(shared, "origin", mask, (mu, base))
        levels, visit = conditional(mu, lower, FULL, observed)
        save(shared, "recover", mask, (levels, visit()))
        for key, known in MASKS.items():
            check = sobol if key == "middle" else None
            pred = predict(mu, lower, known, observed[:, known], check)
            for label, values in pred.items():
                save(out[key], label, mask, values)
    return {key: {**records, **shared} for key, records in out.items()}


def summarize(ids, target, groups, seed):
    truth = fit.visits(target, RISE)
    people, index, counts = np.unique(ids, return_inverse=True, return_counts=True)
    n = len(people)
    weights = fit.equal_weight(ids)
    samples = np.random.default_rng(seed).integers(n, size=(REPS, n))
    bins = [2, 5, 11]

    def contrast(delta):
        return {
            "delta": float(delta.mean()),
            "lower": int((delta < 0).sum()),
            "equal": int((delta == 0).sum()),
            "leave_one": np.quantile((delta.sum() - delta) / (n - 1), [0, 1]).tolist(),
            "interval95": np.quantile(
                delta[samples].mean(axis=1), [0.025, 0.975]
            ).tolist(),
        }

    def rmse(e):
        return float(np.sqrt(weights @ (e**2).mean(axis=1)))

    def score(key, records):
        models = {}
        errors = {}
        hidden = [i for i in FULL if i not in MASKS[key]]
        for label, (pred, cdf) in records.items():
            if (
                not np.isfinite(pred).all()
                or not np.isfinite(cdf).all()
                or (np.diff(cdf, axis=1) < 0).any()
                or cdf.min() < 0
                or cdf.max() > 1
            ):
                raise ValueError("Missing or inconsistent predictions")
            loss = (cdf - truth) ** 2
            errors[label] = (
                np.bincount(index, weights=loss[:, AT:].mean(axis=1)) / counts
            )
            models[label] = {
                "score": float(errors[label].mean()),
                "predicted": (weights @ cdf[:, bins]).tolist(),
                "brier": (weights @ loss[:, bins]).tolist(),
                "future_rmse": rmse(pred[:, AT:] - target[:, AT:]),
            }
            if label != "recover":
                models[label]["hidden_rmse"] = rmse(pred[:, hidden] - target[:, hidden])
        main = errors["integrate"] - errors["fill"]
        result = {
            "models": models,
            "integrate_minus_fill": contrast(main),
            "recover_minus_integrate": contrast(
                errors["recover"] - errors["integrate"]
            ),
        }
        if key == "middle":
            reference = errors["integrate_sobol"] - errors["fill_sobol"]
            result["sobol_delta"] = float(reference.mean())
            result["numerical_shift"] = float((reference - main).mean())
        return result

    return {
        "people": n,
        "starts": len(ids),
        "seed": seed,
        "observed": (weights @ truth[:, bins]).tolist(),
        "masks": {key: score(key, rows) for key, rows in groups.items()},
    }


def study(brno, duke):
    training = fit.data.load(brno, "brno").single
    tr = fit.Development(training)
    frozen = origin.locked(tr)
    draws = ndtri(qmc.Sobol(d=core.STEPS, scramble=True, seed=SOBOL).random_base2(15))
    result = {
        "plan": PLAN,
        "engine": ENGINE,
        "fit_sha256": origin.DIGEST,
        "threshold": RISE,
        "paths": len(core.normals()),
        "sobol": len(draws),
        "sobol_seed": SOBOL,
        "bootstrap": REPS,
        "minutes": [15, 30, 60],
        "units": "Cumulative probabilities and squared errors. CGM RMSE in mg/dL.",
    }
    for site, seed in [("brno", 38291), ("duke", 38292)]:
        if site == "brno":
            design = origin.Design.build(training, False)
            folds = {i: tr.estimate(i) for i in tr.base.ids}
        else:
            design = origin.Design.build(fit.data.load(duke, site).single, False)
            folds = {None: frozen}
        groups = folds_for(design, folds, draws)
        result[site] = summarize(design.ids, design.target, groups, seed)
        print(
            site,
            result[site]["starts"],
            result[site]["masks"]["middle"]["integrate_minus_fill"],
            flush=True,
        )
    return origin.rounded(result)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("brno", type=Path)
    cli.add_argument("duke", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    fit.base.write(DEST, study(args.brno, args.duke), args.check)
