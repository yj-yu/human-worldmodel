"""Audit saved meal-path fits and transfer scores with BFGS and GRUCell.

The source loaders and nutrient simulations are shared. Design matrices,
network inputs, predictions, person summaries and resampling are recomputed
here without the training, feature-engineering and scoring implementations.
No participant-level values are written or printed.
"""

from __future__ import annotations

import argparse
from collections import Counter
from dataclasses import replace
from pathlib import Path

import numpy as np
import torch
from scipy.optimize import minimize
from scipy.special import huber
from torch import nn

if __package__:
    from . import meal_path_assets as assets
    from . import meal_path_data as data
    from . import meal_path_pairs as pairs
else:
    import meal_path_assets as assets
    import meal_path_data as data
    import meal_path_pairs as pairs


def same(left, right, tolerance=1e-8):
    a, b = np.asarray(left), np.asarray(right)
    if a.shape != b.shape or not np.allclose(a, b, rtol=0, atol=tolerance):
        raise ValueError("Mismatch in the independent numerical check")


def regression(features, labels, people):
    counts = Counter(people)
    weights = np.array([1 / (len(counts) * counts[p]) for p in people])

    def loss(theta):
        diff = features @ theta - labels
        value = weights @ huber(1, diff) + 0.05 * sum(theta[1:] ** 2)
        grad = features.T @ (weights * np.clip(diff, -1, 1))
        grad[1:] += 0.1 * theta[1:]
        return value, grad

    result = minimize(
        loss,
        np.zeros(features.shape[1]),
        jac=True,
        method="BFGS",
        options={"gtol": 1e-11},
    )
    if not np.max(np.abs(result.jac)) < 1e-7:
        raise ValueError("Check BFGS convergence")
    return result.x


@torch.no_grad()
def apply_cell(net, track):
    def tensor(values):
        return torch.tensor(values, dtype=torch.float64)

    state = torch.zeros((len(track[0]), 8), dtype=torch.float64)
    step = nn.GRUCell(7, 8, dtype=torch.float64)
    step.load_state_dict(
        {
            "weight_ih": tensor(net["ih"]),
            "weight_hh": tensor(net["hh"]),
            "bias_ih": tensor(net["bi"]),
            "bias_hh": tensor(net["bh"]),
        }
    )
    path = []
    for row in track:
        state = step(tensor(row), state)
        path.append((state @ tensor(net["w"]) + net["b"]).numpy())
    return np.column_stack(path[4:])


def compute(prefix, parameters, *, training=None):
    obs, b, ctx = prefix.changes, prefix.body, prefix.context
    n = len(obs)
    z = np.minimum(60, np.maximum(-60, ctx[:, 1] - ctx[:, 0]))
    v = np.minimum(60, ctx[:, 2]) - 20

    def decay(ref):
        return ref[:, 4:] + np.outer(
            obs[:, -1] - ref[:, 3], np.exp(-np.arange(1, 5) / 3)
        )

    anchor = decay(b)
    separate = []
    for j, coef in enumerate(parameters["linear"]):
        features = np.c_[
            np.ones(n), (obs - b[:, (0, 1, 3)]) / 20, z / 20, v / 20, b[:, : 5 + j] / 20
        ]
        if training is not None:
            labels = (training.truth[:, j] - anchor[:, j]) / 20
            same(regression(features, labels, training.ids), coef, 7e-7)
        separate.append(anchor[:, j] + 20 * (features @ coef))
    predictions = {
        "linear": np.column_stack(separate),
        "body": b[:, 4:],
        "decay": anchor,
        "hold": np.repeat(obs[:, 2:], 4, axis=1),
    }
    for key in ("gru", "sensor"):
        ref = b if key == "gru" else np.zeros_like(b)
        track = []
        for j in range(8):
            x = ref[:, j]
            prev = ref[:, j - 1] if j else 0
            slot = {0: 0, 1: 1, 3: 2}.get(j, -1)
            received = obs[:, slot] - x if slot >= 0 else np.zeros(n)
            track.append(
                np.c_[
                    x / 20,
                    (x - prev) / 20,
                    received / 20,
                    np.full(n, float(slot >= 0)),
                    z / 20,
                    v / 20,
                    np.full(n, (j + 1) / 8),
                ]
            )
        results = [apply_cell(net, track) for net in parameters[key]]
        predictions[key] = decay(ref) + np.mean(results, axis=0) * 20
    expected = assets.m.predict(prefix, parameters)
    for key, array in predictions.items():
        same(expected[key], array, 1e-9)
    return predictions


