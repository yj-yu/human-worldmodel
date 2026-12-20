"""Independent calculation of the 60-minute direct interval and cue test.

Use calendar-based readers, a double-precision GRU, NumPy's weighted
quantile and direct expected scores instead of training/evaluation code.
Source descriptions and transformations are in ACTIVITY.md and CUE.md.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import activity_review as bins
    from . import rollout_review as raw
else:
    import activity_review as bins
    import rollout_review as raw


def forward(params, h, minutes, stride):
    p = {k: np.asarray(v) for k, v in params.items()}
    w = p["history.weight_ih_l0"]
    z = p["history.weight_hh_l0"]
    state = np.zeros((len(h), z.shape[1]))

    def sigmoid(x):
        return 0.5 + 0.5 * np.tanh(0.5 * x)

    for k in range(24):
        phi = (minutes - 5 * (24 - k)) * np.pi / 720
        hr = h[:, k]
        count = stride[:, k]
        x = np.column_stack(
            (
                np.sin(phi),
                np.cos(phi),
                np.nan_to_num((hr - 75.0) / 15.0),
                np.isfinite(hr),
                np.nan_to_num(count / 300).clip(0, 4),
                np.isfinite(count),
            )
        )
        i = x[:, : w.shape[1]] @ w.T + p["history.bias_ih_l0"]
        a = state @ z.T + p["history.bias_hh_l0"]
        r, g, _ = np.split(i + a, 3, axis=1)
        val = np.tanh(i[:, 64:] + sigmoid(r) * a[:, 64:])
        state = val + sigmoid(g) * (state - val)
    output = (state @ p["out.weight"].T + p["out.bias"])[:, 10:20]
    block = output[:, :9].reshape(-1, 3, 3)
    median = h[:, -1, None] + 15.0 * block[:, :, 1]
    return np.stack(
        (
            median - 15.0 * np.logaddexp(0, block[:, :, 0]),
            median,
            median + 15.0 * np.logaddexp(0, block[:, :, 2]),
        ),
        axis=2,
    ), sigmoid(output[:, 9])


def predict(row, models):
    h, t, v, steps, s = row[:5]
    pair = [forward(param, h, t, s) for param in models]
    q, prob = zip(*pair, strict=True)
    return v, steps >= 300, np.mean(q, axis=0), np.mean(prob, axis=0)


def adjustment(people):
    means = []
    for j in range(3):
        parts = []
        for y, high, q, _ in people:
            mask = (np.ones(len(y), bool), ~high, high)[j]
            e = np.maximum(q[:, j, 0] - y, y - q[:, j, 2])
            if mask.any():
                parts.append(e[mask])
        x = np.concatenate(parts)
        assert len(parts) >= 4 and len(x) >= 30
        w = np.concatenate([np.full(len(v), 1 / len(v)) for v in parts])
        means.append(np.quantile(x, 0.9, method="inverted_cdf", weights=w))
    return np.array(means)


def measure(sample, adj):
    y, event, q, p = sample

    def describe(j):
        change = adj[j]
        # None of the tested Spanish and later watch intervals should invert.
        a, b = q[:, j, 0] - change, q[:, j, 2] + change
        assert np.all((a <= q[:, j, 1]) & (b >= q[:, j, 1]))
        hit = (y >= a) & (y <= b)
        loss = b - a + 20 * (np.maximum(0, y - b) + np.maximum(0, a - y))
        return np.column_stack((np.abs(y - q[:, j, 1]), hit, b - a, loss, y < a, y > b))

    direct = describe(0)
    high = describe(2)
    oracle = np.where(event[:, None], high, describe(1))
    stats = [direct.mean(0), oracle.mean(0)]
    if event.sum() >= 5:
        part = [direct.mean(0), direct[event].mean(0), oracle[event].mean(0)]
    else:
        part = None
    assumed = np.array([0.0, 0.01, 0.05, 0.10])
    prob = np.where(event[:, None], 0.8, assumed[None, :])
    expected = (1 - prob) * direct[:, 3:4] + prob * high[:, 3:4]
    return np.array(stats), part, expected.mean(0), np.mean((event - p) ** 2)


def verify(rows, path, variant, result, dev):
    def load(k):
        return json.loads((path / f"{variant}-{k}.json").read_text())["net"]

    cases = []
    if dev:
        for k in range(5):
            fits = load(k)
            correction = adjustment([predict(r, fits) for r in rows[(k + 1) % 5 :: 5]])
            cases.extend(measure(predict(r, fits), correction) for r in rows[k::5])
    else:
        predictions = [predict(r, load(5)) for r in rows]
        cases = [
            measure(r, adjustment(predictions[:i] + predictions[i + 1 :]))
            for i, r in enumerate(predictions)
        ]
    all_rows, sub, scenario, brier = zip(*cases, strict=True)
    small = np.array([a for a in sub if a is not None])
    target = result["60"]
    assert len(cases) == result["groups"] and len(small) == target["eligible"]
    assert sum(len(r[0]) for r in rows) == result["origins"]
    mean = np.concatenate((np.mean(all_rows, 0), small.mean(0)))
    context = target[variant]

    def values(k, part):
        r = context[k][part]
        return [
            r[name] for name in ["mae", "coverage", "width", "score", "below", "above"]
        ]

    expected = [
        values("direct", "all"),
        values("oracle", "all"),
        values("direct", "matched"),
        values("direct", "high"),
        values("oracle", "high"),
    ]
    np.testing.assert_allclose(mean, expected, atol=3e-4, rtol=0)
    assert abs(np.mean(brier) - context["brier"]) < 1e-6
    print(
        "development" if dev else "survey",
        variant,
        "60-minute agreement",
        len(rows),
        len(small),
        flush=True,
    )
    if variant == "steps":
        y = np.mean(scenario, 0)
        grid = target["cue"]["grid"][1:5]
        np.testing.assert_allclose(
            y, [r["overall"]["score"] for r in grid], atol=0.0001, rtol=0
        )
        root = (mean[0, 3] - y[0]) * 0.1 / (y[-1] - y[0])
        assert abs(root - target["cue"]["threshold_at_80"]["root"]) < 1e-6
        print("score crossover reproduced", round(float(root), 6), flush=True)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for k in ("hupa", "survey", "scratch"):
        p.add_argument(k, type=Path)
    opt = p.parse_args()
    results = bins.read("cue_results.json")
    for key, rows in (
        ("development", raw.load(opt.hupa, with_steps=True)),
        ("survey", bins.watch(opt.survey)),
    ):
        for variant in ("pulse", "steps"):
            verify(rows, opt.scratch, variant, results[key], key == "development")


if __name__ == "__main__":
    main()
