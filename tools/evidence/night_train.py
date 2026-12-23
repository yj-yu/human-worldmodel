"""Fit all five night generators on the even Sleep Cassette IDs only."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import night_data as data
    from . import night_kernel as k
else:
    import night_data as data
    import night_kernel as k

PLAN = "d3eacd3575eaf4dbeeabfc5ee98df5644b0344eb"
SEED = 6219


def table(group, y, n):
    counts = np.full((n, 5), 0.5)
    np.add.at(counts, (group, y), 1)
    return counts / counts.sum(axis=1, keepdims=True)


def objective(flat, x, target, offset):
    w = flat.reshape(x.shape[1], 5)
    z = x @ w + offset
    z -= z.max(axis=1, keepdims=True)
    p = np.exp(z)
    norm = p.sum(axis=1)
    value = np.log(norm).sum() - np.sum(target * z) + 2 * (flat @ flat)
    gradient = x.T @ (p / norm[:, None] - target) + 4 * w
    return value, gradient.ravel()


def logistic(c, x, y, chain):
    from scipy.optimize import minimize

    coeff = []
    for stage in range(5):
        select = c == stage
        fit = minimize(
            objective,
            np.zeros(x.shape[1] * 5),
            args=(x[select], k.HOT[y[select]], np.log(chain[stage])),
            jac=True,
            method="L-BFGS-B",
            options={"ftol": 1e-14, "gtol": 1e-8, "maxiter": 2000, "maxcor": 35},
        )
        if not fit.success or np.linalg.norm(fit.jac, np.inf) > 0.001:
            raise ValueError(
                f"Linear fit did not converge for group {stage}: {fit.message}, gradient {np.linalg.norm(fit.jac, np.inf)}"
            )
        coeff.append(fit.x.reshape(x.shape[1], 5))
    return np.round(coeff, 7).tolist()


def segments(obs):
    """No carryover between nights or across unscored gaps."""
    for j, valid in enumerate(obs.valid.T):
        edge = np.diff(np.r_[0, valid, 0])
        for a, b in zip(
            np.flatnonzero(edge == 1), np.flatnonzero(edge == -1), strict=True
        ):
            yield (slice(a, b), j)


def train_gru(obs, chain, epochs=72):
    import torch
    from torch import nn
    from torch.nn.utils.rnn import pad_sequence

    torch.set_num_threads(1)
    torch.manual_seed(SEED)
    torch.use_deterministic_algorithms(True)
    mask = list(segments(obs))

    def pad(a, value=0):
        return pad_sequence([torch.from_numpy(a[m]) for m in mask], padding_value=value)

    design = np.concatenate(
        (k.HOT[obs.current], obs.features[:, :, : k.DURATION]), axis=2
    )
    x = pad(design)
    y = pad(obs.label, -1)
    base = pad(np.log(chain)[obs.current])
    cell = nn.GRU(x.shape[2], k.CELLS, dtype=torch.float64)
    head = nn.Linear(k.CELLS, 5, dtype=torch.float64)
    params = [*cell.parameters(), *head.parameters()]
    optimizer = torch.optim.AdamW(params, lr=0.032, weight_decay=0.01)
    for i in range(epochs):
        optimizer.zero_grad()
        h, _ = cell(x)
        pred = head(h) + base
        loss = nn.functional.cross_entropy(
            pred.flatten(0, 1), y.flatten(), ignore_index=-1
        )
        loss.backward()
        nn.utils.clip_grad_norm_(params, 1.0, error_if_nonfinite=True)
        optimizer.step()
        if i == 0 or (i + 1) % 12 == 0:
            print("GRU", i + 1, round(loss.item(), 8), flush=True)
    return {
        name: np.round(v.numpy(), 7).tolist()
        for model in (cell, head)
        for name, v in model.state_dict().items()
    }


def fit(directory):
    nights, summary = data.read(directory, "train")
    if any(n.person % 2 for n in nights):
        raise ValueError("Unexpected split")
    obs = k.design(nights)
    t, c, x, y = obs.pairs()
    print("Training", summary, "adjacent pairs with lights off", len(t), flush=True)
    clock = table(t // 30, y, 32)
    chain = table(c, y, 5)
    out = {
        "plan": PLAN,
        "stages": data.STAGES,
        "inputs": summary,
        "pairs": len(t),
        "clock": clock.tolist(),
        "chain": chain.tolist(),
        "duration": logistic(c, x[:, : k.DURATION], y, chain),
        "memory": logistic(c, x, y, chain),
    }
    out["recurrent"] = train_gru(obs, chain)
    return out


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    payload = (
        json.dumps(
            fit(args.directory),
            allow_nan=False,
            ensure_ascii=False,
            separators=(",", ":"),
        )
        + "\n"
    )
    if args.write:
        k.OUT.write_text(payload)
    elif k.OUT.read_text() != payload:
        raise SystemExit("Different learned parameters")
    print("Verified trained parameters")
