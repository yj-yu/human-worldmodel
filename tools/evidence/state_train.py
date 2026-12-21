"""Fit equal-sized GRUs on 24 bins preceded by five different summaries."""

from __future__ import annotations

import argparse
import json
import os
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

if __package__:
    from . import state_history as h
    from . import stream_train as t
else:
    import state_history as h
    import stream_train as t

s = t.s


def dataset(sessions, key):
    def encode(rows, index):
        return h.window(rows, index).history(key)

    return t.Dataset(sessions, s.WINDOW, window_history=encode)


def path(root, key, k):
    if key not in h.ARMS or k not in range(8):
        raise ValueError("Unknown summary or fold")
    return root / key / f"fit-{k}.json"


def metadata(key, k, count):
    return {
        "plan": h.PLAN,
        "signature": t.SIGNATURE,
        "arm": key,
        "fold": k,
        "config": s.CONFIG,
        "train": count,
        "columns": list(s.columns(s.WINDOW)),
    }


def train(sessions, root, key, k):
    target = path(root, key, k)
    if target.exists():
        raise ValueError("Existing fit")
    start = time.monotonic()
    data = dataset(t.membership(sessions, k), key)
    out = metadata(key, k, data.summary)
    out.update(net=[], loss=[])
    for seed in t.m.SEEDS:
        weights, loss = t.fit(data, seed)
        out["net"].append(weights)
        out["loss"].append(loss)
        print(
            f"{key} fold {k} seed {seed} {loss[0]:.5f} to {loss[-1]:.5f} "
            f"after {time.monotonic() - start:.1f}s",
            flush=True,
        )
    target.with_suffix(".tmp").write_text(t.base.dump(out))
    target.with_suffix(".tmp").replace(target)


def restore(sessions, root, key, k):
    obj = json.loads(path(root, key, k).read_bytes())
    cohort = t.membership(sessions, k)
    count = t.support(cohort, s.locations(cohort, True))
    net, loss = obj.pop("net"), obj.pop("loss")
    if (
        obj != metadata(key, k, count)
        or len(net) != len(t.m.SEEDS)
        or np.shape(loss) != (len(t.m.SEEDS), s.CONFIG["epochs"])
        or not np.isfinite(loss).all()
    ):
        raise ValueError("Changed summary fit")
    result = []
    for state in net:
        weights = {k: np.asarray(a, dtype=np.float32) for k, a in state.items()}
        if weights["state.weight_ih_l0"].shape != (3 * t.m.HIDDEN, s.WIDTH) or not all(
            np.isfinite(a).all() for a in weights.values()
        ):
            raise ValueError("Invalid weights")
        result.append(weights)
    return result


def describe(sessions, root):
    if s.stamp(sessions) != t.SIGNATURE:
        raise ValueError("Unexpected recording source")
    out = {
        "plan": h.PLAN,
        "signature": t.SIGNATURE,
        "config": s.CONFIG,
        "support": t.support(sessions, s.locations(sessions, True)),
        "fits": {},
    }
    for key in h.ARMS:
        checks = out["fits"][key] = []
        for k in range(8):
            restore(sessions, root, key, k)
            checks.append(s.digest(path(root, key, k)))
    return out


def initialize(sessions):
    # Pass the public training recordings once per process. No trajectory or
    # checkpoint files are written. Held-out sessions are excluded by fold.
    global _sessions
    if s.stamp(sessions) != t.SIGNATURE:
        raise ValueError("Changed chronological source")
    _sessions = sessions


def task(args):
    train(_sessions, *args)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("scratch", type=Path)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--jobs", type=int, choices=range(1, 9), default=1)
    args = parser.parse_args()
    os.umask(0o077)
    root = t.base.private(args.scratch)
    if any(root.iterdir()):
        parser.error("Expected a new private directory")
    sessions, _ = s.load(args.brno)
    if s.stamp(sessions) != t.SIGNATURE:
        raise ValueError("Changed chronological source")
    for key in h.ARMS:
        (root / key).mkdir()
    jobs = [(root, key, k) for k in range(8) for key in h.ARMS]
    print(h.PLAN, t.support(sessions, s.locations(sessions, True)), flush=True)
    with ProcessPoolExecutor(
        max_workers=args.jobs, initializer=initialize, initargs=(sessions,)
    ) as pool:
        list(pool.map(task, jobs))
    raw = json.dumps(describe(sessions, root), indent=2, allow_nan=False) + "\n"
    if args.check:
        if h.MANIFEST.read_text() != raw:
            raise ValueError("Different fit hashes")
    else:
        h.MANIFEST.write_text(raw)
    print("Verified", s.digest(h.MANIFEST))


if __name__ == "__main__":
    main()
