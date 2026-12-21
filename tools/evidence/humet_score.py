"""Equal-person evaluation and grouped refitting for the two lunch forecasts."""

from __future__ import annotations

import numpy as np

if __package__:
    from . import humet_data as data
    from . import humet_model as model
else:
    import humet_data as data
    import humet_model as model

SEED = 20261221
REPEATS = 10_000


def gap(lunch):
    return lunch["B"] - lunch["A"]


def forecast_gap(paths, key):
    return np.maximum(paths["B"][key], 0) - np.maximum(paths["A"][key], 0)


def target_gap(a):
    return model.truth(a, "B") - model.truth(a, "A")


def main_errors(a, paths):
    y = target_gap(a)[..., 0]
    return {k: np.abs(forecast_gap(paths, k)[..., 0] - y).mean(-1) for k in paths["A"]}


def paired(diff):
    return {
        "difference": diff.mean(),
        "wins": (diff < -1e-10).sum(),
        "ties": (np.abs(diff) <= 1e-10).sum(),
        "n": len(diff),
    }


def scores(y, paths):
    """Participant x forecast hour x output. 'paths' have already been floored."""
    absolute = {k: np.abs(path - y) for k, path in paths.items()}
    diff = absolute["memory"] - absolute["refit"]
    return {
        "observed": y.mean(0),
        "predicted": {k: p.mean(0) for k, p in paths.items()},
        "mae": {k: v.mean((0, 1)) for k, v in absolute.items()},
        "hourly_mae": {k: v.mean(0) for k, v in absolute.items()},
        "memory_minus_refit": {
            "overall": [paired(v.mean(1)) for v in diff.transpose(2, 0, 1)],
            "hourly": diff.mean(0),
        },
    }


def stability(matrices):
    out = {}
    for key, w in matrices.items():
        radius = np.abs(np.linalg.eigvals(w[:, 1:4, :])).max(-1)
        out[key] = [radius.min(), radius.max()]
    return out


def episode(a, name, paths):
    return {
        "onset": model.observe(a, name)[0].mean(0),
        "raw_negative": {k: (p < 0).sum((0, 1)) for k, p in paths.items()},
        **scores(model.truth(a, name), {k: np.maximum(p, 0) for k, p in paths.items()}),
    }


def by_visit(a, paths):
    y = target_gap(a)
    p = {k: forecast_gap(paths, k) for k in paths["A"]}
    onset = (model.observe(a, "B")[0] - model.observe(a, "A")[0])[:, None, :]
    return {
        "level": scores(y, p),
        "change": scores(y - onset, {k: v - onset for k, v in p.items()}),
        "episodes": {key: episode(a, key, part) for key, part in paths.items()},
    }


def resampled(sums, a, counts):
    """One row per resample. Train without any copies of the subject being predicted."""
    weighted = sums.weighted(model.held_out(counts))
    y = target_gap(a)[..., 0]
    result = []
    for memory in (True, False):
        w = model.fit(weighted, memory)
        pred = {}
        for name in ("A", "B"):
            ep = data.EPISODES[name]
            pred[name] = model.predict(w, *model.observe(a, name), ep)[0][..., 0]
        mae = np.abs(gap(pred) - y).mean(-1)
        result.append((mae * counts).sum(-1) / counts.sum(-1))
    return np.stack(result, axis=-1)


def intervals(x):
    return np.percentile(x, [2.5, 97.5], axis=0)


def sensitivity(a, paths, repeats=REPEATS):
    n = len(a)
    errors = main_errors(a, paths)
    diff = errors["memory"] - errors["refit"]
    draws = np.random.default_rng(SEED).integers(n, size=(repeats, n))
    counts = np.eye(n)[draws].sum(1)
    valid = counts[(counts > 0).sum(1) >= 3]
    if not len(valid):
        raise ValueError("No eligible resamples")
    sums = model.statistics(a)
    fixed = valid @ diff / n
    re = np.concatenate(
        [resampled(sums, a, valid[i : i + 128]) for i in range(0, len(valid), 128)]
    )
    refitted = re[:, 0] - re[:, 1]
    point = resampled(sums, a, np.ones((1, n)))[0]
    np.testing.assert_allclose(
        point, [errors[k].mean() for k in ("memory", "refit")], rtol=1e-11, atol=1e-11
    )
    drop = resampled(sums, a, 1 - np.eye(n))
    influence = drop[:, 0] - drop[:, 1]
    return {
        **paired(diff),
        "refit_95": intervals(refitted),
        "fixed_95": intervals(fixed),
        "refit_model_95": intervals(re).T,
        "repeats": repeats,
        "omitted": repeats - len(valid),
        "seed": SEED,
        "drop_one_range": [influence.min(), influence.max()],
        "drop_one_favors_memory": (influence < 0).sum(),
    }


def transfer(a):
    results = {}
    for name, exclude in (("B", ("B", "cycling")), ("A", ("A",))):
        p, w = model.validate(a, exclude=exclude, names=(name,))
        results[name] = {
            "excluded": list(exclude),
            "stability": stability(w),
            **episode(a, name, p[name]),
        }
    return results


def directions(a, paths, repeats=REPEATS):
    """Exploratory, added after viewing the mean gap at one and three hours."""
    n = len(a)
    y = target_gap(a)[..., 0]
    draws = np.random.default_rng(SEED).integers(n, size=(repeats, n))
    intervals_of_means = intervals(y[draws].mean(1))
    return {
        "observed_positive": (y > 0).sum(0),
        "observed_negative": (y < 0).sum(0),
        "negative_at_one_positive_at_three": ((y[:, 0] < 0) & (y[:, 2] > 0)).sum(),
        "observed_mean_95": intervals_of_means.T,
        "predicted_positive": {
            k: (forecast_gap(paths, k)[..., 0] > 0).sum(0) for k in paths["A"]
        },
    }
