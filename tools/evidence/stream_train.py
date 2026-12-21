"""Fit reset and continuous models in the same order on grouped people.

Truncated gradients at 48-bin boundaries. A branch uses a copy of the
observed hidden state. It never changes the observed trajectory.
"""

from __future__ import annotations

import argparse
import json
import os
import time
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import stream_data as s
else:
    import stream_data as s

d, m, base = s.d, s.m, s.base
SIGNATURE = "e3542f676461d35bc044f8902edc88977b3adc489d29b4c7c5bd7ae005a6b4a3"


def membership(sessions, k):
    if k not in range(8):
        raise ValueError("Unexpected fold")
    if k == 7:
        return sessions
    people = np.asarray([ss.person for ss in sessions])
    train, cal, test = m.split(people, k)
    if set(people[train]) & set(people[test | cal]):
        raise ValueError("Overlapping people")
    return [ss for ss, keep in zip(sessions, train, strict=True) if keep]


def support(sessions, index):
    return {
        "people": len(np.unique(index.people)),
        "recordings": len(sessions),
        "bins": sum(len(z.series) for z in sessions),
        "origins": len(index),
    }


@dataclass(frozen=True)
class Block:
    left: int
    right: int
    ids: np.ndarray
    rows: np.ndarray
    final: np.ndarray


def blocks(index):
    if not len(index):
        raise ValueError("No supervised origin")
    parts = []
    for left in range(0, int(index.step.max()), s.BLOCK):
        right = left + s.BLOCK
        pick = np.flatnonzero((index.step > left) & (index.step <= right))
        parts.append(
            Block(left, right, pick, index.session[pick], index.step[pick] - 1 - left)
        )
    if not np.array_equal(
        np.sort(np.concatenate([b.ids for b in parts])), np.arange(len(index))
    ):
        raise ValueError("Missing or repeated training origin")
    return parts


def weights(index):
    _, inv, n = np.unique(index.people, return_inverse=True, return_counts=True)
    return 1.0 / (len(n) * n[inv])


def schedule(rand, nsessions, norigins):
    choices = []
    for key, n in [("past", nsessions), ("future", norigins)]:
        choices.append(rand.choice(len(s.MODE), n, p=s.CONFIG[key]))
    return choices


class Dataset:
    """Only the supervised loss uses the tensor built from future readings."""

    def __init__(self, sessions, arm, *, window_history=None):
        import torch

        self.n_sessions = len(sessions)
        self.arm = arm
        self.index = idx = s.locations(sessions, True)
        self.summary = support(sessions, idx)
        self.parts = blocks(idx)
        self.long = s.continuous(arm)
        width = len(s.columns(arm))
        self.keep = torch.from_numpy(np.stack([s.visibility(p, width) for p in s.MODE]))
        if window_history is None:
            x, memory = s.history(sessions, idx, self.long)
        else:
            if self.long:
                raise ValueError("Cannot replace a continuous encoder by a window")
            x, memory = window_history(sessions, idx)
            if x.shape != (len(idx), s.STEP, s.WIDTH):
                raise ValueError("Wrong window shape")
        forward = s.future(sessions, idx, memory)
        self.past = torch.from_numpy(np.ascontiguousarray(x[:, :, :width]))
        self.future = torch.from_numpy(np.ascontiguousarray(forward[:, :, :width]))
        if not (np.isfinite(x).all() and np.isfinite(forward).all()):
            raise ValueError("Nonfinite training input")
        y = s.gather(sessions, idx, 0, s.STEP)
        targets = torch.as_tensor((y - d.CENTER) / d.SCALE, dtype=torch.float32)
        valid = torch.isfinite(targets)
        if not valid[:, np.subtract(d.ENDPOINTS, 1)].all():
            raise ValueError("Missing training endpoint")
        self.targets = torch.nan_to_num(targets)
        self.updates = sum(bool(len(b.ids)) for b in self.parts)
        share = torch.as_tensor(weights(idx), dtype=torch.float32)
        self.weight = share[:, None, None] * valid / valid.sum(1, keepdim=True) / 2
        if abs(float(self.weight.sum()) - 1) > 1e-5:
            raise ValueError("Unnormalized loss")

    def masks(self, rand):
        past, future = schedule(rand, self.n_sessions, len(self.index))
        return self.keep[past, None], self.keep[future, None]

    def encode(self, net, part, mask, h):
        """Output is sampled *after* observing the final prefix bin."""
        if self.long:
            x = self.past[:, part.left : part.right] * mask
            states, h = net.state(x, h)
            return states[part.rows, part.final].unsqueeze(0), h.detach()
        if not len(part.ids):
            return None, None
        x = self.past[part.ids] * mask[part.rows]
        _, q = net.state(x)
        return q, None


