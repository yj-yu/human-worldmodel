"""Retrain the same paired GRU and ridge after restricting historical readings.

Every fold, policy and seed follows rollout_train.py. The only change is
a mask on measured sensor values before input construction. Full windows
are still used to determine the same prediction targets and eligibility.
"""

from __future__ import annotations

import argparse
import json
import os
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

if __package__:
    from . import delay_train as control
    from . import rollout_data as d
    from . import rollout_model as m
    from . import rollout_train as original
else:
    import delay_train as control
    import rollout_data as d
    import rollout_model as m
    import rollout_train as original

PLAN = "3063efffc9d7cde05ca04d18f5d58edbb4d41387"
BASE = control.lag.BASE
HERE = Path(__file__).resolve().parent
MANIFEST = HERE / "history_fits.json"
FULL = "g120p120"
LAST = "g5p120"
LENGTHS = {
    LAST: (1, 24),
    "g15p120": (3, 24),
    "g30p120": (6, 24),
    "g60p120": (12, 24),
    "g120p5": (24, 1),
    "g5p5": (1, 1),
    FULL: (24, 24),
}
FIT = tuple(k for k in LENGTHS if k != FULL)


def restrict(w, key):
    if key not in LENGTHS:
        raise ValueError("Not in the planned history sweep")
    if w.readings.ndim != 3 or w.readings.shape[1:] != (d.HISTORY + d.STEPS, 2):
        raise ValueError("Window geometry")
    if not np.isfinite(w.readings[:, d.HISTORY - 1]).all():
        raise ValueError("Missing final measurement")
    values = w.readings.copy()
    for j, n in enumerate(LENGTHS[key]):
        values[:, : d.HISTORY - n, j] = np.nan
    return d.Windows(w.people, w.logs, values)


def file(root, baseline, key, fold):
    if key not in LENGTHS or fold not in original.SPLITS:
        raise ValueError("Unexpected condition or fold")
    return (baseline if key == FULL else root / key) / f"fit-{fold}.json"


def load(path, fold, signature):
    record = json.loads(path.read_bytes())
    if record["fold"] != fold or record.get("split_digest") != (
        None if fold == 7 else signature
    ):
        raise ValueError("Wrong input or fold")
    weights, ridge = original.restore(record)
    if len(weights) != len(m.SEEDS) or set(ridge) != {"F", "H"}:
        raise ValueError("Expected both policies and seeds")
    return weights, ridge


def describe(root, baseline, group):
    if control.digest(file(root, baseline, FULL, 7)) != BASE:
        raise ValueError("The original shared model changed")
    result = {
        "plan": PLAN,
        "base": BASE,
        "seeds": list(m.SEEDS),
        "folds": list(original.SPLITS),
        "train_people": len(np.unique(group.people)),
        "train_windows": len(group.people),
        "fits": {},
    }
    for key, (glucose, pulse) in LENGTHS.items():
        signature = original.signature(restrict(group, key))
        checks = []
        for fold in original.SPLITS:
            path = file(root, baseline, key, fold)
            load(path, fold, signature)
            checks.append(control.digest(path))
        result["fits"][key] = {
            "glucose_bins": glucose,
            "pulse_bins": pulse,
            "sha256": checks,
        }
    return result


def fit_sweep(group, root, jobs, keys, mask):
    caches = []
    try:
        for key in keys:
            folder = root / key
            folder.mkdir(mode=0o700)
            cache = folder / "arrays.npz"
            caches.append(cache)
            limited = mask(group, key)
            np.savez(
                cache,
                people=limited.people,
                logs=limited.logs,
                readings=limited.readings,
            )
        with ProcessPoolExecutor(max_workers=jobs) as pool:
            tasks = [(root / key, fold) for key in keys for fold in (7, *range(7))]
            list(pool.map(original.fit_one, tasks))
    finally:
        for cache in caches:
            cache.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for k in ("brno", "baseline", "scratch"):
        parser.add_argument(k, type=Path)
    parser.add_argument("--jobs", type=int, default=1, choices=range(1, 9))
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    root = original.private(args.scratch)
    if any(root.iterdir()):
        parser.error("Use a fresh scratch folder")
    group, _ = d.brno(args.brno)
    control.verify_base(group, args.baseline)
    print(PLAN, len(group.people), "origins", FIT, flush=True)
    fit_sweep(group, root, args.jobs, FIT, restrict)
    report = describe(root, args.baseline, group)
    raw = json.dumps(report, indent=2, allow_nan=False) + "\n"
    if args.check:
        if raw != MANIFEST.read_text():
            raise ValueError("Fits changed")
    else:
        MANIFEST.write_text(raw)
    print("Fit manifest", control.digest(MANIFEST))


if __name__ == "__main__":
    main()
