"""Learn entire second-hour CGM paths from Brno, partitioned by person."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_path_data as data
    from . import meal_path_model as m
    from . import meal_path_score as score
else:
    import meal_path_data as data
    import meal_path_model as m
    import meal_path_score as score


def network(sequence, target, mass, seed):
    import torch
    from torch import nn
    from torch.nn.functional import huber_loss

    torch.manual_seed(seed)
    dtype = torch.float64
    layer = nn.GRU(7, m.HIDDEN, batch_first=True, dtype=dtype)
    head = nn.Linear(m.HIDDEN, 1, dtype=dtype)
    opt = torch.optim.AdamW(
        [*layer.parameters(), *head.parameters()],
        lr=m.RATE,
        weight_decay=m.PENALTY,
        foreach=False,
    )
    x, y, w = [torch.as_tensor(v, dtype=dtype) for v in (sequence, target, mass)]

    def apply():
        hidden, _ = layer(x)
        return head(hidden[:, 4:]).squeeze(-1)

    for _ in range(m.STEPS):
        opt.zero_grad(set_to_none=True)
        loss = huber_loss(apply(), y, reduction="none").mean(dim=1)
        torch.dot(loss, w).backward()
        opt.step()
    with torch.no_grad():
        params = {
            "ih": layer.weight_ih_l0.tolist(),
            "hh": layer.weight_hh_l0.tolist(),
            "bi": layer.bias_ih_l0.tolist(),
            "bh": layer.bias_hh_l0.tolist(),
            "w": head.weight[0].tolist(),
            "b": head.bias.item(),
        }
        reference = apply().numpy()
        np.testing.assert_allclose(
            m.recurrent(sequence, params), reference, atol=2e-13, rtol=0
        )
        saved = score.common.rounded(params)
        np.testing.assert_allclose(
            m.recurrent(sequence, saved), reference, atol=2e-8, rtol=0
        )
    return saved


def train(panel):
    mass = m.hour.weights(panel.ids)
    params = {
        "linear": score.common.rounded(m.regress(panel.prefix, panel.truth, panel.ids))
    }
    for method in ("gru", "sensor"):
        x, a = m.features(panel.prefix, ablate=method == "sensor")
        target = (panel.truth - a) / m.SCALE
        params[method] = [network(x, target, mass, seed) for seed in m.SEEDS]
    return params


def splits(ids):
    keys, ix = np.unique(ids, return_inverse=True)
    if len(keys) < m.FOLDS:
        raise ValueError("Too few different people")
    groups = ix % m.FOLDS
    for fold in range(m.FOLDS):
        test = groups == fold
        calibration = groups == (fold + 1) % m.FOLDS
        yield ~(test | calibration), calibration, test


def run(directory, download=False):
    import torch

    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    panel, flow = data.brno(directory, download)
    out = score.Forecasts.empty(len(panel.ids))
    counts = []
    for i, (train_mask, cal_mask, held_mask) in enumerate(splits(panel.ids)):
        fit, cal, held = [
            panel.take(mask) for mask in (train_mask, cal_mask, held_mask)
        ]
        counts.append([len(np.unique(a.ids)) for a in (fit, cal, held)])
        params = train(fit)
        radius = m.radii(cal.ids, m.predict(cal.prefix, params), cal.truth)
        out.assign(np.flatnonzero(held_mask), held, params, radius)
        print("Finished fold", i + 1, "of", m.FOLDS, flush=True)
    internal = score.report(panel, out)
    settings = {
        **m.SPEC,
        "manifest": data.day.data.source.MANIFEST,
        "files": data.day.data.sim.FILES,
        "people": internal["people"],
        "meals": internal["meals"],
    }
    dev = {
        **settings,
        "flow": flow,
        "partitions": counts,
        "all": internal,
        "delay": score.delayed(panel, out),
    }
    fit = {
        **settings,
        "parameters": train(panel),
        "radius": m.radii(panel.ids, out.center, panel.truth),
    }
    return fit, dev


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("brno", type=Path)
    p.add_argument("--download", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    fit, dev = run(args.brno, args.download)
    score.common.dump(m.FIT, fit, args.check)
    score.common.dump(m.DEV, dev, args.check)
    print(
        f"Brno · {fit['people']} people · {fit['meals']} meals",
        dev["all"]["paired"]["gru_vs_linear"]["mae"],
    )


if __name__ == "__main__":
    main()
