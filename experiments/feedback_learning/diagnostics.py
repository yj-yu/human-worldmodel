# SPDX-License-Identifier: MIT
"""Recreate the aggregate diagnostics used in the edit sequence. A and feedback B only."""

from __future__ import annotations

import numpy as np

import aggregate
import development
import records
import rules
import training


def cells(err, code):
    out = []
    for c in np.unique(code[np.isfinite(code)]):
        v = err[(code == c) & np.isfinite(err)]
        if len(v) >= 50:
            out.append(
                {
                    "group": int(c),
                    "n": len(v),
                    "median": float(np.median(v)),
                    "mean": float(np.mean(v)),
                }
            )
    return out


def report(dev):
    (_, pred), _ = rules.chain(dev, expected=training.DECISIONS)
    h = dev.feedback
    y = dev.observed
    last = h.labs()
    trends = {}
    by_unit = {}
    by_lag = {}
    for j, name in enumerate(records.LABS):
        scale = dev.scales[j]
        trends[name] = cells(
            pred["ward"][:, j] - y[:, j], rules.movement(h, name, scale)
        )
        by_unit[name] = cells(pred["renal"][:, j] - y[:, j], h.get("ICUType"))
        by_lag[name] = cells(
            pred["previous_test"][:, j] - y[:, j], rules.timing(h, name)
        )
    growth = h.get("BUN", "change")
    category = np.where(growth < -2, 0, np.where(growth > 2, 2, 1))
    return {
        "last": development.grouped(dev, last, y, dev.scales),
        "after_levels_BUN_by_change": cells(pred["levels"][:, 1] - y[:, 1], category),
        "after_levels_creatinine_by_output": cells(
            pred["levels"][:, 0] - y[:, 0], rules.output(h)
        ),
        "after_renal_by_unit": by_unit,
        "after_ward_by_delta": trends,
        "after_previous_test_by_lag": by_lag,
    }


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", required=True)
    parser.add_argument("--write")
    args = parser.parse_args()
    aggregate.emit("diagnostics", report(development.read(args.data)), args.write)
