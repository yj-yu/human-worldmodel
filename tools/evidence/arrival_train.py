"""Fit the controlled transition. All session-level arrays stay in memory."""

from __future__ import annotations

import argparse
import json
import os
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

if __package__:
    from . import arrival_dynamics as a
    from . import stream_train as prev
else:
    import arrival_dynamics as a
    import stream_train as prev

s = a.stream
base = s.base
MANIFEST = s.HERE / "arrival_fits.json"


def blocks(index):
    """Each fork is taken after the last observable step of its prefix."""
    size = a.CONFIG["block"]
    result = []
    for left in range(0, int(index.step.max()), size):
        pick = np.flatnonzero((index.step > left) & (index.step <= left + size))
        result.append(
            prev.Block(
                left,
                left + size,
                pick,
                index.session[pick],
                index.step[pick] - 1 - left,
            )
        )
    seen = np.concatenate([r.ids for r in result])
    if not np.array_equal(np.sort(seen), np.arange(len(index))):
        raise ValueError("Not all training origins selected once")
    return result


class Dataset:
    """Cache deterministic features separately from learned state and sensor targets."""

    def __init__(self, sessions):
        import torch

        self.index = idx = s.locations(sessions, True)
        if not len(idx):
            raise ValueError("No eligible issue")
        self.summary = prev.support(sessions, idx)
        self.blocks = blocks(idx)
        self.updates = sum(bool(len(k.ids)) for k in self.blocks)
        pairs, diary = s.rectangular(sessions)
        observed = a.normalize(pairs)
        self.observed = torch.from_numpy(observed)
        starts = s.gather(sessions, idx, 0, s.STEP, diary=True)
        self.prefix = torch.empty((3, *diary.shape[:2], a.WIDTH), dtype=torch.float32)
        self.branches = torch.empty(
            (3, 3, len(idx), s.STEP, a.WIDTH), dtype=torch.float32
        )
        for i, policy in enumerate(a.POLICIES):
            x, mem = a.features(a.inputs(diary, policy), observed, checkpoints=True)
            self.prefix[i] = torch.from_numpy(x)
            # The deterministic memory contains only measurements BEFORE that issue.
            init = mem[idx.session, idx.step]
            for j, future in enumerate(a.POLICIES):
                actions = a.inputs(starts, future)
                path, _ = a.features(actions, initial=init)
                self.branches[i, j] = torch.from_numpy(path)
        if not (
            torch.isfinite(self.prefix).all() and torch.isfinite(self.branches).all()
        ):
            raise ValueError("Nonfinite deterministic features")
        self.targets = torch.from_numpy(a.normalize(s.gather(sessions, idx, 0, s.STEP)))
        seen = torch.isfinite(self.targets)
        if not seen[:, np.subtract(s.d.ENDPOINTS, 1)].all():
            raise ValueError("Missing training endpoints")
        share = torch.as_tensor(prev.weights(idx), dtype=torch.float32)
        self.weight = share[:, None, None] * seen / seen.sum(dim=1, keepdim=True) / 2
        if abs(float(self.weight.sum()) - 1) > 1e-5:
            raise ValueError("Unnormalized targets")

    def draw(self, rng):
        past = rng.choice(3, len(self.observed), p=a.CONFIG["past"])
        future = rng.choice(3, len(self.index), p=a.CONFIG["future"])
        return past, future

    def loss(self, net, part, policies, h):
        import torch

        past, future = policies
        rows = np.arange(len(self.observed))
        x = self.prefix[past, rows, part.left : part.right]
        y = self.observed[:, part.left : part.right]
        mu, scales, path = net(x, y, h)
        h = path[:, -1].detach()
        if not len(part.ids):
            return None, h
        ones = a.laplace(mu, scales, y).sum() / torch.isfinite(y).sum()
        branches = path[part.rows, part.final]
        inputs = self.branches[past[part.rows], future[part.ids], part.ids]
        loc, b, _ = net(inputs, None, branches)
        costs = a.laplace(loc, b, self.targets[part.ids])
        multi = (self.weight[part.ids] * costs).sum() * self.updates
        return multi + a.CONFIG["step_weight"] * ones, h


def fit(dataset, seed):
    import torch

    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    cfg = a.CONFIG
    net = a.model()
    optimizer = torch.optim.AdamW(
        net.parameters(), lr=cfg["lr"], weight_decay=cfg["decay"]
    )
    trace = []
    for _ in range(cfg["epochs"]):
        masks = dataset.draw(rng)
        total = 0.0
        state = None
        for part in dataset.blocks:
            optimizer.zero_grad(set_to_none=True)
            loss, state = dataset.loss(net, part, masks, state)
            if loss is None:
                continue
            loss.backward()
            torch.nn.utils.clip_grad_norm_(
                net.parameters(), cfg["clip"], error_if_nonfinite=True
            )
            optimizer.step()
            total += float(loss.detach()) / dataset.updates
        trace.append(total)
    if not np.isfinite(trace).all():
        raise ValueError("Nonfinite objective")
    return {k: z.detach().numpy().copy() for k, z in net.state_dict().items()}, trace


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
