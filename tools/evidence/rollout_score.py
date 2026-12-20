"""Reproduce paired grouped estimates with no row-level public output."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import rollout_data as data
    from . import rollout_model as model
    from . import rollout_train as train
else:
    import rollout_data as data
    import rollout_model as model
    import rollout_train as train

INTERNAL = train.HERE / "rollout_scores.json"
TRANSFER = train.HERE / "rollout_transfer.json"
SEED = 20261220


def person_mean(ids, arr):
    """Every person receives one vote, even with many windows or sessions."""
    keys = np.unique(ids)
    return np.stack([arr[ids == k].mean(axis=0) for k in keys])


def quantile(weights, values, q=0.9):
    result = np.empty(values.shape[1:])
    for loc in np.ndindex(result.shape):
        x = values[(slice(None), *loc)]
        order = np.argsort(x, kind="stable")
        i = np.searchsorted(np.cumsum(weights[order]), q * weights.sum())
        result[loc] = x[order[min(i, len(order) - 1)]]
    return result


def contrast(diff):
    means = np.empty(10000)
    # Store only uncertainty for a group mean, not individual scores.
    ix = np.random.default_rng(SEED).integers(
        0, len(diff), size=(len(means), len(diff))
    )
    means[:] = diff[ix].mean(axis=1)
    return {
        "delta": diff.mean(),
        "interval": np.percentile(means, [2.5, 97.5]),
        "improved": int((diff < 0).sum()),
        "tied": int((diff == 0).sum()),
    }


def joint(maes):
    return (maes / data.SCALE).mean(axis=(-2, -1))


def paired(scores, a, b):
    gap = scores[a] - scores[b]
    return {
        "joint": contrast(joint(gap)),
        "glucose": contrast(gap[:, :, 0].mean(axis=1)),
        "pulse": contrast(gap[:, :, 1].mean(axis=1)),
        "horizon_mae_delta": gap.mean(axis=0),
    }


def breakdown(ids, mode, logs):
    # Classify the entire two-hour schedule. A subgroup can include
    # windows where activity starts after an early endpoint.
    meals = logs[:, :, 2].max(axis=1) > 0
    activity = logs[:, :, 6:11].max(axis=(1, 2)) > 0
    sleep = logs[:, :, 11].max(axis=1) > 0
    n = meals.astype(int) + activity.astype(int) + sleep.astype(int)
    out = {}
    for key, sel in (
        ("no_entry", n == 0),
        ("meal_only", meals & (n == 1)),
        ("activity_only", activity & (n == 1)),
        ("sleep_only", sleep & (n == 1)),
        ("multiple", n > 1),
    ):
        k = len(np.unique(ids[sel]))
        if k == 0:
            continue
        out[key] = {"origins": int(sel.sum()), "people": k}
        if k < 5:
            continue
        by_person = {
            name: person_mean(ids[sel], values[sel]) for name, values in mode.items()
        }
        out[key].update(
            {
                "mae": {
                    name: value.mean(axis=(0, 1)) for name, value in by_person.items()
                },
                "F-H": paired(by_person, "F", "H"),
                "F-T": paired(by_person, "F", "T"),
                "F-ridge_F": paired(by_person, "F", "ridge_F"),
            }
        )
    return out


def summarize(w, predicted, radii=None):
    if not np.isfinite(w.targets).all() or any(
        not np.isfinite(v).all() or v.shape != w.targets.shape
        for v in predicted.values()
    ):
        raise ValueError("unfilled target or prediction")
    errors = {key: np.abs(values - w.targets) for key, values in predicted.items()}
    means = {key: person_mean(w.people, diff) for key, diff in errors.items()}
    report = {
        "axis": ["glucose_mg_dL", "pulse_bpm"],
        "minutes": [30, 60, 120],
        "bootstrap_seed": SEED,
        "methods": {
            k: {
                "mae": v.mean(axis=(0, 1)),
                "joint": joint(v).mean(),
                "by_horizon": v.mean(axis=0),
            }
            for k, v in means.items()
        },
        "paired": {
            f"{a}-{b}": paired(means, a, b)
            for a, b in [
                *(
                    ("F", b)
                    for b in ("H", "T", "M", "A", "ridge_F", "hold", "delayed")
                    if b in means
                ),
                ("H", "ridge_H"),
                ("H", "hold"),
                ("ridge_F", "ridge_H"),
            ]
        },
        "schedule": breakdown(w.people, errors, w.logs[:, data.HISTORY :]),
    }
    if radii is not None:
        report["calibration"] = {}
        for name, width in radii.items():
            if not np.isfinite(width).all() or np.any(width < 0):
                raise ValueError("missing radii")
            report["calibration"][name] = {
                "nominal": 0.9,
                "participant_mean_radius": person_mean(w.people, width).mean(axis=0),
                "coverage": person_mean(w.people, errors[name] <= width).mean(axis=0),
            }
    return report


def endpoint(ensemble, x):
    return model.predict(ensemble, x)[:, np.subtract(data.ENDPOINTS, 1)]


def predict(weights, w, external=False):
    ensemble, linear = train.restore(weights)
    x = model.assemble(w)
    outputs = {}
    for mode in ("F", "H", "T") if external else model.MODES:
        u = x * model.policy(mode)
        outputs[mode] = endpoint(ensemble, u)
        if mode in linear:
            outputs["ridge_" + mode] = model.linear_predict(linear[mode], u)
    outputs["delayed"] = endpoint(ensemble, model.delayed_meals(x))
    outputs["hold"] = np.repeat(
        w.readings[:, data.HISTORY - 1 : data.HISTORY].astype(np.float64), 3, axis=1
    )
    return outputs


def grouped(w, folder):
    stamp = train.signature(w)
    predicted = {}
    radii = {}
    assignment = np.zeros(len(w.people), dtype=int)
    for fold in range(7):
        entry = json.loads((folder / f"fit-{fold}.json").read_text())
        fit, cal, test = model.split(w.people, fold)
        if (
            entry.get("split_digest") != stamp
            or entry["fold"] != fold
            or entry["train"]["windows"] != fit.sum()
        ):
            raise ValueError("fit mismatch")
        if (
            not (fit | cal | test).all()
            or (fit & test).any()
            or (fit & cal).any()
            or (cal & test).any()
        ):
            raise ValueError("overlapping sets")
        results = predict(entry, w.subset(test))
        for k, v in results.items():
            if k not in predicted:
                predicted[k] = np.full(w.targets.shape, np.nan)
            predicted[k][test] = v
        ensemble, _ = train.restore(entry)
        c = w.subset(cal)
        x = model.assemble(c)
        for k in ("F", "H"):
            diff = np.abs(endpoint(ensemble, x * model.policy(k)) - c.targets)
            if k not in radii:
                radii[k] = np.full(w.targets.shape, np.nan)
            radii[k][test] = quantile(c.weights(), diff)
        assignment[test] += 1
        print("scored fold", fold, flush=True)
    if (assignment != 1).any():
        raise ValueError("each origin must be held out exactly once")
    return summarize(w, predicted, radii)


def clean(tree):
    if isinstance(tree, dict):
        return {k: clean(v) for k, v in tree.items()}
    if isinstance(tree, np.ndarray):
        return clean(tree.tolist())
    if isinstance(tree, list):
        return [clean(v) for v in tree]
    if isinstance(tree, (float, np.floating)):
        return round(float(tree), 6)
    return tree


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    choice = parser.add_mutually_exclusive_group(required=True)
    choice.add_argument("--folds", type=Path)
    choice.add_argument("--external", action="store_true")
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    fit = train.FIT.read_bytes()
    if args.external:
        model_data = json.loads(fit)
        if model_data["fold"] != 7:
            raise ValueError("expected full development fit")
        w, counts = data.external(args.directory, args.download)
        results = summarize(w, predict(model_data, w, True))
        dest = TRANSFER
        site = "BIG IDEAs"
    else:
        w, counts = data.brno(args.directory, args.download)
        folder = train.private(args.folds)
        if fit != (folder / "fit-7.json").read_bytes():
            raise ValueError("wrong run directory")
        results = grouped(w, folder)
        dest = INTERNAL
        site = "BUT CGM"
    out = clean(
        {
            "protocol": data.PROTOCOL,
            "fit_sha256": sha256(fit).hexdigest(),
            "cohort": site,
            "counts": counts,
            **results,
        }
    )
    text = json.dumps(out, sort_keys=True, indent=2, allow_nan=False) + "\n"
    print(out["cohort"], out["counts"]["people"], out["counts"]["windows"])
    for k, v in out["methods"].items():
        print(k, v["mae"], v["joint"])
    print("F-H", out["paired"]["F-H"]["joint"])
    if args.check:
        if dest.read_text() != text:
            raise SystemExit("reproduction mismatch")
    else:
        dest.write_text(text)


if __name__ == "__main__":
    main()
