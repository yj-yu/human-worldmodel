"""Train the point and radius networks only on Brno and Shanghai T2DM.

Run with the PyTorch build recorded in SENSOR_TREND.md. All recordings
are read locally. No external test file is an argument to this program.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import sensor_trend_data as data
    from . import sensor_trend_model as m
else:
    import sensor_trend_data as data
    import sensor_trend_model as m

SITES = ("brno", "shanghai")


def split(person):
    keys = np.unique(person)
    if len(keys) < 5:
        raise ValueError("Too few people for calibration")
    mask = np.isin(person, keys[::5])
    if np.intersect1d(person[mask], person[~mask]).size:
        raise ValueError("Participant crosses partitions")
    return mask


def development(brno, shanghai, download=False):
    ref = m.reference()
    train = []
    calibration = {}
    record = {}
    for name, directory in zip(SITES, (brno, shanghai), strict=True):
        p, flow = data.read(name, directory, download)
        choose = split(p.person)
        v = m.features(p.past, ref)
        record[name] = {
            "observations": flow,
            "training": summary(p.person[~choose]),
            "calibration": summary(p.person[choose]),
        }
        print(name, record[name], flush=True)
        train.append(
            (
                v.keep(~choose),
                p.target[~choose],
                m.weights(p.person[~choose]) / len(SITES),
            )
        )
        calibration[name] = (v.keep(choose), p.keep(choose))
    inputs, target, mass = zip(*train, strict=True)
    return (
        record,
        (m.join(inputs), np.concatenate(target), np.concatenate(mass)),
        calibration,
    )


def summary(person):
    return {"people": len(np.unique(person)), "issues": len(person)}


def fit_head(head, seed, v, y, mass, benchmark=None):
    import torch
    from torch import nn

    if head not in m.HEADS or seed not in m.SEEDS:
        raise ValueError("Invalid model specification")
    if (
        mass.shape != y.shape
        or y.shape != v.now.shape
        or not np.isclose(mass.sum(), 1)
        or not np.all(mass > 0)
    ):
        raise ValueError("Invalid training weights")
    torch.manual_seed(seed)
    order = torch.Generator().manual_seed(seed)
    spec = m.SPEC
    x = torch.tensor(v.x, dtype=torch.float32)
    if head == "width":
        if benchmark is None or benchmark.shape != y.shape:
            raise ValueError("Missing fixed point errors")
        objective = abs(benchmark - y) / m.SCALE
    else:
        if benchmark is not None:
            raise ValueError("Point targets use only the adaptive offset")
        objective = (y - v.now) / m.SCALE - v.offset
    target = torch.tensor(objective, dtype=torch.float32)
    relative = torch.tensor(mass * len(y), dtype=torch.float32)
    layers = (
        [nn.Linear(12, 1)]
        if head == "linear"
        else [
            nn.Linear(12, 24),
            nn.Tanh(),
            nn.Linear(24, 12),
            nn.Tanh(),
            nn.Linear(12, 1),
        ]
    )
    if head == "width":
        layers.append(nn.Softplus())
    net = nn.Sequential(*layers)
    # The comparison in SENSOR_TREND_PLAN specifies an unpenalized
    # intercept for the linear ablation. AdamW decays biases by default.
    parameters = (
        [{"params": [net[0].weight]}, {"params": [net[0].bias], "weight_decay": 0.0}]
        if head == "linear"
        else net.parameters()
    )
    optimizer = torch.optim.AdamW(parameters, lr=spec["lr"], weight_decay=spec["decay"])
    for _ in range(spec["epochs"]):
        for ix in torch.randperm(len(y), generator=order).split(spec["batch"]):
            out = net(x[ix])[:, 0]
            if head == "width":
                d = target[ix] - out - spec["width_floor"]
                loss = torch.maximum(0.9 * d, -0.1 * d)
            else:
                loss = nn.functional.smooth_l1_loss(
                    out, target[ix], beta=spec["beta"], reduction="none"
                )
            optimizer.zero_grad(set_to_none=True)
            (loss * relative[ix]).mean().backward()
            optimizer.step()
    params = [
        [layer.weight.detach().tolist(), layer.bias.detach().tolist()]
        for layer in net
        if isinstance(layer, nn.Linear)
    ]
    with torch.no_grad():
        result = net(x)[:, 0].numpy().astype(float) + (
            spec["width_floor"] if head == "width" else 0
        )
    portable = m.ensemble(v.x, {head: [params] * len(m.SEEDS)}, head)
    np.testing.assert_allclose(result, portable, rtol=3e-6, atol=2e-6)
    print(
        "fit",
        head,
        seed,
        "portable error",
        float(np.max(abs(result - portable))),
        flush=True,
    )
    return params


def estimate(v, target, mass):
    import torch

    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    models = {}
    for k in (m.MAIN, "linear"):
        models[k] = [fit_head(k, s, v, target, mass) for s in m.SEEDS]
    benchmark = v.now + m.SCALE * m.prior.cap(
        v.offset + m.ensemble(v.x, models, m.MAIN)
    )
    models["width"] = [
        fit_head("width", s, v, target, mass, benchmark) for s in m.SEEDS
    ]
    return models


def calibrate(calibration, models):
    people = []
    inputs = []
    truth = []
    for name in SITES:
        v, p = calibration[name]
        people.append(m.weights(p.person) / len(SITES))
        inputs.append(v)
        truth.append(p.target)
    return m.calibrate(
        m.predict(m.join(inputs), models), np.concatenate(truth), np.concatenate(people)
    )


def build(brno, shanghai, download=False):
    counts, training, calibration = development(brno, shanghai, download)
    models = estimate(*training)
    factors = calibrate(calibration, models)
    payload = {
        "spec": m.SPEC,
        "models": models,
        "factor": factors,
        "previous": m.reference(),
        "source": {key: data.DIGESTS[key] for key in SITES},
        "development": counts,
    }
    return payload, calibration


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("brno", type=Path)
    cli.add_argument("shanghai", type=Path)
    cli.add_argument("--download", action="store_true")
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    payload, _ = build(args.brno, args.shanghai, args.download)
    m.save(payload, m.FIT, args.check)


if __name__ == "__main__":
    main()
