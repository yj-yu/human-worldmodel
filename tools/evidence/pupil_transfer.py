"""Post-hoc direction, support, participant split and sensor checks.

See PUPIL_TRANSFER.md. Keep only small sufficient statistics in the refits.
"""

from __future__ import annotations

import argparse
import hashlib
from pathlib import Path

import numpy as np

if __package__:
    from . import pupil as p
else:
    import pupil as p

REPORT = Path(__file__).with_name("pupil_transfer.json")
DIRECTIONS = ("darker", "brighter", "other")
PHASES = ("Field", "Lab")


def directions(b):
    down = b[:, 4] >= 2 * b[:, 2]
    up = b[:, 2] >= 2 * b[:, 4]
    return down, up, ~(down | up)


def blocks_by_person(rows, keys, phase):
    lookup = {k: [] for k in keys}
    for row in rows:
        lookup[row[0]].append(row)
    result = {}
    for k, r in lookup.items():
        blocks, _ = p.extract(r, [k], phase)
        if blocks:
            result[k] = blocks[0]
    return result


def require_previous(rows):
    ok = {
        (k, phase, int(i))
        for k, phase, i, *v in rows
        if 1 <= p.number(v[-2]) <= 9 and 0.6 <= p.number(v[-1]) < np.inf
    }
    # Mask only the target. A rejected image has a usable exposure.
    return [
        r if (r[0], r[1], int(r[2]) - 1) in ok else (*r[:-2], "NA", r[-1]) for r in rows
    ]


def contribution(blocks, coef):
    summary = {}
    delta = []
    absorb = []
    for b in blocks:
        base = p.predict("static", coef["static"], b) - b[:, 0]
        past = p.predict("history", coef["history"], b) - b[:, 0]
        delta.append(past**2 - base**2)
        absorb.append(np.abs(past) - np.abs(base))

    def describe(masks):
        mse, mae = (
            [np.mean(m * d) for d, m in zip(v, masks, strict=True)]
            for v in (delta, absorb)
        )
        return {
            "rows": sum(int(m.sum()) for m in masks),
            "people": sum(int(m.any()) for m in masks),
            "delta_mse_contribution": p.paired(np.array(mse)),
            "delta_mae_contribution": float(np.mean(mae)),
        }

    for j, d in enumerate(DIRECTIONS):
        summary[d] = describe([directions(b)[j] for b in blocks])
    for loss, column in (
        (delta, "delta_mse_contribution"),
        (absorb, "delta_mae_contribution"),
    ):
        parts = [
            s[column] if column.startswith("delta_mae") else s[column]["mean"]
            for s in summary.values()
        ]
        np.testing.assert_allclose(
            sum(parts), np.mean([np.mean(d) for d in loss]), atol=1e-10
        )
    return summary


def matrix(b, kind):
    if kind != "photopic_lag":
        return p.design(b, kind)
    delta = np.log10(b[:, 4]) - np.log10(b[:, 2])
    return np.column_stack(
        [p.design(b, "photopic"), np.maximum(delta, 0), np.maximum(-delta, 0)]
    )


def prepare(first, second, kind):
    def build(block):
        x = matrix(block, kind)
        return x, x.T @ x / len(x), x.T @ block[:, 0] / len(x)

    return tuple({k: build(b) for k, b in part.items()} for part in (first, second))


def coefficients(cache, keys):
    xx = sum(cache[k][1] for k in keys)
    xy = sum(cache[k][2] for k in keys)
    r = np.eye(len(xx)) * p.PENALTY
    r[0, 0] = 0
    return np.linalg.solve(xx + r, xy).round(10)


def delta_for(split, items, blocks, full):
    train, test = split
    baseline, history = ("static", "history") if full else ("photopic", "photopic_lag")
    a = coefficients(items[baseline][0], train)
    b = coefficients(items[history][0], train)
    for j, group in enumerate(blocks):
        for key in test:
            if key not in group:
                continue
            z = group[key]
            base = np.clip(items[baseline][j][key][0] @ a, 1.0, 9.0) - z[:, 0]
            past = np.clip(items[history][j][key][0] @ b, 1.0, 9.0) - z[:, 0]
            gated = np.where(directions(z)[0], past, base)
            yield j, np.array([np.mean(e**2) for e in (base, past, gated)])