def fit(dataset, seed):
    import torch
    from torch.nn.functional import smooth_l1_loss

    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    torch.manual_seed(seed)
    rand = np.random.default_rng(seed)
    conf = s.CONFIG
    net = m.torch_model(len(s.columns(dataset.arm)) - len(d.INPUTS))
    optimizer = torch.optim.AdamW(
        net.parameters(), lr=conf["lr"], weight_decay=conf["decay"]
    )
    history = []
    for _ in range(conf["epochs"]):
        past, future = dataset.masks(rand)
        total = 0.0
        h = None
        for part in dataset.parts:
            ids = part.ids
            optimizer.zero_grad(set_to_none=True)
            origin, h = dataset.encode(net, part, past, h)
            if not len(ids):
                continue
            actions = dataset.future[ids] * future[ids]
            predicted, _ = net.state(actions, origin)
            values = net.read(predicted) + actions[:, :, m.LEVELS]
            diff = smooth_l1_loss(values, dataset.targets[ids], reduction="none")
            cost = (diff * dataset.weight[ids]).sum() * dataset.updates
            cost.backward()
            torch.nn.utils.clip_grad_norm_(
                net.parameters(), conf["clip"], error_if_nonfinite=True
            )
            optimizer.step()
            total += float(cost.detach()) / dataset.updates
        history.append(total)
    if not np.isfinite(history).all():
        raise ValueError("Training diverged")
    return {
        key: value.detach().numpy().copy() for key, value in net.state_dict().items()
    }, history


def path(root, arm, k):
    if arm not in s.ARMS or k not in range(8):
        raise ValueError("Unknown arm or fold")
    return root / arm / f"fit-{k}.json"


def export(sessions):
    out = {}
    out["manifest"] = np.array([(z.person, z.start) for z in sessions], dtype=np.int64)
    for i, ss in enumerate(sessions):
        out[f"sensor{i}"] = ss.series
        out[f"diary{i}"] = ss.diary
    return out


def task(args):
    root, arm, k = args
    start = time.monotonic()
    with np.load(root / "input.npz", allow_pickle=False) as table:
        sessions = [
            s.replay.Session(
                int(person), int(begin), table[f"sensor{i}"], table[f"diary{i}"]
            )
            for i, (person, begin) in enumerate(table["manifest"])
        ]
    if s.stamp(sessions) != SIGNATURE:
        raise ValueError("Unexpected chronological source")
    dataset = Dataset(membership(sessions, k), arm)
    out = {
        "plan": s.PLAN,
        "signature": SIGNATURE,
        "arm": arm,
        "fold": k,
        "config": s.CONFIG,
        "train": dataset.summary,
        "columns": list(s.columns(arm)),
        "net": [],
        "loss": [],
    }
    for seed in m.SEEDS:
        weights, loss = fit(dataset, seed)
        out["net"].append(weights)
        out["loss"].append(loss)
        print(
            f"{arm} fold {k} seed {seed} {loss[0]:.5f} to {loss[-1]:.5f} after {time.monotonic() - start:.1f}s",
            flush=True,
        )
    target = path(root, arm, k)
    target.with_suffix(".tmp").write_text(base.dump(out))
    target.with_suffix(".tmp").replace(target)


def restore(sessions, root, arm, k):
    record = json.loads(path(root, arm, k).read_bytes())
    cohort = membership(sessions, k)
    if (
        record["plan"] != s.PLAN
        or record["signature"] != SIGNATURE
        or record["arm"] != arm
        or record["fold"] != k
        or record["config"] != s.CONFIG
        or record["columns"] != list(s.columns(arm))
        or record["train"] != support(cohort, s.locations(cohort, True))
        or len(record["net"]) != len(m.SEEDS)
    ):
        raise ValueError("Changed streaming model")
    nets = [
        {name: np.asarray(z, dtype=np.float32) for name, z in weights.items()}
        for weights in record["net"]
    ]
    if any(
        a["state.weight_ih_l0"].shape != (3 * m.HIDDEN, len(s.columns(arm)))
        or not all(np.isfinite(x).all() for x in a.values())
        for a in nets
    ):
        raise ValueError("Unexpected model weights")
    return nets


def describe(sessions, root):
    if s.stamp(sessions) != SIGNATURE:
        raise ValueError("Unexpected chronological source")
    out = {
        "plan": s.PLAN,
        "signature": SIGNATURE,
        "config": s.CONFIG,
        "support": support(sessions, s.locations(sessions, True)),
        "fits": {},
    }
    for arm in s.ARMS:
        out["fits"][arm] = []
        for k in range(8):
            restore(sessions, root, arm, k)
            out["fits"][arm].append(s.digest(path(root, arm, k)))
    return out


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    cli.add_argument("scratch", type=Path)
    cli.add_argument("--jobs", type=int, default=1, choices=range(1, 9))
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    os.umask(0o077)
    root = base.private(args.scratch)
    if any(root.iterdir()):
        cli.error("Use a new private directory")
    sessions, _ = s.load(args.directory)
    if s.stamp(sessions) != SIGNATURE:
        raise ValueError("Source fingerprint changed")
    for arm in s.ARMS:
        (root / arm).mkdir()
    jobs = [(root, arm, k) for k in range(8) for arm in s.ARMS]
    print(s.PLAN, support(sessions, s.locations(sessions, True)), flush=True)
    try:
        np.savez(root / "input.npz", **export(sessions))
        with ProcessPoolExecutor(max_workers=args.jobs) as pool:
            list(pool.map(task, jobs))
    finally:
        (root / "input.npz").unlink(missing_ok=True)
    raw = json.dumps(describe(sessions, root), indent=2, allow_nan=False) + "\n"
    if args.check:
        if s.MANIFEST.read_text() != raw:
            raise ValueError("Different streaming fit")
    else:
        s.MANIFEST.write_text(raw)
    print("Verified", s.digest(s.MANIFEST))


if __name__ == "__main__":
    main()
