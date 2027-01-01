"""Post hoc. How many displaced late pairs could change the ranking?

Use only the published glucose figures in cohort_paths. No linkage
between panels or case identifiers. The DP keeps objective values only.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from . import cohort_paths as score
from .exposure_train import simplify

PRIMARY = "f19b52f35daf89111b451f6adf5b82ce175a9def74a7fd942d15772b6dae53d5"
OUT = Path(__file__).with_suffix(".json")
NAMES = (score.update.KEY, *score.CONTROLS)


def best_by_changes(cost):
    """Maximize sum of assignment costs for each exact displacement count.

    Each of several columns gets its own optimal ordering. No backpointers
    or output assignments. An exact budget of one is always impossible.
    """
    a = np.asarray(cost, dtype=float)
    if (
        a.ndim != 3
        or a.shape[0] != a.shape[1]
        or not 1 <= len(a) <= 15
        or not a.shape[2]
        or not np.all(np.isfinite(a))
    ):
        raise ValueError("Expected costs on a square panel with at most 15 blocks")
    n, _, m = a.shape
    dp = np.full((1 << n, n + 1, m), -np.inf)
    dp[0, 0] = 0
    sizes = np.fromiter((i.bit_count() for i in range(1 << n)), int)
    for i in range(n):
        parents = np.flatnonzero(sizes == i)
        for j in range(n):
            col = 1 << j
            idx = parents[(parents & col) == 0]
            step = int(i != j)
            dest = (idx | col, slice(step, step + i + 1))
            dp[dest] = np.maximum(dp[dest], dp[idx, : i + 1] + a[i, j])
    return dp[-1].copy()


def combine(panels):
    """Max-plus convolution. Only pool scores, never assignments, across periods."""
    out = np.zeros((1, panels[0].shape[1]))
    for p in panels:
        new = np.full((len(out) + len(p) - 1, out.shape[1]), -np.inf)
        for i, v in enumerate(p):
            new[i : i + len(out)] = np.maximum(new[i : i + len(out)], out + v)
        out = new
    return np.maximum.accumulate(out, axis=0)


def cost_for(grid, gain):
    """Move 180/240 as one pair. Give both methods exactly the same observations."""
    pred = score.predict(grid[:, [0, 4, 5]], gain)
    y = grid[:, 6:][None, :, :]
    loss = {k: np.mean(abs(pred[k][:, None, :] - y), axis=2) for k in NAMES}
    main = loss[NAMES[0]]
    contrast = np.stack([main, *(main - loss[k] for k in score.CONTROLS)], axis=-1)
    return np.concatenate((contrast, -contrast), axis=-1)


def envelope(panels):
    bounds = combine(panels) / sum(len(p) - 1 for p in panels)
    hi, negative = np.split(bounds, 2, axis=-1)
    lo = -negative
    if not np.isfinite(bounds).all() or np.any(lo - hi > 1e-9):
        raise ValueError("Inconsistent assignment bounds")
    return {
        name: {
            "min": lo[:, i],
            "max": hi[:, i],
            "first_nonnegative": int(x[0])
            if (x := np.flatnonzero(hi[:, i] >= -1e-9)).size
            else None,
        }
        for i, name in enumerate(NAMES)
    }


def evaluate(book):
    gains = score.frozen()
    panels = score.data(book)
    primary = score.read()
    if (
        sha256(score.OUT.read_bytes()).hexdigest() != PRIMARY
        or score.evaluate(panels, gains) != primary
    ):
        raise ValueError("Reproduce the primary analysis before this sensitivity")
    scores = {
        k: best_by_changes(cost_for(grid, gains)) for k, (grid, _) in panels.items()
    }
    return simplify(
        {
            "primary": PRIMARY,
            "pooled": envelope(list(scores.values())),
            "periods": {k: envelope([p]) for k, p in scores.items()},
        },
        7,
    )


def read():
    r = json.loads(OUT.read_bytes())
    if r["primary"] != PRIMARY or sha256(score.OUT.read_bytes()).hexdigest() != PRIMARY:
        raise ValueError("Outdated ordering analysis")
    return r


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("book", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    d = evaluate(args.book)
    if args.write:
        OUT.write_text(json.dumps(d, indent=2, allow_nan=False) + "\n")
    if d != read():
        raise ValueError("Ordering analysis changed")
    for k, v in d["pooled"].items():
        print(k, v["min"][0], v["min"][-1], v["max"][-1], v["first_nonnegative"])