def verify(panel, record, saved, *, skip):
    predictions = compute(panel.prefix, saved["parameters"])
    groups = sorted(set(panel.ids))

    def people(values):
        return np.array(
            [np.mean(values[panel.ids == person], axis=0) for person in groups]
        )

    indices = np.random.default_rng(50613).choice(
        len(groups), size=(10000, len(groups)), replace=True
    )

    def compare(difference, item):
        same(difference.mean(), item["difference"])
        same(np.quantile(difference[indices].mean(1), [0.025, 0.975]), item["interval"])
        same(np.sum(difference < 0), item["improved"])
        same(np.sum(difference == 0), item["ties"])

    losses = {}
    for k, array in predictions.items():
        err = (array - panel.truth)[:, skip:]
        widths = saved["radius"][k] * np.sqrt(np.arange(1, 5)[skip:] / 4)
        losses[k] = people(np.mean(abs(err), axis=1))
        inside = abs(err) <= widths
        reference = panel.prefix.changes[:, 2]
        values = {
            "joint": people(np.all(inside, axis=1)).mean(),
            "coverage": people(inside).mean(),
            "mae": losses[k].mean(),
            "point_mae": people(abs(err)).mean(axis=0),
            "bias": people(err).mean(),
            "point_bias": people(err).mean(axis=0),
            "point_coverage": people(inside).mean(axis=0),
            "width": 2 * widths.mean(),
            "point_width": 2 * widths,
            "direction_error": people(
                np.sign(array[:, -1] - reference)
                != np.sign(panel.truth[:, -1] - reference)
            ).mean(),
            "peak_mae": people(
                abs(array[:, skip:].max(axis=1) - panel.truth[:, skip:].max(axis=1))
            ).mean(),
        }
        for stat, y in values.items():
            same(record["methods"][k][stat], y)
    for pair, stats in record["paired"].items():
        first, second = pair.split("_vs_")
        compare(losses[first] - losses[second], stats["mae"])

    if "delay" in record:
        # The primary external set has no losses to the earlier windows.
        if not np.isfinite(panel.delayed).all():
            raise ValueError("Unexpected missing windows in Duke")
        later = compute(
            replace(panel.prefix, changes=panel.delayed), saved["parameters"]
        )
        for key, array in later.items():
            loss = people(np.mean(abs(array - panel.truth), axis=1))
            check = record["delay"]["mae"][key]
            same(loss.mean(), check["delayed"])
            compare(loss - losses[key], check)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("brno", type=Path)
    cli.add_argument("duke", type=Path)
    cli.add_argument("archive", type=Path)
    args = cli.parse_args()
    torch.set_num_threads(1)
    saved, _, ext = assets.load()
    training, _ = data.brno(args.brno)
    compute(training.prefix, saved["parameters"], training=training)
    print("Verified the Brno regression coefficients and recurrent outputs")
    primary, _ = assets.transfer.duke(args.duke)
    verify(primary, ext["duke"]["all"], saved, skip=0)
    print("Verified the four Duke checkpoints and five-minute shift")
    _, dexcom, libre = pairs.read(args.archive)
    for key, panel in (
        ("dexcom", dexcom),
        ("libre", libre),
        ("both", pairs.combine(dexcom, libre)),
    ):
        verify(panel, ext["paired"][key], saved, skip=1)
    print("Verified both device summaries and the paired checks")


if __name__ == "__main__":
    main()
