"""Stronger baselines and performance near rest. Post hoc, see CHAIR.md."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from .chair_transfer import (
        RATE,
        Forecast,
        fit,
        load,
        paired,
        rounded,
        windows,
        without,
    )
else:
    from chair_transfer import (
        RATE,
        Forecast,
        fit,
        load,
        paired,
        rounded,
        windows,
        without,
    )


def height(row):
    return Forecast(row.inputs[:, ::4], row.targets, row.velocity)


def comparison(train, test, external):
    names = ("full", "height", "velocity", "damped", "hold", "gated")
    scores = {
        k: [] for k in ["all", "moving", "other", "other_25mm", "other_under_25mm"]
    }
    for i, r in enumerate(test):
        if not len(r.targets):
            continue
        selected = without(train, i, external)
        b, a = fit(selected)
        g, v = fit([height(p) for p in selected])
        # The optimal gain multiplying velocity under a squared-error loss.
        num = sum(np.mean(p.targets * p.velocity) for p in selected)
        den = sum(np.mean(p.velocity**2) for p in selected)
        full = r.inputs @ a + b
        moving = np.abs(r.velocity) > 0.10
        onset = np.abs(r.targets) >= 0.025
        pred = np.column_stack(
            [
                full,
                height(r).inputs @ v + g,
                r.velocity * 0.25,
                r.velocity * num / den,
                np.zeros_like(full),
                np.where(moving, full, 0),
            ]
        )
        e = np.abs(1000 * (r.targets[:, None] - pred))
        for key, take in (
            ("all", slice(None)),
            ("moving", moving),
            ("other", ~moving),
            ("other_25mm", ~moving & onset),
            ("other_under_25mm", ~moving & ~onset),
        ):
            if len(e[take]):
                scores[key].append((len(e[take]), e[take].mean(axis=0)))

    def summary(key, rows):
        if not rows:
            return {"people": 0, "windows": 0}
        n, parts = zip(*rows, strict=True)
        arr = np.stack(parts)
        result = {
            "people": len(n),
            "windows": sum(n),
            "mae_mm": dict(zip(names, arr.mean(axis=0).tolist(), strict=True)),
        }
        if key in ("all", "moving", "other"):
            for j in (1, 3, 5):
                result["full_minus_" + names[j]] = paired(arr[:, 0] - arr[:, j])
        return result

    return {k: summary(k, v) for k, v in scores.items()}


def analyze(train, test):
    def subset(strict):
        return [windows(p, RATE["miar"], strict) for p in test]

    dataset = [windows(x, RATE["comfi"]) for x in train]
    return {
        "comfi": comparison(dataset, dataset, False),
        "miar": comparison(dataset, subset(False), True),
        "miar_both_feet": comparison(dataset, subset(True), True),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path)
    args = parser.parse_args()
    report = analyze(load(args.data, "comfi"), load(args.data, "miar"))
    print(json.dumps(rounded(report), ensure_ascii=False, allow_nan=False, indent=2))
