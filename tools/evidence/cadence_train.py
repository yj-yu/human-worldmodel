"""Refit paired GRUs given eight observations over shorter or wider spans."""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

import numpy as np

if __package__:
    from . import history_train as history
else:
    import history_train as history

d, m = history.d, history.m
PLAN = "9eed12c70231fe93d01ef72b51ebf4525cbde725"
MANIFEST = history.HERE / "cadence_fits.json"
SPACED = "spaced"
RECENT = "recent"
KEEP = {SPACED: tuple(range(2, 24, 3)), RECENT: tuple(range(16, 24))}


def restrict(w, key):
    if key not in KEEP:
        raise ValueError("Not a cadence control")
    # Use the original validation of shape and observed final pair.
    view = history.restrict(w, history.FULL)
    drop = np.ones(d.HISTORY, dtype=bool)
    drop[list(KEEP[key])] = False
    view.readings[:, np.flatnonzero(drop), 0] = np.nan
    return view


def path(root, key, fold):
    if key not in KEEP or fold not in history.original.SPLITS:
        raise ValueError("Unknown cadence fit")
    return root / key / f"fit-{fold}.json"


def describe(root, group):
    doc = {
        "plan": PLAN,
        "seeds": list(m.SEEDS),
        "folds": list(history.original.SPLITS),
        "train_people": len(np.unique(group.people)),
        "train_windows": len(group.people),
        "fits": {},
    }
    for key, keep in KEEP.items():
        stamp = history.original.signature(restrict(group, key))
        checks = []
        for fold in history.original.SPLITS:
            f = path(root, key, fold)
            history.load(f, fold, stamp)
            checks.append(history.control.digest(f))
        doc["fits"][key] = {"keep": list(keep), "sha256": checks}
    return doc


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for k in ("brno", "scratch"):
        parser.add_argument(k, type=Path)
    parser.add_argument("--jobs", type=int, default=1, choices=range(1, 9))
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    root = history.original.private(args.scratch)
    if any(root.iterdir()):
        parser.error("Use a fresh scratch folder")
    w, _ = d.brno(args.brno)
    print(PLAN, len(w.people), "origins", KEEP, flush=True)
    history.fit_sweep(w, root, args.jobs, tuple(KEEP), restrict)
    raw = json.dumps(describe(root, w), indent=2, allow_nan=False) + "\n"
    if args.check:
        if raw != MANIFEST.read_text():
            raise ValueError("Cadence fits changed")
    else:
        MANIFEST.write_text(raw)
    print("Fit manifest", history.control.digest(MANIFEST))


if __name__ == "__main__":
    main()
