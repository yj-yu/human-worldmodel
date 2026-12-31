"""Independent node-based inversion of the postprandial boundary problem."""

from __future__ import annotations

import argparse
import json
import subprocess
from functools import cache
from pathlib import Path

import numpy as np

from . import meal_flow_model as fit


def replay(quick=False):
    args = ["node", str(Path(__file__).with_suffix(".cjs"))]
    if quick:
        args.append("--quick")
    return json.loads(subprocess.check_output(args, timeout=240))


def incidence(circuit):
    rows = circuit["branches"]
    n = len(rows) + 1
    b = np.zeros((n - 1, n))
    g = np.zeros(n - 1)
    loads = np.zeros(n)
    for i, row in enumerate(rows):
        if not (0 <= row["parent"] <= i and row["id"] == i + 1):
            raise ValueError("Tree order")
        b[i, row["parent"]] = 1
        b[i, i + 1] = -1
        g[i] = 1 / row["R"]
        if row["load"]:
            loads[i + 1] = 1 / row["load"]
    loads[[44, 50]] += circuit["legG"]
    edges = g[:, None] * b
    return edges, b.T @ edges, loads


def forced(circuit, volume, delta, change, fixed):
    """Cut the selected outlets and prescribe their currents as sinks.

    All other outlets and the two exercise shunts remain grounded. Solve
    for node pressures with unit-free incidence, then recover the removed
    resistances by Ohm's law. Inputs and targets here use mL/min.
    """
    edges, matrix, loads = incidence(circuit)
    cuts = np.array([34, 36, 38] if fixed else [34])
    # Transposed columns for a batch of inlet conditions.
    base = np.zeros((len(loads), len(volume)))
    base[0] = volume / 60
    initial = edges @ np.linalg.solve(matrix + np.diag(loads), base)
    targets = initial[cuts - 1].copy()
    targets[0] += change / 60
    base[0] += delta / 60
    base[cuts] = -targets
    free = loads.copy()
    free[cuts] = 0
    pressures = np.linalg.solve(matrix + np.diag(free), base)
    flows = edges @ pressures
    ratios = loads[cuts, None] * pressures[cuts] / targets
    if min(pressures.min(), ratios.min(), flows.min()) <= 0:
        raise ArithmeticError("Negative pressure, load or arterial mean")
    np.testing.assert_allclose(flows[cuts - 1], targets, rtol=0, atol=2e-8)
    return 60 * flows.T, ratios.T


def check(circuits):
    @cache
    def expected(mode, kcal, time, duration):
        return fit.predict(models[mode], kcal, time + duration, duration)

    models = {"clock": fit.fit(blind=True), "dose": fit.fit()}
    n = 0
    errors = {"kinetics": 0.0, "flow": 0.0, "ratio": 0.0, "balance": 0.0, "target": 0.0}

    def update(key, residual):
        if not np.isfinite(residual).all():
            raise ArithmeticError(key)
        errors[key] = max(errors[key], float(np.abs(residual).max()))

    for circuit in circuits:
        rows = circuit["rows"]
        n += 2 * len(rows)
        pred = np.stack(
            [expected(r["mode"], r["kcal"], r["time"], r["duration"]) for r in rows]
        )
        volume = np.array([r["volume"] for r in rows])
        update("kinetics", np.array([r["changes"] for r in rows]) - pred)
        for mode in ("fixed", "free"):
            flows, ratios = forced(
                circuit, volume, 1000 * pred[:, 1], pred[:, 2], mode == "fixed"
            )
            data = [r[mode] for r in rows]
            update("flow", flows - np.array([r["flows"] for r in data]))
            update("ratio", ratios - np.array([r["ratios"] for r in data]))
            update("balance", [r["error"] for r in data])
            update("target", [r["miss"] for r in data])
    if not n or not all(np.isfinite(v) and v < 1e-5 for v in errors.values()):
        raise ArithmeticError(errors)
    return {"cases": n, "maxAbsoluteError": errors}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--quick", action="store_true", help="64 conditions for a short check"
    )
    args = parser.parse_args()
    print(json.dumps(check(replay(args.quick)), indent=2))
