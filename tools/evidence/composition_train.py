"""Refit the paired transition with and without co-logged inputs.

Only window membership changes. The estimator, observation masks, clock,
person split, seed pair, loss and optimizer come from rollout_train.py.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

import numpy as np

if __package__:
    from . import history_train as source
else:
    import history_train as source

d, m, base = source.d, source.m, source.original
digest = source.control.digest
PLAN = "25624705a385b0703be95630c42216e75ec30284"
HERE = Path(__file__).resolve().parent
MANIFEST = HERE / "composition_fits.json"
APART, RANDOM, FUTURES, ALL = ARMS = ("apart", "random", "futures", "all")
FIRST = 21871
REFIT = ARMS[:-1]


def actions(logs):
    """Boolean flags per bin. Sleep is separate from the five motion types."""
    if logs.ndim != 3 or logs.shape[-1] < len(d.COLUMNS):
        raise ValueError("Need an encoded schedule")
    return logs[:, :, 2] > 0, np.any(logs[:, :, 6:11] > 0, axis=2)


def categories(logs):
    meal, move = actions(logs)
    return meal.any(1).astype(int) + 2 * move.any(1)


def counts(w):
    def distribution(z):
        n = np.bincount(categories(z), minlength=4)
        return dict(
            zip(("neither", "meal", "movement", "both"), map(int, n), strict=True)
        )

    return {
        "people": len(np.unique(w.people)),
        "origins": len(w.people),
        "four_hours": distribution(w.logs),
        "future": distribution(w.logs[:, d.HISTORY :]),
    }


def selection(w, arm):
    if arm not in ARMS:
        raise ValueError("Unknown exclusion arm")
    if arm == ALL:
        return np.ones(len(w.people), dtype=bool)
    if arm == FUTURES:
        return categories(w.logs[:, d.HISTORY :]) != 3
    apart = categories(w.logs) != 3
    if arm == APART:
        return apart
    keep = np.zeros_like(apart)
    for person in np.unique(w.people):
        ids = np.flatnonzero(w.people == person)
        rng = np.random.default_rng(FIRST + int(person))
        keep[rng.choice(ids, size=int(apart[ids].sum()), replace=False)] = True
    return keep


def restrict(w, arm):
    return w.subset(selection(w, arm))


def validate(w):
    if counts(w) != {
        "people": 56,
        "origins": 22006,
        "four_hours": {"neither": 7921, "meal": 10119, "movement": 547, "both": 3419},
        "future": {"neither": 12073, "meal": 7407, "movement": 1032, "both": 1494},
    }:
        raise ValueError("Unexpected input counts")
    a = restrict(w, APART)
    b = restrict(w, RANDOM)
    if not np.array_equal(np.bincount(a.people), np.bincount(b.people)):
        raise ValueError("Unmatched sample counts")
    if set(w.people) != set(a.people):
        raise ValueError("Lost a participant")
    if (
        counts(a)["four_hours"]["both"]
        or counts(restrict(w, FUTURES))["future"]["both"]
    ):
        raise ValueError("Unexpected joint example")
    if not (w.logs[:, :, [12, 14, 15]] == 1).all():
        raise ValueError("Expected complete log coverage flags")


def file(root, baseline, arm, fold):
    if arm not in ARMS or fold not in base.SPLITS:
        raise ValueError("Unknown fold or arm")
    return (baseline if arm == ALL else root / arm) / f"fit-{fold}.json"


def load(w, root, baseline, arm, fold):
    group = restrict(w, arm)
    path = file(root, baseline, arm, fold)
    if fold != 7:
        train, cal, test = m.split(group.people, fold)
        if not (train.astype(int) + cal + test == 1).all():
            raise ValueError("Non-exclusive split")
        _, excluded, held = m.split(w.people, fold)
        if set(group.people[train]) & set(w.people[excluded | held]):
            raise ValueError("Person crossed folds")
        eligible = group.people[train]
    else:
        eligible = group.people
    record = json.loads(path.read_bytes())
    if record["train"] != {
        "people": len(np.unique(eligible)),
        "windows": len(eligible),
    }:
        raise ValueError("Training counts changed")
    return source.load(path, fold, base.signature(group))


def describe(w, root, baseline):
    validate(w)
    source.control.verify_base(w, baseline)
    summary = {
        "plan": PLAN,
        "matched_seed": FIRST,
        "base": source.BASE,
        "seeds": list(m.SEEDS),
        "folds": list(base.SPLITS),
        "fits": {},
    }
    for arm in ARMS:
        fingerprints = []
        for fold in base.SPLITS:
            load(w, root, baseline, arm, fold)
            fingerprints.append(digest(file(root, baseline, arm, fold)))
        summary["fits"][arm] = {
            "counts": counts(restrict(w, arm)),
            "sha256": fingerprints,
        }
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for k in ("brno", "baseline", "scratch"):
        parser.add_argument(k, type=Path)
    parser.add_argument("--jobs", type=int, default=1, choices=range(1, 9))
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    root = base.private(args.scratch)
    if any(root.iterdir()):
        parser.error("Use a fresh scratch folder")
    w, _ = d.brno(args.brno)
    validate(w)
    source.control.verify_base(w, args.baseline)
    for arm in ARMS:
        print(arm, counts(restrict(w, arm)), flush=True)
    source.fit_sweep(w, root, args.jobs, REFIT, restrict)
    report = describe(w, root, args.baseline)
    raw = json.dumps(report, indent=2, allow_nan=False) + "\n"
    if args.check:
        if raw != MANIFEST.read_text():
            raise ValueError("Fitted files changed")
    else:
        MANIFEST.write_text(raw)
    print("Verified", digest(MANIFEST))


if __name__ == "__main__":
    main()
