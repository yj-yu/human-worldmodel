"""Post-score analysis specified in c6fc96c. Fixed calibration and test folds."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import rollout_data as data
    from . import rollout_model as model
    from . import rollout_score as score
    from . import rollout_train as train
else:
    import rollout_data as data
    import rollout_model as model
    import rollout_score as score
    import rollout_train as train

REPORT = train.HERE / "rollout_audit.json"
STRATA = (
    ("meal", "asleep", "remaining"),
    ("active", "recovery", "asleep", "remaining"),
)
PLAN = "c6fc96cbb32d8cd11a654ad40e64db809eb49bd2"


def labels(logs):
    """Use only released, through-horizon actions. No sensor values."""
    out = np.empty((len(logs), len(data.ENDPOINTS), 2), np.int8)
    for i, step in enumerate(data.ENDPOINTS):
        available = logs[:, :step]
        meal = available[:, :, 2].max(axis=1) > 0
        sleep = available[:, -1, 11] > 0
        now = available[:, -1, 6:11].max(axis=1) > 0
        before = available[:, :-1, 6:11].max(axis=(1, 2)) > 0
        out[:, i, 0] = np.select([meal, sleep], [0, 1], default=2)
        out[:, i, 1] = np.select([now, before, sleep], [0, 1, 2], default=3)
    return out


def contextual(errors, w, groups, pooled):
    table = np.empty((3, 2, 4))
    fallbacks = np.zeros_like(table, dtype=bool)
    for i, j in np.ndindex(3, 2):
        table[i, j, :] = pooled[i, j]
        for k in range(len(STRATA[j])):
            keep = groups[:, i, j] == k
            people = w.people[keep]
            if len(people) < 30 or len(np.unique(people)) < 4:
                fallbacks[i, j, k] = True
                continue
            _, inv, n = np.unique(people, return_counts=True, return_inverse=True)
            weight = 1 / (len(n) * n[inv])
            table[i, j, k] = score.quantile(weight, errors[keep, i, j])
    return table, fallbacks


def pick(table, groups):
    return np.take_along_axis(
        np.broadcast_to(table, (*groups.shape, 4)), groups[..., None], axis=-1
    )[..., 0]


def characterize(ids, error, radius):
    hit = error <= radius
    width = 2 * radius
    outside = np.maximum(error - radius, 0)
    interval_score = width + 20.0 * outside
    stats = score.person_mean(ids, np.stack((hit, width, interval_score), axis=1))
    return {
        "coverage": stats[:, 0].mean(),
        "width": stats[:, 1].mean(),
        "interval_score": stats[:, 2].mean(),
    }, stats


def cell(ids, diff, common, adaptive, backoff):
    n = len(np.unique(ids))
    a = {"people": n, "origins": len(ids)}
    if n < 5:
        return a
    base, x = characterize(ids, diff, common)
    update, y = characterize(ids, diff, adaptive)
    return {
        **a,
        "mae": score.person_mean(ids, diff).mean(),
        "pooled": base,
        "stratified": update,
        "fallback_origins": int(backoff.sum()),
        "coverage_change": float(np.mean(y[:, 0] - x[:, 0])),
        "score_change": score.contrast(y[:, 2] - x[:, 2]),
    }


def report(w, e, groups, radius, local, fallback, all_errors):
    means = {key: score.person_mean(w.people, diff) for key, diff in all_errors.items()}
    a = means["F"] - means["H"]
    b = means["ridge_F"] - means["ridge_H"]
    out = {
        "formula": "(F - H) GRU - (F - H) ridge",
        "difference": score.paired({"a": a, "b": b}, "a", "b"),
        "horizons": {},
    }
    for i, step in enumerate(data.ENDPOINTS):
        hold = {}
        for j, key in enumerate(["glucose", "pulse"]):
            hold[key] = {}
            for k, label in [(-1, "all"), *enumerate(STRATA[j])]:
                keep = np.ones(len(w.people), bool) if k == -1 else groups[:, i, j] == k
                hold[key][label] = cell(
                    w.people[keep],
                    e[keep, i, j],
                    radius[keep, i, j],
                    local[keep, i, j],
                    fallback[keep, i, j],
                )
        out["horizons"][str(5 * step)] = hold
    return out


def analyze(w, folder):
    stamp = train.signature(w)
    groups = labels(w.logs[:, data.HISTORY :])
    errors = {
        key: np.full(w.targets.shape, np.nan)
        for key in ("F", "H", "ridge_F", "ridge_H")
    }
    pooled, adaptive = [np.full(w.targets.shape, np.nan) for _ in range(2)]
    fallback = np.zeros(w.targets.shape, dtype=bool)
    for k in range(7):
        _, cal, test = model.split(w.people, k)
        item = json.loads((folder / f"fit-{k}.json").read_text())
        if item.get("split_digest") != stamp or item["fold"] != k:
            raise ValueError("fold mismatch")
        ensemble, linear = train.restore(item)
        c = w.subset(cal)
        ce = np.abs(score.endpoint(ensemble, model.assemble(c)) - c.targets)
        q = score.quantile(c.weights(), ce)
        table, flags = contextual(ce, c, groups[cal], q)
        pooled[test] = q
        adaptive[test] = pick(table, groups[test])
        fallback[test] = pick(flags, groups[test])
        a = w.subset(test)
        x = model.assemble(a)
        for mode in ("F", "H"):
            u = x * model.policy(mode)
            errors[mode][test] = np.abs(score.endpoint(ensemble, u) - a.targets)
            errors["ridge_" + mode][test] = np.abs(
                model.linear_predict(linear[mode], u) - a.targets
            )
        print("audit", k, flush=True)
    if not all(np.isfinite(arr).all() for arr in [pooled, adaptive, *errors.values()]):
        raise ValueError("missing rows")
    return report(w, errors["F"], groups, pooled, adaptive, fallback, errors)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("folds", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    folder = train.private(args.folds)
    if train.FIT.read_bytes() != (folder / "fit-7.json").read_bytes():
        raise ValueError("full fit mismatch")
    w, _ = data.brno(args.directory)
    audit = score.clean(
        {
            "follow_up": PLAN,
            "fit_sha256": sha256(train.FIT.read_bytes()).hexdigest(),
            **analyze(w, folder),
        }
    )
    record = json.loads(score.INTERNAL.read_text())["calibration"]["F"]["coverage"]
    for i, h in enumerate(("30", "60", "120")):
        for j, channel in enumerate(("glucose", "pulse")):
            if (
                record[i][j]
                != audit["horizons"][h][channel]["all"]["pooled"]["coverage"]
            ):
                raise ValueError("different pooled coverage")
    text = json.dumps(audit, sort_keys=True, allow_nan=False, indent=2) + "\n"
    print(audit["difference"]["joint"])
    if args.check:
        if REPORT.read_text() != text:
            raise SystemExit("different results")
    else:
        REPORT.write_text(text)


if __name__ == "__main__":
    main()
