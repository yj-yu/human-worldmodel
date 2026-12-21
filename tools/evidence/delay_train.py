"""Fit two augmented recurrent models. See DELAY_PROTOCOL.md.
Only the final shared delay model is distributed. Development fits,
ID assignments and input recordings never leave private scratch space.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

if __package__:
    from . import delay_model as lag
    from . import rollout_data as data
    from . import rollout_model as base
    from . import rollout_train as original
else:
    import delay_model as lag
    import rollout_data as data
    import rollout_model as base
    import rollout_train as original

FIT = Path(__file__).with_name("delay_fit.json")


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def filename(folder, kind, fold):
    if kind not in lag.KINDS or fold not in original.SPLITS:
        raise ValueError("Invalid fold")
    return folder / f"{kind}-{fold}.json"


def verify_base(w, folder):
    if digest(original.FIT) != lag.BASE or digest(folder / "fit-7.json") != lag.BASE:
        raise ValueError("Use the published two-seed rollout model")
    stamp = original.signature(w)
    for fold in range(7):
        f = json.loads((folder / f"fit-{fold}.json").read_text())
        train, _, _ = base.split(w.people, fold)
        if (
            f["fold"] != fold
            or f["split_digest"] != stamp
            or f["train"]["windows"] != train.sum()
        ):
            raise ValueError("Wrong data or exclusion mask")
        original.restore(f)
    return stamp


def fit_one(job):
    folder, kind, fold = job
    start = time.monotonic()
    with np.load(folder / "windows.npz", allow_pickle=False) as rows:
        group = data.Windows(**dict(rows))
    stamp = original.signature(group)
    if fold < 7:
        train, _, _ = base.split(group.people, fold)
        group = group.subset(train)
    results = {
        "net": [],
        "loss": [],
        "kind": kind,
        "fold": fold,
        "base": lag.BASE,
        "plan": lag.PLAN,
        "inputs": [*data.INPUTS, *lag.EXTRA],
        "training": base.CONFIG,
        "people": len(np.unique(group.people)),
        "windows": len(group.people),
    }
    if fold < 7:
        results["split_digest"] = stamp
    for seed in base.SEEDS:
        weights, loss = base.fit(group, seed, augment=lag.Training(kind))
        results["net"].append(weights)
        results["loss"].append(loss)
        print(
            kind,
            fold,
            seed,
            f"{loss[0]:.5f} → {loss[-1]:.5f} in {time.monotonic() - start:.1f}s",
            flush=True,
        )
    output = filename(folder, kind, fold)
    temp = output.with_suffix(".tmp")
    temp.write_text(original.dump(results))
    temp.replace(output)


def restore(path, kind, fold, *, stamp=None):
    doc = json.loads(path.read_text())
    if not (
        doc["kind"] == kind
        and doc["fold"] == fold
        and doc["plan"] == lag.PLAN
        and doc["base"] == lag.BASE
        and doc["inputs"] == [*data.INPUTS, *lag.EXTRA]
        and doc["training"] == base.CONFIG
        and len(doc["net"]) == len(base.SEEDS)
        and doc.get("split_digest") == stamp
    ):
        raise ValueError("Different fit")
    return [
        {k: np.asarray(v, dtype=np.float32) for k, v in x.items()} for x in doc["net"]
    ]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("brno", type=Path)
    p.add_argument("baseline", type=Path, help="Scratch from rollout_train.py")
    p.add_argument("scratch", type=Path, help="Separate private scratch folder")
    p.add_argument("--jobs", type=int, choices=range(1, 9), default=1)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    os.umask(0o077)
    folder = original.private(args.scratch)
    if folder == args.baseline.resolve() or any(folder.iterdir()):
        p.error("Choose a new private folder")
    w, _ = data.brno(args.brno)
    verify_base(w, args.baseline)
    print(lag.PLAN, len(w.people), "windows", flush=True)
    cache = folder / "windows.npz"
    try:
        np.savez(cache, people=w.people, logs=w.logs, readings=w.readings)
        jobs = [(folder, kind, i) for i in (7, *range(7)) for kind in lag.KINDS]
        with ProcessPoolExecutor(max_workers=args.jobs) as pool:
            list(pool.map(fit_one, jobs))
    finally:
        cache.unlink(missing_ok=True)
    full = filename(folder, "delay", 7)
    if args.check:
        if digest(FIT) != digest(full):
            raise ValueError("Full model changed")
    else:
        FIT.write_bytes(full.read_bytes())
    print("Shared fit", digest(full))


if __name__ == "__main__":
    main()
