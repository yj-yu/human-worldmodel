"""Learn Brno transitions. Run without any other dataset or evaluation path."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import exercise_step_data as data
    from . import exercise_step_model as m
else:
    import exercise_step_data as data
    import exercise_step_model as m


def linear(x, targets, weights):
    """Unpenalized intercept. Weights sum to one over all participants."""
    center = weights @ x
    offset = weights @ targets
    dx = x - center
    cov = dx.T * weights
    slope = np.linalg.solve(
        cov @ dx + m.PENALTY * np.eye(x.shape[1]), cov @ (targets - offset)
    )
    return {
        "center": center.tolist(),
        "offset": offset.tolist(),
        "slope": slope.tolist(),
    }


def networks(x, targets, weights):
    import torch
    from torch import nn

    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    center = weights @ x
    values, goal, weight = [
        torch.tensor(a, dtype=torch.float64) for a in (x - center, targets, weights)
    ]
    output = []
    for seed in m.SEEDS:
        torch.manual_seed(seed)
        net = nn.Sequential(
            nn.Linear(x.shape[1], 24, dtype=torch.float64),
            nn.Tanh(),
            nn.Linear(24, 12, dtype=torch.float64),
            nn.Tanh(),
            nn.Linear(12, 5, dtype=torch.float64),
        )
        opt = torch.optim.AdamW(
            net.parameters(), lr=0.005, weight_decay=0.01, foreach=False
        )
        for _ in range(240):
            opt.zero_grad(set_to_none=True)
            loss = nn.functional.smooth_l1_loss(
                net(values), goal, reduction="none"
            ).mean(dim=1)
            torch.dot(weight, loss).backward()
            opt.step()
        result = [
            [layer.weight.detach().tolist(), layer.bias.detach().tolist()]
            for layer in net
            if isinstance(layer, nn.Linear)
        ]
        trial = {"networks": [result], "center": center.tolist()}
        np.testing.assert_allclose(
            net(values).detach().numpy(), m.evaluate(x, trial), atol=1e-11, rtol=1e-11
        )
        output.append(result)
    return {"networks": output, "center": center.tolist()}


def fit(w, *, neural=True):
    if w.steps != 1 or w.power is None:
        raise ValueError("use Brno one-step training windows")
    weight = m.masses(w.group)
    y = (w.truth[:, 0] - w.history[:, -1]) / m.DELTA
    out = {}
    for name in ("action", "blind", "joint", *m.SIGNALS[:4]):
        col = slice(None)
        if name == "joint":
            col = slice(4)
        if name in m.SIGNALS:
            col = [m.SIGNALS.index(name)]
        out[name] = linear(m.inputs(w.history, w.power, name), y[:, col], weight)
    if neural:
        out["neural"] = networks(m.inputs(w.history, w.power, "neural"), y, weight)
    return out


def package(files):
    grouped, counts = data.summarize(files, True)
    training, missing = data.windows(grouped)
    return {
        "version": 1,
        "plan": m.PLAN,
        "source": "Šaclová et al., BUT CGM v1.0.0, PhysioNet, 10.13026/hv8f-3w60, CC BY 4.0. Binned and fitted.",
        "limits": "Rising steps. Internal cycling evaluation only. Predictions are 30-second means, not clinical estimates.",
        "duration": m.DURATION,
        "channels": list(m.SIGNALS),
        "level": m.LEVEL.tolist(),
        "change": m.DELTA.tolist(),
        "penalty": m.PENALTY,
        "seeds": list(m.SEEDS),
        "source_counts": counts,
        "missing": missing,
        "people": len(np.unique(training.group)),
        "windows": len(training.group),
        "models": fit(training),
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("brno", type=Path)
    ap.add_argument("--download", action="store_true")
    ap.add_argument("--check", action="store_true")
    opt = ap.parse_args()
    bundle = package(data.brno(opt.brno, opt.download))
    m.save(bundle, m.FIT, opt.check)


if __name__ == "__main__":
    main()