def repeated(groups, models, keys):
    # Each split is a sensitivity analysis on the same 83 participants.
    result = {phase: [] for phase in PHASES}
    for seed in range(191614, 191714):
        ids = np.random.default_rng(seed).permutation(sorted(keys)).tolist()
        scores = [[], []]
        for j, v in delta_for((ids[28:], ids[:28]), models, groups, True):
            scores[j].append(v[1] - v[0])
        for key, s in zip(PHASES, scores, strict=True):
            result[key].append(np.mean(s))
    return {
        k: {
            "p05_median_p95": np.percentile(v, [5, 50, 95]).tolist(),
            "negative": int(np.sum(np.array(v) < 0)),
        }
        for k, v in result.items()
    }


def leave_one_out(groups, models, keys, full):
    scores = [[], []]
    for key in keys:
        split = [k for k in keys if k != key], [key]
        for j, v in delta_for(split, models, groups, full):
            scores[j].append(v)
    result = {}
    for phase, records in zip(PHASES, scores, strict=True):
        data = np.array(records)
        baseline = data[:, 0]
        result[phase] = {"people": len(baseline), "static_mse": float(baseline.mean())}
        for name, value in zip(("history", "darker_only"), data.T[1:], strict=True):
            change = value - baseline
            result[phase][name] = {
                "mse": float(value.mean()),
                "delta_mse": float(change.mean()),
                "improved": int((change < 0).sum()),
                "tied": int((change == 0).sum()),
            }
    return result


def run(path):
    rows, train, test = p.load(path)
    keys = sorted(train + test)
    fitted = p.train(rows, train)
    p.save(p.FIT, fitted, True)
    primary = p.tidy(p.evaluate(rows, test, fitted))
    p.save(p.REPORT, primary, True)
    groups = [blocks_by_person(rows, keys, phase) for phase in PHASES]
    if len(groups[0]) != 83:
        raise ValueError("Missing Field participant")
    models = {
        k: prepare(*groups, k)
        for k in ("static", "history", "photopic", "photopic_lag")
    }

    def ratio(b):
        return np.log10(b[:, 3] / b[:, 2])

    lo, hi = np.percentile(ratio(np.vstack([groups[0][k] for k in train])), [1, 99])
    report = {
        "primary_sha256": hashlib.sha256(p.REPORT.read_bytes()).hexdigest(),
        "development_log_ratio": [float(lo), float(hi)],
    }
    subset = require_previous(rows)
    for phase in PHASES:
        held, _ = p.extract(rows, test, phase)
        r = ratio(np.vstack(held))
        both, counts = p.extract(subset, test, phase)
        check = p.describe(both, fitted["coefficients"])
        grouped = contribution(held, fitted["coefficients"])
        expected = primary[phase]["all"]["delta_mse"]["history"]["mean"]
        np.testing.assert_allclose(
            sum(d["delta_mse_contribution"]["mean"] for d in grouped.values()),
            expected,
            atol=1e-8,
        )
        report[phase] = {
            "outside_log_ratio": float(np.mean((r < lo) | (r > hi))),
            "direction": grouped,
            "both_images": {
                "rows": counts["rows"],
                "delta_mse": check["delta_mse"]["history"],
            },
        }
    report["leave_one_out"] = {
        "with_medi": leave_one_out(groups, models, keys, True),
        "photopic_only": leave_one_out(groups, models, keys, False),
    }
    report["resplit"] = repeated(groups, models, keys)
    return p.tidy(report)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = run(args.csv)
    p.save(REPORT, result, args.check)
    for phase in PHASES:
        print(
            phase,
            "directions",
            [
                (k, d["rows"], d["delta_mse_contribution"]["mean"])
                for k, d in result[phase]["direction"].items()
            ],
        )
        print(
            phase,
            "outside",
            result[phase]["outside_log_ratio"],
            "repeated",
            result["resplit"][phase],
        )
