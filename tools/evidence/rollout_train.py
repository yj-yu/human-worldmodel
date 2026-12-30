"""Fit full and withheld-person recurrent models. No transfer data needed."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

if __package__:
    from . import rollout_data as data
    from . import rollout_model as m
else:
    import rollout_data as data
    import rollout_model as m

HERE = Path(__file__).resolve().parent
FIT = HERE / "rollout_fit.json"
SPLITS = (*range(7), 7)  # 7 is a full-data fit for the separate external check.


def signature(w):
    return hashlib.sha256(
        b"".join(
            a.tobytes() for a in [w.people, w.logs, np.nan_to_num(w.readings, nan=-1.0)]
        )
    ).hexdigest()


def pack(a):
    """Nine decimal significant digits round-trip the single precision GRU."""
    if isinstance(a, np.ndarray):
        return pack(a.tolist())
    if isinstance(a, dict):
        return {k: pack(v) for k, v in a.items()}
    if isinstance(a, list):
        return [pack(v) for v in a]
    if isinstance(a, float):
        return float(format(a, ".9g"))
    return a


def dump(obj):
    return (
        json.dumps(pack(obj), sort_keys=True, separators=(",", ":"), allow_nan=False)
        + "\n"
    )


def fit_one(args):
    folder, i = args
    start = time.monotonic()
    with np.load(folder / "arrays.npz", allow_pickle=False) as arrays:
        group = data.Windows(**dict(arrays))
    stamp = signature(group)
    if i < 7:
        train, _, _ = m.split(group.people, i)
        group = group.subset(train)
    counts = {"people": len(np.unique(group.people)), "windows": len(group.people)}
    ensemble = []
    losses = []
    for seed in m.SEEDS:
        weights, loss = m.fit(group, seed)
        ensemble.append(weights)
        losses.append(loss)
        print(
            f"fold {i} seed {seed} training loss {loss[0]:.4f} -> {loss[-1]:.4f} after {time.monotonic() - start:.1f}s",
            flush=True,
        )
    x = m.assemble(group)
    linear = {
        k: m.linear_fit(group, x * m.policy(k, missing=i == 7)) for k in ("F", "H")
    }
    out = {
        "protocol": data.PROTOCOL,
        "config": m.CONFIG,
        "channels": list(data.INPUTS),
        "fold": i,
        "train": counts,
        "net": ensemble,
        "loss": losses,
        "linear": linear,
    }
    if i < 7:
        out["split_digest"] = stamp
    path = folder / f"fit-{i}.json"
    path.with_suffix(".tmp").write_text(dump(out))
    path.with_suffix(".tmp").replace(path)


def restore(entry):
    if (
        entry["protocol"] != data.PROTOCOL
        or entry["config"] != m.CONFIG
        or entry["channels"] != list(data.INPUTS)
    ):
        raise ValueError("unexpected model")
    ensemble = [
        {k: np.asarray(v, dtype=np.float32) for k, v in item.items()}
        for item in entry["net"]
    ]
    return ensemble, {k: np.array(v) for k, v in entry["linear"].items()}


def private(path):
    folder = path.resolve()
    if folder.is_relative_to(HERE.parents[1]):
        raise ValueError("use a private scratch directory outside the checkout")
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    if any(child.is_symlink() for child in folder.iterdir()):
        raise ValueError("unexpected symlink in scratch directory")
    return folder


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="directory containing but-cgm/")
    parser.add_argument(
        "scratch", type=Path, help="dedicated private directory for fold fits"
    )
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--jobs", type=int, default=1, choices=range(1, 9))
    release = parser.add_mutually_exclusive_group()
    release.add_argument("--check", action="store_true")
    release.add_argument(
        "--scratch-only",
        action="store_true",
        help="Keep all refits in scratch without updating the released model",
    )
    args = parser.parse_args()
    os.umask(0o077)
    folder = private(args.scratch)
    if (folder / "arrays.npz").exists():
        parser.error("use an empty scratch directory")
    import torch

    print(
        "python",
        sys.version.split()[0],
        "numpy",
        np.__version__,
        "torch",
        torch.__version__,
        flush=True,
    )
    w, counts = data.brno(args.directory, args.download)
    print(counts, flush=True)
    cache = folder / "arrays.npz"
    try:
        np.savez(cache, people=w.people, logs=w.logs, readings=w.readings)
        with ProcessPoolExecutor(max_workers=args.jobs) as pool:
            list(pool.map(fit_one, [(folder, i) for i in SPLITS]))
    finally:
        cache.unlink(missing_ok=True)
    text = (folder / "fit-7.json").read_text()
    if args.check:
        if FIT.read_text() != text:
            raise SystemExit("full fit differs. Compare CPU and dependency versions.")
    elif not args.scratch_only:
        FIT.write_text(text)
    print("full fit", hashlib.sha256(text.encode()).hexdigest(), flush=True)


if __name__ == "__main__":
    main()
