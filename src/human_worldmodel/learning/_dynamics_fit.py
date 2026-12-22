"""Shared CPU training implementation for the five-minute observation model.

Sessions are independent. A branch is supervised by the next two hours of
sensor values but is propagated with actions alone. See docs/67-dynamics.md.
"""

from __future__ import annotations

from contextlib import contextmanager
from dataclasses import dataclass

import numpy as np

from . import _dynamics as a

STEP = 24
ENDPOINTS = (6, 12, 24)


@dataclass(frozen=True)
class Session:
    person: int
    start: int  # Local five-minute bin of the first row
    series: np.ndarray
    diary: np.ndarray


def eligible(session):
    # Half-hour grid. Require both signals in the last bin, at each
    # endpoint, and 18 independently available observations in history.
    at = np.arange(
        STEP + (-(session.start + STEP)) % 6, len(session.series) - STEP + 1, 6
    )
    valid = np.isfinite(session.series)
    at = at[valid[at - 1].all(1)]
    history = valid[at[:, None] + np.arange(-STEP, 0)]
    at = at[(history.sum(1) >= 18).all(1)]
    return at[valid[at[:, None] + np.subtract(ENDPOINTS, 1)].all((1, 2))]


@dataclass(frozen=True)
class Locations:
    session: np.ndarray
    people: np.ndarray
    step: np.ndarray

    def subset(self, flag):
        return Locations(self.session[flag], self.people[flag], self.step[flag])

    def __len__(self):
        return len(self.step)


def locations(sessions):
    steps = [eligible(s) for s in sessions]
    index = np.repeat(np.arange(len(sessions)), list(map(len, steps)))
    return Locations(
        index, np.asarray([s.person for s in sessions])[index], np.concatenate(steps)
    )


def gather(sessions, index, *, diary=False):
    """Only fully in-range training windows can be selected."""
    out = np.empty((len(index), STEP, 16 if diary else 2), dtype=np.float32)
    for i, s in enumerate(sessions):
        select = index.session == i
        k = index.step[select, None] + np.arange(STEP)
        out[select] = (s.diary if diary else s.series)[k]
    return out


def rectangular(sessions):
    """Right padding is never allowed to select an output."""
    length = max(len(s.series) for s in sessions)
    series = np.full((len(sessions), length, 2), np.nan, dtype=np.float32)
    diary = np.zeros((len(sessions), length, 16), dtype=np.float32)
    for i, s in enumerate(sessions):
        series[i, : len(s.series)] = s.series
        diary[i, : len(s.series)] = s.diary
    return series, diary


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


def weights(index):
    _, inv, n = np.unique(index.people, return_inverse=True, return_counts=True)
    return 1.0 / (len(n) * n[inv])


def blocks(index):
    """Each fork is taken after the last observable step of its prefix."""
    size = a.CONFIG["block"]
    result = []
    for left in range(0, int(index.step.max()), size):
        pick = np.flatnonzero((index.step > left) & (index.step <= left + size))
        result.append(
            Block(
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

        self.index = idx = locations(sessions)
        if not len(idx):
            raise ValueError("No eligible issue")
        self.summary = support(sessions, idx)
        if (
            len(idx) > 32000
            or len(sessions) * max(len(s.series) for s in sessions) > 550000
        ):
            raise ValueError(
                "Too many training starts or padded bins. Split the recordings into smaller cohorts."
            )
        self.blocks = blocks(idx)
        self.updates = sum(bool(len(k.ids)) for k in self.blocks)
        pairs, diary = rectangular(sessions)
        observed = a.normalize(pairs)
        self.observed = torch.from_numpy(observed)
        starts = gather(sessions, idx, diary=True)
        self.prefix = torch.empty((3, *diary.shape[:2], a.WIDTH), dtype=torch.float32)
        self.branches = torch.empty(
            (3, 3, len(idx), STEP, a.WIDTH), dtype=torch.float32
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
        self.targets = torch.from_numpy(a.normalize(gather(sessions, idx)))
        seen = torch.isfinite(self.targets)
        if not seen[:, np.subtract(ENDPOINTS, 1)].all():
            raise ValueError("Missing training endpoints")
        share = torch.as_tensor(weights(idx), dtype=torch.float32)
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


@contextmanager
def cpu_training():
    """Do not leave the caller with different RNG, thread or deterministic settings."""
    import torch

    threads = torch.get_num_threads()
    mode = torch.are_deterministic_algorithms_enabled()
    warn = torch.is_deterministic_algorithms_warn_only_enabled()
    with torch.random.fork_rng(devices=[]), torch.device("cpu"):
        try:
            torch.set_num_threads(1)
            torch.use_deterministic_algorithms(True)
            yield
        finally:
            torch.use_deterministic_algorithms(mode, warn_only=warn)
            torch.set_num_threads(threads)


def fit(dataset, seed, *, epochs=None):
    count = a.CONFIG["epochs"] if epochs is None else epochs
    if type(count) is not int or not 1 <= count <= 64:
        raise ValueError("Use 1 to 64 epochs")
    with cpu_training():
        return _fit(dataset, seed, count)


def _fit(dataset, seed, epochs):
    import torch

    torch.random.default_generator.manual_seed(seed)
    rng = np.random.default_rng(seed)
    cfg = a.CONFIG
    net = a.model()
    optimizer = torch.optim.AdamW(
        net.parameters(), lr=cfg["lr"], weight_decay=cfg["decay"]
    )
    trace = []
    for _ in range(epochs):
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
