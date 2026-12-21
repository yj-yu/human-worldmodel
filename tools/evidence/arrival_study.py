"""Paired late-entry experiment and ordinary rolling forecasts.

Only aggregate scores leave the local process. Point weights are fixed before
evaluation. See ARRIVAL_PROTOCOL.md for exposure and analysis definitions.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path

import numpy as np

if __package__:
    from . import arrival_forward as f
else:
    import arrival_forward as f

a, s = f.a, f.s
OUTPUT = s.HERE / "arrival_results.json"
SIGNALS = ("glucose", "pulse")
ROLL = 0
OLD = "previous_"


@lru_cache(maxsize=16)
def resample(n, external):
    return np.random.default_rng(93011 + int(external)).integers(0, n, size=(10000, n))


def change(errors, movements, external):
    n = len(errors)
    if n < 10:
        raise ValueError("Too few contributors")
    boots = errors[resample(n, external)].mean(axis=1)
    leave = (errors.sum() - errors) / (n - 1)
    return {
        "mae_change": errors.mean(),
        "interval": np.quantile(boots, [0.025, 0.975]),
        "improved": int((errors < 0).sum()),
        "omit_one": [leave.min(), leave.max()],
        "mean_absolute_shift": movements[:, 0].mean(),
        "mean_shift": movements[:, 1].mean(),
    }


def measure(data, external, lead, c, subset, *, rolling=False, seeds=False):
    """Select scored issues once, average over issues within person, then over people."""
    where = f.STEPS.index(lead)
    target = data["target"][:, where, c]
    mask = np.isfinite(target) & subset
    keys, ids, num = np.unique(
        data["person"][mask], return_inverse=True, return_counts=True
    )
    result = {
        "issued": int(subset.sum()),
        "scored": int(mask.sum()),
        "people": len(keys),
    }
    if len(keys) < 10:
        return result

    def within(values):
        return np.bincount(ids, weights=values, minlength=len(keys)) / num

    fits = ("replay", "full") if rolling else ("replay", "omit", "now")
    names = fits + tuple(OLD + k for k in fits) + ("hold",)
    if seeds:
        names += tuple(f"{k}_{seed}" for k in fits for seed in a.CONFIG["seeds"])
    y = target[mask]
    paths = {k: data[k][mask, where, c] for k in names}
    if not all(np.isfinite(u).all() for u in paths.values()):
        raise ValueError("Invalid matched predictions")
    residuals = {k: np.abs(v - y) for k, v in paths.items()}
    err = {k: within(z) for k, z in residuals.items()}
    result["mae"] = {k: v.mean() for k, v in err.items()}
    result["interval90"] = {}
    for name in fits:
        half = data[name + "_radius"][mask, where, c]
        if not (np.isfinite(half).all() and (half > 0).all()):
            raise ValueError("Unknown interval")
        result["interval90"][name] = {
            "coverage": within(residuals[name] <= half).mean(),
            "mean_width": 2 * within(half).mean(),
        }
    comparisons = [("replay", v) for v in (OLD + "replay", "hold")]
    if rolling:
        comparisons.extend(
            [("full", "replay"), ("full", OLD + "full"), (OLD + "full", OLD + "replay")]
        )
    else:
        for tag in ("", OLD):
            for alt in ("omit", "now"):
                comparisons.append((tag + "replay", tag + alt))
        comparisons.append(("now", "omit"))
    if seeds:
        comparisons.extend(
            (f"replay_{seed}", f"omit_{seed}") for seed in a.CONFIG["seeds"]
        )
    result["paired"] = {}
    for first, second in comparisons:
        move = paths[first] - paths[second]
        changes = np.column_stack([within(np.abs(move)), within(move)])
        result["paired"][first + "-" + second] = change(
            err[first] - err[second], changes, external
        )
    return result


def summarize(batches, external):
    table = {}
    cohorts = []
    entries = {}
    for delay in (ROLL, *f.DELAYS):
        batch = batches[delay]
        group = {k: np.concatenate([z[k] for z in batch]) for k in batch[0]}
        entries[delay] = group
        n = len(group["person"])
        if n != len(np.unique(group["key"])):
            raise ValueError("Duplicate issue")
        if delay:
            end = f.STEPS.index(f.PRIMARY)
            cohorts.append(set(group["key"][np.isfinite(group["target"][:, end, 0])]))
        label = "rolling" if delay == ROLL else str(delay * 5)
        table[label] = {}
        for i, key in enumerate(SIGNALS):
            rows = {}
            for lead in s.d.ENDPOINTS if delay == ROLL else f.STEPS:
                primary = delay == lead == f.PRIMARY and i == 0
                rows[str(lead * 5)] = measure(
                    group,
                    external,
                    lead,
                    i,
                    np.ones(n, bool),
                    rolling=delay == ROLL,
                    seeds=primary,
                )
            table[label][key] = rows
    shared = np.asarray(sorted(set.intersection(*cohorts)), dtype=np.int64)
    same = {}
    for delay in f.DELAYS:
        group = entries[delay]
        keep = np.isin(group["key"], shared)
        if keep.sum() != len(shared) or not np.array_equal(
            np.sort(group["key"][keep]), shared
        ):
            raise ValueError("Matched starts changed")
        same[str(delay * 5)] = measure(group, external, f.PRIMARY, 0, keep)
    main = entries[f.PRIMARY]
    subsets = {
        k: measure(main, external, f.PRIMARY, 0, main[k]) for k in ("only", "quiet")
    }
    return {"scores": table, "matched_starts": same, "subsets": subsets}


def evaluate(sessions, foods, root, old, external, *, audit=None):
    batches = defaultdict(list)
    numbers = defaultdict(Counter)
    errors = []
    groups = np.array([z.person for z in sessions])
    used = np.zeros(len(groups), int)
    for k in (7,) if external else range(7):
        test = (
            np.arange(len(groups))
            if external
            else np.flatnonzero(s.m.split(groups, k)[2])
        )
        used[test] += 1
        logs = [sessions[i] for i in test]
        events = [foods[i] for i in test]
        weights, prior = f.weights(root, old, k)
        nets = f.models(weights)
        history = f.record(nets, logs)
        for lag in (ROLL, *f.DELAYS):
            if lag == ROLL:
                ix = s.locations(logs, False)
            else:
                ix, counts = f.cases(logs, events, lag)
                numbers[str(5 * lag)].update(counts)
            if not len(ix):
                continue
            answer, max_error = f.evaluate(nets, prior, logs, ix, history, lag or None)
            errors.append(max_error)
            if (ix.step >= 1_000_000).any():
                raise ValueError("Unexpected session length")
            answer["key"] = test[ix.session] * 1_000_000 + ix.step - lag
            batches[lag].append(answer)
            if audit is not None:
                audit(k, lag, test, ix, answer)
        print("Fold", k, "recordings", len(logs), flush=True)
    if (used != 1).any():
        raise ValueError("Missing or duplicate recordings")
    out = summarize(batches, external)
    out["counts"] = {k: dict(v) for k, v in numbers.items()}
    out["prefix_replay_max"] = max(errors)
    expected = (295, 293, 14) if external else (2639, 2590, 56)
    main = out["scores"]["30"]["glucose"]["30"]
    if tuple(main[k] for k in ("issued", "scored", "people")) != expected:
        raise ValueError("Primary counts")
    return out


def study(brno, duke, root, old):
    manifest = json.loads(f.fit.MANIFEST.read_text())
    if manifest["source"] != a.SOURCES[0] or manifest["config"] != a.CONFIG:
        raise ValueError("Unexpected fit receipt")
    result = {
        "plan": a.PLAN,
        "fits_sha256": s.digest(f.fit.MANIFEST),
        "release_sha256": list(a.SOURCES),
        "units": {"glucose": "mg/dL", "pulse": "bpm"},
        "timing": "All delay and horizon keys in minutes. Simulated arrival times.",
    }
    for label, source in (("brno", brno), ("duke", duke)):
        external = label == "duke"
        sessions, foods = f.load(source, external)
        if not external and f.fit.describe(sessions, root) != manifest:
            raise ValueError("Receipt not reproduced")
        result[label] = evaluate(sessions, foods, root, old, external)
    return result


def pack(v):
    if isinstance(v, np.ndarray):
        return pack(v.tolist())
    if isinstance(v, (float, np.floating)):
        return float(f"{v:.8g}")
    if isinstance(v, (int, np.integer)):
        return int(v)
    if isinstance(v, dict):
        return {k: pack(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [pack(x) for x in v]
    return v


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("brno", "duke", "new", "original"):
        parser.add_argument(key, type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    report = pack(study(args.brno, args.duke, args.new, args.original))
    text = json.dumps(report, sort_keys=True, indent=2, allow_nan=False) + "\n"
    if args.check:
        if text != OUTPUT.read_text():
            raise ValueError("Aggregate scores changed")
    else:
        OUTPUT.write_text(text)
    for label in ("brno", "duke"):
        main_result = report[label]["scores"]["30"]["glucose"]["30"]
        print(label, main_result["paired"]["replay-omit"])
    print(s.digest(OUTPUT))


if __name__ == "__main__":
    main()
