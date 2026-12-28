"""Fit count-dependent pressure transfer in Luxembourg, before reading slower WBDS targets.

Schreiber & Moissenet (2019), Figshare 7734767 v8, CC BY 4.0.
No participant-level records are exported. See SOLE_REPEAT_PROTOCOL.md.
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path

import numpy as np

if __package__:
    from . import sole_audit as audit, sole_path_data as source
else:
    import sole_audit as audit
    import sole_path_data as source


PLAN = "84fba33c9772faf2c6bb859220b53f7eef501968"
MODEL = Path(__file__).with_name("sole_repeat_model.json")
CONDITIONS = ("C4", "C3")
SCREENS = ("screened", "all")
BUDGETS = (1, 2, 3, 5, 8)


def inner(a, b):
    """Last two axes index stance and anatomical coordinates respectively."""
    return (a * b).sum(axis=-1).mean(axis=-1)


def coefficients(x, y):
    """Estimate between-person and pooled within-person terms using the source only."""
    if len(x) != len(y) or len(x) < 10:
        raise ValueError("Require at least 10 paired people")
    for row in x:
        if row.ndim != 3 or row.shape[1:] != (81, 2) or not len(row) or not np.isfinite(row).all():
            raise ValueError("Expected complete comfortable paths")
    if y.shape != (len(x), 81, 2) or not np.isfinite(y).all():
        raise ValueError("Expected complete slower paths")
    n = len(x)
    count = np.array([len(v) for v in x])
    degrees = int(count.sum() - n)
    if degrees <= 0:
        raise ValueError("No repeat observations")
    means = np.stack([row.mean(axis=0) for row in x])
    u, v = means.mean(axis=0), y.mean(axis=0)
    b = float(inner(means - u, means - u).sum() / (n - 1))
    if b <= 0 or not np.isfinite(b):
        raise ValueError("Zero or invalid comfortable variance")
    c = float(inner(means - u, y - v).sum() / (n - 1))
    w = float(sum(inner(row - mu, row - mu).sum() for row, mu in zip(x, means, strict=True)) / degrees)
    harmonic = float(np.mean(1 / count))
    latent = max(0.0, b - harmonic * w)

    def slope(denominator):
        return float(np.clip(c / denominator, 0, 1)) if denominator > 0 else 0.0

    return {
        "people": n,
        "degrees": degrees,
        "B": b,
        "W": w,
        "C": c,
        "V": latent,
        "meanInverse": harmonic,
        "comfortable": u.tolist(),
        "slower": v.tolist(),
        "fixed": slope(b),
        "adaptive": {str(k): slope(latent + w / k) for k in BUDGETS},
    }


def summarize(groups, keys):
    """First average the speeds inside each person, irrespective of pass counts."""
    return {
        "people": len(keys),
        "passes": [sum(len(table[key]) for key in keys) for table in groups],
        "speed": [
            float(np.mean([np.mean([speed for _, speed in table[key]]) for key in keys]))
            for table in groups
        ],
    }


def fit(groups, side, screen):
    chosen = []
    counts = []
    for kind in CONDITIONS:
        rows = defaultdict(list)
        excluded = 0
        for who, records in sorted(groups["main", side, kind].items()):
            for item in records:
                if screen == "screened" and audit.outside(item.path):
                    excluded += 1
                else:
                    rows[who].append((item.path, item.speed))
        chosen.append(rows)
        counts.append(excluded)
    a, b = chosen
    keys = sorted(a.keys() & b.keys())
    if len(keys) < 10:
        return {"people": len(keys)}
    x = [np.stack([path for path, _ in a[key]]) for key in keys]
    y = np.stack([np.mean([path for path, _ in b[key]], axis=0) for key in keys])
    return {**summarize(chosen, keys), "excluded": counts, **coefficients(x, y)}


def train(folder):
    groups, counts, checks = source.extract(folder, conditions=CONDITIONS)
    report = {
        "plan": PLAN,
        "plates": {s + "/" + k: dict(counts["main", s, k]) for s in source.SIDES for k in CONDITIONS},
        "reference": dict(checks),
        "parameters": {screen: {s: fit(groups, s, screen) for s in source.SIDES} for screen in SCREENS},
    }
    return report


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    output = train(args.folder)
    text = json.dumps(output, allow_nan=False, sort_keys=True, separators=(",", ":")) + "\n"
    if args.check:
        if MODEL.read_text(encoding="utf-8") != text:
            raise SystemExit("Source fit differs")
    else:
        MODEL.write_text(text, encoding="utf-8")
    for screen, models in output["parameters"].items():
        for side, model in models.items():
            print(
                screen,
                side,
                model["people"],
                model.get("passes"),
                model.get("fixed"),
                model.get("adaptive"),
            )


if __name__ == "__main__":
    main()
