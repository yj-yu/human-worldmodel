"""A common residual and a separate response to repeating an action."""

from __future__ import annotations

from dataclasses import dataclass
from itertools import combinations

import numpy as np

if __package__:
    from . import meal_repeats as repeat
else:
    import meal_repeats as repeat

SEED = 20261223


@dataclass(frozen=True)
class Weights:
    common: float
    detail: float
    gain: float


def fit(x):
    """For each test pair, hide its two first measurements for the common fit."""
    repeat.validate(x)
    rows = []
    for i, person in enumerate(x):
        means = repeat.means(np.delete(x, i, axis=0))
        residual = person - means[:, None, :]
        available = np.isfinite(person[:, 0, 0])
        stats = []
        for a, b in repeat.contrasts(person):
            use = available.copy()
            use[[a, b]] = False
            if use.any():
                pooled = residual[use, 0].mean(axis=0)
                delta = residual[[a, b], 1]
                stats.append(((pooled * delta).mean(), (pooled**2).mean()))
        if stats:
            rows.append(np.mean(stats, axis=0))
    if not rows:
        raise ValueError("Need other foods in training")
    cross, energy = np.mean(rows, axis=0)
    common = np.clip(cross / (energy + repeat.PENALTY), 0, 1)
    fixed = repeat.fit(x)
    return Weights(
        float(common), float(fixed["shrink"][0]), float(fixed["scale"][0])
    ), len(rows)


def offsets(prior, seen):
    if (
        prior.shape != seen.shape
        or seen.ndim < 2
        or not np.isfinite(seen).all()
        or not np.isfinite(prior).all()
    ):
        raise ValueError("Incomplete history")
    return (seen - prior).mean(axis=0) if len(seen) else np.zeros(seen.shape[1:])


def predict(prior, seen, target, w):
    """The new meal branch. Shared terms are independent of the target."""
    avg = offsets(prior, seen)
    if (
        seen.ndim != 3
        or seen.shape[1:] != target.shape[1:]
        or not np.isfinite(target).all()
    ):
        raise ValueError("Unmatched readings")
    n = len(seen)
    if not n:
        return {"mean": target, "common": target.copy()}
    g = np.array(
        [
            repeat.gain(prior[:, s], seen[:, s], np.ones(n, dtype=bool))
            for s in range(seen.shape[1])
        ]
    )
    return {
        "zero": np.zeros_like(target),
        "mean": target,
        "historyMean": np.broadcast_to(seen.mean(axis=0), target.shape),
        "common": target + w.common * avg,
        "fullOffset": target + avg,
        "detailWeight": target + w.detail * avg,
        "gain": target * (1 + g[:, None]),
        "scaledGain": target * (1 + w.gain * g[:, None]),
    }


def repeated(prior, seen, w):
    avg = offsets(prior, seen)
    residual = seen - prior
    return {
        "mean": prior,
        "copy": seen,
        "shrink": prior + w.detail * residual,
        "common": prior + w.common * avg,
        "separate": prior + w.common * avg + w.detail * (residual - avg),
    }


def reference(x, keep):
    """The site estimate pools two sensors per contributor, then contributors."""
    obs = x[keep]
    valid = np.isfinite(obs).all(axis=(2, 3))
    count = valid.sum(axis=0)
    pooled = np.where(valid[:, :, None], obs.mean(axis=2), 0).sum(axis=0) / np.maximum(
        1, count[:, None]
    )
    pooled[count < 5] = np.nan
    return np.repeat(pooled[:, None, :], 2, axis=1), count


def loss(v, y, pairs=None):
    """All estimates in one person's log. Axis 1 is history device."""
    if (
        v.shape != y.shape
        or v.ndim != 3
        or len(y) < 2
        or not (np.isfinite(v).all() and np.isfinite(y).all())
    ):
        raise ValueError("Need aligned outcomes")
    if pairs is None:
        pairs = list(combinations(range(len(y)), 2))
    left, right = np.asarray(pairs).T
    e = v - y
    diff = e[right] - e[left]
    return np.mean(np.abs(e), axis=(0, 2)), np.mean(np.abs(diff), axis=(0, 2))


@dataclass(frozen=True)
class Scores:
    people: int
    meals: int
    pairs: int
    by_person: dict[str, np.ndarray]  # person, sensor arrangement, task, direction


def check_contrast(estimates, ref, keys):
    # Adjacent differences determine every possible difference.
    baseline = np.diff(estimates[ref], axis=0)
    for key in keys:
        if not np.allclose(
            np.diff(estimates[key], axis=0), baseline, atol=1e-10, rtol=0
        ):
            raise ArithmeticError("A common change altered a contrast")


