"""Store pooled normal equations for a local half-hour refit, without records."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import challenge_study as s
else:
    import challenge_study as s

DEST = Path(__file__).with_name("challenge_moments.json")
ROWS = {
    "full": list(range(10)),
    "levels": list(range(8)),
    "glucose": [0, 1, 2, 3, 4, 6, 8],
}


def compute(panel):
    if panel.shape != (57, 5, 2):
        raise ValueError("Development study only")
    x, y = s.f.m.arrays(panel, "full")
    x = x.reshape(-1, 10)
    y = y.reshape(-1, 2)
    xx, xy = (x.T @ x).round(11), (x.T @ y).round(11)
    _, models = s.frozen()
    for key, rows in ROWS.items():
        w = models[key]
        ridge = np.diag([0] * 4 + [w.penalty] * (len(rows) - 4))
        estimate = np.linalg.solve(
            xx[np.ix_(rows, rows)] + ridge, xy[rows, : w.weights.shape[1]]
        )
        np.testing.assert_allclose(estimate, w.weights, rtol=0, atol=1e-9)
    return {
        "n": len(panel),
        "intervals": len(x),
        "source": s.f.d.TRAIN,
        "frozen": s.FREEZE,
        "rows": ROWS,
        "xx": xx.tolist(),
        "xy": xy.tolist(),
    }


def main():
    import json

    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    obj = compute(s.f.d.development(args.folder)[0])
    text = json.dumps(obj, indent=2, allow_nan=False) + "\n"
    if args.check:
        if text != DEST.read_text():
            raise SystemExit("Normal equations changed")
    else:
        DEST.write_text(text)


if __name__ == "__main__":
    main()
