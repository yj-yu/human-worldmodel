"""Train the paired sensor forecaster on Brno only. Requires CPU PyTorch."""

from __future__ import annotations

import argparse
import os
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

if __package__:
    from . import calibration_data as data
else:
    import calibration_data as data

c = data.c
SEEDS = (2069, 3109)
POLICIES = (0.31, 0.23, 0.34, 0.12)
RECIPE = {
    "epochs": 18,
    "seeds": list(SEEDS),
    "batch": 192,
    "learning_rate": 0.003,
    "no_motion": 0.25,
    "recent_only": 0.20,
    "policies": dict(zip(data.MODES, POLICIES, strict=True)),
    "hidden": c.HIDDEN,
    "prior_bins": c.PRIOR,
    "input_size": c.INPUTS,
}


def model():
    import torch

    class Trajectory(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.state = torch.nn.GRU(c.INPUTS, c.HIDDEN, batch_first=True)
            self.read = torch.nn.Linear(c.HIDDEN, 6)

        def forward(self, x):
            state, _ = self.state(x)
            y = self.read(state[:, c.RECENT :])
            return y[..., :2], 0.03 + torch.nn.functional.softplus(y[..., 2:])

    return Trajectory()


def design(rows, recent):
    h = rows.history[:, -c.RECENT :] if recent else rows.history
    ref = c.reference(h)
    x = np.concatenate((rows.logs, c.features(h, ref)), axis=2)
    y = (rows.targets - h[:, -1:]) / ref.scale[:, None]
    return x, y.astype(np.float32)


def fit(rows, seed, epochs=RECIPE["epochs"]):
    import torch
    from torch.nn.functional import smooth_l1_loss

    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    net = model()
    optimizer = torch.optim.AdamW(
        net.parameters(), lr=RECIPE["learning_rate"], weight_decay=0.001
    )
    x, target = (
        torch.from_numpy(np.stack(a))
        for a in zip(design(rows, False), design(rows, True), strict=True)
    )
    keep = torch.isfinite(target[0])
    target = torch.nan_to_num(target)
    norm = keep / keep.sum(dim=1, keepdim=True).clamp_min(1)
    masks = torch.from_numpy(
        np.stack(
            [data.mask(k, disabled) for disabled in (False, True) for k in data.MODES]
        )
    )
    n = len(rows)
    weights = data.groups(rows.people)
    trajectory = []
    for epoch in range(epochs):
        ids = rng.choice(n, n, p=weights)
        policy = rng.choice(len(POLICIES), n, p=POLICIES)
        policy += len(POLICIES) * (rng.random(n) < RECIPE["no_motion"])
        short = (rng.random(n) < RECIPE["recent_only"]).astype(np.int64)
        total = 0.0
        for start in range(0, n, RECIPE["batch"]):
            part = slice(start, start + RECIPE["batch"])
            i = ids[part]
            batch = x[short[part], i]
            batch[..., :16] *= masks[policy[part]]
            y = target[short[part], i]
            optimizer.zero_grad(set_to_none=True)
            point, spread = net(batch)
            # Score changes in personal units. The two asymmetric distances
            # learn tails without dragging the median to one side.
            error = y - point.detach()
            lower, upper = spread.chunk(2, dim=-1)
            loss = smooth_l1_loss(point, y, beta=0.12, reduction="none")
            for tail in (-error - lower, error - upper):
                loss = loss + 0.5 * torch.maximum(0.9 * tail, -0.1 * tail)
            value = (loss * norm[i]).sum(dim=1).mean()
            value.backward()
            torch.nn.utils.clip_grad_norm_(
                net.parameters(), 1.0, error_if_nonfinite=True
            )
            optimizer.step()
            total += float(value.detach()) * len(i)
        trajectory.append(total / n)
    return {
        k: v.detach().numpy().copy() for k, v in net.state_dict().items()
    }, trajectory


def fit_fold(task):
    folder, fold = task
    with np.load(folder / "train.npz", allow_pickle=False) as arr:
        rows = data.Panel(**dict(arr))
    if fold < 7:
        train, _, _ = data.m.split(rows.people, fold)
        rows = rows.take(train)
    ensemble, losses = [], []
    start = time.monotonic()
    for seed in SEEDS:
        params, loss = fit(rows, seed)
        print(
            f"fold {fold}, seed {seed}, loss {loss[0]:.4f} → {loss[-1]:.4f}, "
            f"{time.monotonic() - start:.1f}s",
            flush=True,
        )
        ensemble.append(params)
        losses.append(loss)
    record = {
        "plan": data.PLAN,
        "recipe": RECIPE,
        "fold": fold,
        "net": ensemble,
        "loss": losses,
        "people": len(np.unique(rows.people)),
        "windows": len(rows),
    }
    (folder / f"personal-{fold}.json").write_text(
        data.train.dump(record), encoding="utf-8"
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("brno", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--jobs", type=int, choices=range(1, 5), default=1)
    args = p.parse_args()
    os.umask(0o077)
    folder = data.train.private(args.output)
    if any(folder.iterdir()):
        p.error("Choose an empty private directory outside the checkout")
    import torch

    print("numpy", np.__version__, "torch", torch.__version__, flush=True)
    d = data.brno(args.brno)
    sample = d.take(d.trainable)
    print("Brno", len(d), "issues,", len(sample), "training rows", flush=True)
    cache = folder / "train.npz"
    try:
        np.savez(cache, **vars(sample))
        with ProcessPoolExecutor(max_workers=args.jobs) as pool:
            list(pool.map(fit_fold, [(folder, i) for i in data.train.SPLITS]))
    finally:
        cache.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