def grade(guesses, y, pairs=None):
    return {
        k: np.array([loss(v, y, pairs), loss(v, y[:, ::-1], pairs)])
        for k, v in guesses.items()
    }


def collect(rows, n_meals, n_pairs):
    return Scores(
        len(rows),
        n_meals,
        n_pairs,
        {k: np.stack([x[k] for x in rows]) for k in rows[0]} if rows else {},
    )


def lunches(r, w, *, include_prior=False, clean_site=False, donor=True):
    rows = []
    n_pairs = n_meals = 0
    eligible = r.later_lunches()
    for i in np.flatnonzero(eligible.sum(axis=1) >= 2):
        if not include_prior and r.developed[i]:
            continue
        keep = np.arange(len(eligible)) != i
        if clean_site:
            keep &= ~r.developed
        base, _ = reference(r.panel.first, keep)
        menu, support = reference(r.lunches, keep)
        test = eligible[i] & (support >= 5)
        n = np.count_nonzero(test)
        if n < 2 or not np.isfinite(base).all():
            continue
        pred = predict(base, r.panel.first[i], menu[test], w)
        check_contrast(pred, "mean", ("common", "fullOffset", "detailWeight"))
        y = r.lunches[i, test]
        errors = grade(pred, y)
        if donor:
            old = r.panel.first[keep & r.complete()]
            if len(old) < 5:
                raise ValueError("Few donors")
            # Calculate loss for each donor before averaging.
            forecasts = menu[test][None] + w.common * (old - base).mean(axis=1)[:, None]
            errors["other"] = np.mean(
                [grade({"k": f}, y)["k"] for f in forecasts], axis=0
            )
        rows.append(errors)
        n_meals += n
        n_pairs += n * (n - 1) // 2
    return collect(rows, n_meals, n_pairs)


def breakfasts(r, w):
    rows = []
    for i in np.flatnonzero(r.repeated()):
        base, _ = reference(r.panel.first, np.arange(len(r.starts)) != i)
        forecasts = repeated(base, r.panel.first[i], w)
        check_contrast(forecasts, "mean", ("common",))
        check_contrast(forecasts, "shrink", ("separate",))
        # Each baseline breakfast receives one vote per alternative.
        pairs = [(0, j) for j in (1, 2, 3)]
        y = r.panel.later[i]
        errors = grade(forecasts, y, pairs)
        refs = [k for pair in pairs for k in pair]
        for k, v in forecasts.items():
            for j, t in enumerate((y, y[:, ::-1])):
                errors[k][j, 0] = np.abs(v[refs] - t[refs]).mean(axis=(0, 2))
        rows.append(errors)
    return collect(rows, 4 * len(rows), 3 * len(rows))


def change(new, ref):
    costs = new - ref
    rng = np.random.default_rng(SEED)
    resampled = costs[rng.integers(len(costs), size=(10000, len(costs)))].mean(axis=1)
    return {
        "change": costs.mean(),
        "limits": np.quantile(resampled, [0.025, 0.975]),
        "improved": int((costs < -1e-10).sum()),
        "tied": int((np.abs(costs) <= 1e-10).sum()),
    }


def summary(scores, model="common", reference_model="mean"):
    if scores.people < 5:
        return {"omitted": "Fewer than five participants"}
    by = scores.by_person
    out = {"people": scores.people, "meals": scores.meals, "pairs": scores.pairs}
    for j, sensor in enumerate(("same", "switched")):
        view = {}
        for h, task in enumerate(("level", "contrast")):
            costs = {k: x[:, j, h].mean(axis=1) for k, x in by.items()}
            table = {k: x.mean() for k, x in costs.items()}
            deltas = {
                k: change(costs[model], x) for k, x in costs.items() if k != model
            }
            view[task] = {"mae": table, "comparison": deltas[reference_model]}
            if task == "level":
                view[task]["vsOthers"] = deltas
            view[task]["byHistorySensor"] = {
                tag: {k: x[:, j, h, q].mean() for k, x in by.items()}
                for q, tag in enumerate(("dexcom", "libre"))
            }
        out[sensor] = view
    return out


def omission(r, w):
    effects = []
    for i in range(len(r.starts)):
        scores = lunches(r.subset(np.arange(len(r.starts)) != i), w, donor=False)
        if scores.people < 5:
            raise ValueError("Too few test recipients")
        z = scores.by_person
        effects.append((z["common"][:, 1, 0] - z["mean"][:, 1, 0]).mean())
    return [min(effects), max(effects)]
