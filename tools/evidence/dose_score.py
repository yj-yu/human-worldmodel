"""Fixed-target effects of seeing nutrients and early sensor updates."""

from __future__ import annotations

import json
from hashlib import sha256

import numpy as np

if __package__:
    from . import dose_data as meals
    from . import rollout_model as model
else:
    import dose_data as meals
    import rollout_model as model

d, train = meals.d, meals.train
SEED = 20261221
S = meals.SHIFT
H = d.HISTORY
ISSUES = ("first", "clock", "new")
DIFF = (
    ("new", "clock"),
    ("new", "first"),
    ("clock", "first"),
    ("first", "first_without"),
    ("clock", "clock_without"),
    ("new", "new_without"),
    ("first", "hold_first"),
    ("clock", "hold_first"),
    ("new", "hold_first"),
    ("clock", "hold_new"),
    ("new", "hold_new"),
    ("new_without", "clock_without"),
    ("new_without", "first_without"),
)


def features(w, issue, mask_dose=False):
    """Read past measurements and diary separately. Do not use labels."""
    if issue not in ISSUES:
        raise ValueError("issue name")
    lag = 0 if issue == "first" else S
    prefix = w.readings[:, lag : H + lag].copy()
    if issue == "clock":
        prefix[:, H - S :] = np.nan
    sensor = model.sensors(prefix, d.STEPS - lag)
    x = np.concatenate((w.logs[:, lag:], sensor), axis=-1)
    index = H - lag
    if not (x[:, index, 2] == 1).all() or not (x[:, index, 13] == 1).all():
        raise ValueError("expected a known-dose onset")
    if mask_dose:
        x[:, index, 3:6] = 0
        x[:, index, 13] = 0
    return x, np.array(meals.AGES) - lag - 1


def predict(ensemble, w):
    out = {}
    for issue in ISSUES:
        for masked in (False, True):
            x, where = features(w, issue, masked)
            name = issue + ("_without" if masked else "")
            out[name] = model.predict(ensemble, x)[:, where]
    for name, lag in (("first", 0), ("new", S)):
        last = w.readings[:, H + lag - 1].astype(np.float64)
        out["hold_" + name] = np.repeat(last[:, None], len(meals.AGES), axis=1)
    return out


def folds(index, site, root, signature):
    paths = json.loads((train.HERE / "composition_fits.json").read_bytes())
    expected = paths["fits"]["all"]["sha256"]
    n = index.windows.people
    for f in range(7) if site == "brno" else (7,):
        test = model.split(n, f)[2] if f < 7 else np.ones(len(n), bool)
        path = root / f"fit-{f}.json" if f < 7 else train.FIT
        raw = path.read_bytes()
        meals.require(sha256(raw).hexdigest() == expected[f], "checkpoint hash")
        fit = json.loads(raw)
        meals.require(fit["fold"] == f, "wrong checkpoint")
        if f < 7:
            meals.require(fit["split_digest"] == signature, "source digest")
        if test.any():
            yield test, train.restore(fit)[0]


def run(index, site, root, signature):
    out = {}
    count = np.zeros(len(index.dose), int)
    for test, ensemble in folds(index, site, root, signature):
        count[test] += 1
        pred = predict(ensemble, index.windows.subset(test))
        for name, x in pred.items():
            if name not in out:
                out[name] = np.full_like(index.targets, np.nan, dtype=np.float64)
            out[name][test] = x
    meals.require((count == 1).all(), "fold membership")
    meals.require(all(np.isfinite(x).all() for x in out.values()), "missing estimate")
    return out


def boot(n):
    a = np.random.default_rng(SEED).integers(n, size=(10000, n))
    return np.stack([(a == i).sum(1) for i in range(n)], axis=1).astype(float) / n


def by_person(ids, arr):
    return np.stack([arr[ids == k].mean(0) for k in np.unique(ids)])


def delta(a, resamples):
    n, h, k = a.shape
    b = resamples @ a.reshape(n, h * k)
    return {
        "mean": a.mean(0),
        "lower": np.percentile(b, 2.5, axis=0).reshape(h, k),
        "upper": np.percentile(b, 97.5, axis=0).reshape(h, k),
        "lower_count": (a < 0).sum(0),
        "higher_count": (a > 0).sum(0),
    }


def summarize(index, output, mask):
    ids = index.windows.people[mask]
    n = len(np.unique(ids))
    summary = {"bins": len(ids), "people": n}
    if n < 10:
        return summary
    y = index.targets[mask].astype(np.float64)

    def average(v):
        return by_person(ids, v)

    weights = boot(n)
    x = {k: v[mask] for k, v in output.items()}
    mae = {k: average(np.abs(v - y)) for k, v in x.items()}
    summary["mae"] = {k: v.mean(0) for k, v in mae.items()}
    summary["contrasts"] = {}
    for a, b in DIFF:
        change = x[a] - x[b]
        summary["contrasts"][f"{a}_minus_{b}"] = {
            "error": delta(mae[a] - mae[b], weights),
            "shift": average(change).mean(0),
            "absolute_shift": average(np.abs(change)).mean(0),
        }
    first = mae["first"] - mae["first_without"]
    new = mae["new"] - mae["new_without"]
    summary["nutrient_delta_new_minus_first"] = delta(new - first, weights)
    return summary


def groups(sample):
    carbs = sample.dose[:, 0]
    return {
        "all": np.ones(len(carbs), bool),
        "without_later_meals": ~sample.windows.logs[:, H + 1 :, 2].astype(bool).any(1),
        "below_50": carbs < 50,
        "50_to_100": (carbs >= 50) & (carbs < 100),
        "100_or_more": carbs >= 100,
        "first_half_bin": sample.timing < 150,
        "second_half_bin": sample.timing >= 150,
    }
