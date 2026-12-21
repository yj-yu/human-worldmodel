"""Independent check of cross-fitted weights and record substitutions.

Read the workbook with the alternate integration code. Use unnormalized,
centered scatter and a brute-force absolute loss optimizer for all folds.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import prior_check
else:
    import prior_check


def optimum(actual, base, full):
    movement = (full - base).ravel()
    offset = (actual - base).ravel()
    keep = movement != 0
    candidates = np.r_[0.0, 1.0, (offset[keep] / movement[keep]).clip(0, 1)]
    loss = np.abs(movement[None, :] * candidates[:, None] - offset).sum(1)
    return candidates[loss == loss.min()].min()


def solve(x, y, omit):
    train = np.delete(np.arange(len(x)), omit)
    a = x[train].mean(0)
    b = y[train].mean(0)
    z = x[train] - a
    penalty = np.sqrt(0.2 * (z**2).sum(0))
    d = len(a)
    slopes = np.linalg.lstsq(
        np.vstack([z, np.diag(penalty)]),
        np.vstack([y[train] - b, np.zeros((d, 3))]),
        rcond=None,
    )[0]
    return a, b, slopes


def check(root):
    ref = json.loads(Path(__file__).with_name("prior_blend_results.json").read_bytes())
    z = prior_check.read(root)
    n = len(z)
    y = z[:, 10::2]
    rows = np.arange(n)
    base = np.full((n, n, 2, 3), np.nan)
    full = base.copy()
    donor = base.copy()
    gaps = np.full((n, n), np.inf)
    for u in rows:
        for v in range(u, n):
            omit = [u] if u == v else [u, v]
            if u != v:
                scale = np.delete(z[:, :4], omit, axis=0).std(0)
                gaps[u, v] = gaps[v, u] = np.linalg.norm((z[u, :4] - z[v, :4]) / scale)
            for width in (4, 8):
                for issue in (0, 1):
                    x = z[:, [*range(width), *range(8, 8 + 2 * issue)]]
                    a, b, slope = solve(x, y, omit)
                    for i, j in [(u, v), (v, u)]:
                        pred = b + (x[i] - a) @ slope
                        if width == 4:
                            base[i, j, issue] = pred
                        else:
                            full[i, j, issue] = pred
                            r = x[i].copy()
                            r[4:8] = z[j, 4:8]
                            donor[i, j, issue] = b + (r - a) @ slope
    truth = y[:, None, :]

    def verify(value, expected):
        if not np.allclose(value, expected, atol=1e-7, rtol=0):
            raise ValueError("Nested comparison differs")

    # Here axis zero denotes the recipient. Each inner forecast of j is
    # taken from row j, column i. No entry on the diagonal may be used.
    weights = []
    for i in rows:
        use = rows != i
        common = optimum(truth[use], base[use, i], full[use, i])
        each = [optimum(y[use], base[use, i, t], full[use, i, t]) for t in (0, 1)]
        weights.append([each, [common, common]])
    scores = []
    for k, key in enumerate(["separate", "common"]):
        w = np.asarray(weights)[:, k]
        f = base[rows, rows] * (1 - w[:, :, None]) + full[rows, rows] * w[:, :, None]
        e = np.abs(f - truth)
        target = ref["strategies"][key]
        verify(e.mean((0, 2)), target["per_origin"])
        verify(np.percentile(w, [0, 10, 50, 90, 100], axis=0), target["quantiles"])
        scores.append(e.mean((1, 2)))
    difference = scores[0] - scores[1]
    verify(difference.mean(), ref["comparison"]["change"])
    verify((difference < 0).sum(), ref["comparison"]["improved"])
    for tag, count in [("all", n - 1), ("nearest5", 5)]:
        report = ref["donor"][tag]
        selected = np.argsort(gaps, axis=1, kind="stable")[:, :count]

        def subset(v, selected=selected):
            return v[rows[:, None], selected]

        def absolute(v):
            return np.abs(subset(v) - truth[:, None]).mean((1, 3))

        for label, v in [("own", full), ("donor", donor), ("base", base)]:
            verify(absolute(v).mean(0), report[label + "_mae"])
        verify((absolute(full) < absolute(donor)).sum(0), report["better_own"])
        verify(np.abs(subset(full - donor)).mean((0, 1, 3)), report["displacement"])
    print(
        "Nested change", float(difference.mean()), "verified ordered pairs", n * (n - 1)
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    check(cli.parse_args().folder)
