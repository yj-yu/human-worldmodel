"""Audit a bounded interpolant and its mixture weights, see PUPIL_TRANSFER.md."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import pupil as p
else:
    import pupil as p

SOURCE = Path(__file__).resolve()
OUT = SOURCE.with_suffix(".json")
LIGHTS = np.r_[5.0, 10.0 ** np.arange(1, 4.5, 0.5)]
AGES = (18, 87)


def monotone(values):
    """Project onto the decreasing cone by pooling adjacent violations."""
    stack = []
    for value in values:
        stack.append((float(value), 1))
        while len(stack) >= 2:
            a, n = stack[-2]
            b, m = stack[-1]
            if a / n >= b / m:
                break
            stack[-2:] = [(a + b, n + m)]
    return np.array([s / n for s, n in stack for _ in range(n)])


def basis(lux, age):
    interp = np.interp(np.log10(lux), np.log10(LIGHTS), np.arange(len(LIGHTS)))
    light = np.maximum(1.0 - np.abs(interp[:, None] - np.arange(len(LIGHTS))), 0.0)
    weight = np.clip((age[:, None] - AGES[0]) / (AGES[1] - AGES[0]), 0.0, 1.0)
    return np.column_stack([light * (1 - weight), light * weight])


def solve(design, target, weights):
    k = len(LIGHTS)
    d2 = np.diff(np.eye(k), n=2, axis=0)
    penalty = 0.15 * np.kron(np.eye(2), d2.T @ d2)
    q = design.T @ (weights[:, None] * design) + penalty
    b = design.T @ (weights * target)
    step = 1.0 / np.linalg.eigvalsh(q)[-1]
    beta = np.full(2 * k, 4.0)
    for _ in range(30000):
        x = beta - step * (q @ beta - b)
        x = np.clip(np.r_[monotone(x[:k]), monotone(x[k:])], 1.0, 9.0)
        if max(abs(x - beta)) < 1e-12:
            return x
        beta = x
    raise ValueError("Pupil curve did not converge")


def fit(blocks):
    obs = np.vstack(blocks)
    weights = np.repeat([1 / len(b) for b in blocks], list(map(len, blocks)))
    x = basis(obs[:, 2], obs[:, 1])
    y = obs[:, 0]
    theta = solve(x, y, weights).round(9)
    now = x @ theta
    before = basis(obs[:, 4], obs[:, 1]) @ theta

    def mixing(c):
        change = (before - now) * c
        norm = weights @ (change**2)
        return (
            round(float(np.clip((weights * change) @ (y - now) / norm, 0.0, 1.0)), 9)
            if norm
            else 0.0
        )

    return {
        "age": list(AGES),
        "lux": LIGHTS.tolist(),
        "mm": theta.reshape(2, -1).tolist(),
        "dimming": mixing(obs[:, 4] > obs[:, 2]),
        "brightening": mixing(obs[:, 4] < obs[:, 2]),
    }


def project(block, curve):
    coef = np.ravel(curve["mm"])
    current = basis(block[:, 2], block[:, 1]) @ coef
    previous = basis(block[:, 4], block[:, 1]) @ coef
    w = np.where(block[:, 4] > block[:, 2], curve["dimming"], curve["brightening"])
    return current, current + w * (previous - current)


def describe(blocks, curve):
    estimates = [project(b, curve) for b in blocks]
    out = {"people": len(blocks), "pairs": sum(map(len, blocks))}
    mse = []
    for j, name in enumerate(["current", "history"]):
        dev = [f[j] - b[:, 0] for b, f in zip(blocks, estimates, strict=True)]
        mse.append(np.array([np.mean(e**2) for e in dev]))
        out[name] = {
            "mae": float(np.mean([np.abs(e).mean() for e in dev])),
            "bias": float(np.mean([np.mean(e) for e in dev])),
            "rmse": float(np.mean(np.sqrt(mse[j]))),
            "mse": float(mse[j].mean()),
        }
    out["delta_mse"] = p.paired(mse[1] - mse[0])
    return p.tidy(out)


def build(csv, check):
    rows, train, test = p.load(csv)
    p.save(p.FIT, p.train(rows, train), True)
    blocks, stats = p.extract(rows, train, "Field")
    curve = fit(blocks)
    report = {
        "file_sha256": p.DIGEST,
        "development": stats,
        "curve": curve,
    }
    for phase in ("Field", "Lab"):
        data, _ = p.extract(rows, test, phase)
        report[phase] = describe(data, curve)
    p.save(OUT, report, check)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    report = build(args.csv, args.check)
    for key in ("curve", "Field", "Lab"):
        print(key, report[key])
