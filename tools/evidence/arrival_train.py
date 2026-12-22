"""Fit the controlled transition. All session-level arrays stay in memory."""

from __future__ import annotations

import argparse
import json
import os
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

from human_worldmodel.learning._dynamics_fit import Dataset, blocks, fit

__all__ = [
    "Dataset",
    "a",
    "base",
    "blocks",
    "describe",
    "fit",
    "path",
    "prev",
    "restore",
    "s",
    "task",
]

if __package__:
    from . import arrival_dynamics as a
    from . import stream_train as prev
else:
    import arrival_dynamics as a
    import stream_train as prev

s = a.stream
base = s.base
MANIFEST = s.HERE / "arrival_fits.json"


def path(root, k):
    if k not in range(8):
        raise ValueError("Unknown fold")
    return root / f"fit-{k}.json"


def task(job):
    import torch

    root, sessions, k = job
    torch.set_num_threads(1)
    start = time.monotonic()
    if s.stamp(sessions) != a.SOURCES[0]:
        raise ValueError("Wrong source")
    dataset = Dataset(prev.membership(sessions, k))
    print(
        k, "prepared", dataset.summary, round(time.monotonic() - start, 2), flush=True
    )
    record = {
        "plan": a.PLAN,
        "source": a.SOURCES[0],
        "fold": k,
        "config": a.CONFIG,
        "train": dataset.summary,
        "net": [],
        "loss": [],
    }
    for seed in a.CONFIG["seeds"]:
        weights, loss = fit(dataset, seed)
        record["net"].append(weights)
        record["loss"].append(loss)
        print(
            k,
            seed,
            round(loss[0], 5),
            round(loss[-1], 5),
            round(time.monotonic() - start, 2),
            flush=True,
        )
    with path(root, k).open("x") as f:
        f.write(base.dump(record))


def restore(sessions, root, k):
    record = json.loads(path(root, k).read_text())
    cohort = prev.membership(sessions, k)
    if not (
        record["plan"] == a.PLAN
        and record["source"] == a.SOURCES[0]
        and record["fold"] == k
        and record["config"] == a.CONFIG
        and record["train"] == prev.support(cohort, s.locations(cohort, True))
        and len(record["net"]) == len(a.CONFIG["seeds"])
    ):
        raise ValueError("Wrong learned transition")
    nets = []
    for weights in record["net"]:
        row = {
            name: np.asarray(value, dtype=np.float32) for name, value in weights.items()
        }
        if row["drive.weight_ih"].shape != (3 * a.HIDDEN, a.WIDTH) or not all(
            np.isfinite(z).all() for z in row.values()
        ):
            raise ValueError("Invalid transition weights")
        nets.append(row)
    return nets


def describe(sessions, root):
    if s.stamp(sessions) != a.SOURCES[0]:
        raise ValueError("Source changed")
    rows = []
    for k in range(8):
        restore(sessions, root, k)
        doc = json.loads(path(root, k).read_text())
        rows.append(
            {
                "sha256": s.digest(path(root, k)),
                "train": doc["train"],
                "objective": doc["loss"],
            }
        )
    return {"plan": a.PLAN, "source": a.SOURCES[0], "config": a.CONFIG, "fits": rows}


def main():
    cmd = argparse.ArgumentParser(description=__doc__)
    cmd.add_argument("brno", type=Path)
    cmd.add_argument("scratch", type=Path)
    cmd.add_argument("--jobs", type=int, choices=range(1, 9), default=1)
    cmd.add_argument("--check", action="store_true")
    args = cmd.parse_args()
    os.umask(0o077)
    root = base.private(args.scratch)
    if any(root.iterdir()):
        cmd.error("Use a new private output directory")
    sessions, _ = s.load(args.brno)
    if s.stamp(sessions) != a.SOURCES[0]:
        raise ValueError("Unexpected input")
    print(a.PLAN, prev.support(sessions, s.locations(sessions, True)), flush=True)
    with ProcessPoolExecutor(max_workers=args.jobs) as pool:
        list(pool.map(task, [(root, sessions, i) for i in range(8)]))
    receipt = json.dumps(describe(sessions, root), indent=2, allow_nan=False) + "\n"
    if args.check:
        if MANIFEST.read_text() != receipt:
            raise ValueError("Changed training receipt")
    else:
        MANIFEST.write_text(receipt)
    print(s.digest(MANIFEST))


if __name__ == "__main__":
    main()
