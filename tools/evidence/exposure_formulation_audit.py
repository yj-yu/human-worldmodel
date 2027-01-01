"""Post-result diagnostic of the new misses across formulation studies.

Conditional log error at 4 h plus error in change since 4 h is exactly the
late log error. Also evaluate the fitted weights without refitting at a finer
quadrature. These comparisons do not replace the first test.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import exposure_formulations as f
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")


def detail(history, mg, values, pred):
    y = np.array([values[t] for t in (4, 6, 24)])
    t = [v for v in sorted(values) if 4 < v <= 24]
    late = np.array([values[h] for h in t])
    out = {}
    for k, v in pred["cp"].items():
        p = v[np.searchsorted(f.TIMES, (4, 6, 24))]
        expected = v[np.searchsorted(f.TIMES, t)]
        baseline = float(np.log(p[0] / y[0]))
        trend = np.log((expected / p[0]) / (late / y[0]))
        error = np.log(expected / late)
        np.testing.assert_allclose(baseline + trend, error, atol=1e-12)
        out[k] = {
            "expected": p,
            "fall": 1 - p[1] / p[0],
            "rescale": abs((expected * y[0] / p[0]) - late).mean()
            / max(values.values()),
            "baseline": baseline,
            "trend": trend.mean(),
            "total": error.mean(),
            "early_log_error": float(np.log(p[1] / y[1])),
        }
    return {
        "early_per_mg": np.asarray(history) / mg,
        "observed": y,
        "fall": 1 - y[1] / y[0],
        "methods": out,
    }


def diagnose(trained, order):
    primary = {}
    rows = {}
    for k, arm in f.src.ARMS.items():
        if 4 not in arm.t:
            continue
        values = arm.read()
        h = f.a.d.inputs(values, 4)
        pred = f.predict(trained, arm.mg, h, order)
        rows[k] = detail(h, arm.mg, values, pred)
        if k in f.GROUPS["primary"]:
            primary[arm.trial] = f.compare(
                pred, np.array(list(values.values())), np.array(arm.t)
            )
    return {
        "summary": f.pool(list(primary.values())),
        "passed": f.decision(primary),
        "groups": rows,
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", required=True, type=Path)
    v = p.parse_args()
    trial = json.loads(f.train.OUT.read_text())
    result = {str(k): diagnose(trial, k) for k in (3, 5)}
    v.out.write_text(json.dumps(simplify(result), indent=2, allow_nan=False) + "\n")
