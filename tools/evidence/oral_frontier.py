"""Retrospective lower frontier for matching the first oral plasma group mean.

Uses only the three published mean curves, rounded to 9 decimals.
See ORAL_FRONTIER.md for the endpoint check that makes this construction
sharp on these particular curves. A generic data set need not pass it.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import oral_reach as r
    from . import oral_reach_lp as lp
else:
    import oral_reach as r
    import oral_reach_lp as lp

OUTPUT = Path(__file__).with_name("oral_frontier_summary.json")
SOURCE = "57d931e266bffab984426050dd40b53d4f0cc1c6"


def frontier(y, edges, times):
    """Find the part of the (first error, later max error) frontier up to equal errors.

    All later values must exceed or equal k * x_first. Equality for
    every sample is achieved by the same gain and one schedule.
    """
    y = np.asarray(y, dtype=float)
    if len(times) < 2 or y.shape != (len(times),) or not np.all(np.isfinite(y) & (y > 0)):
        raise ValueError("Positive observations required")
    pairs, table = r.blocks(edges, times)
    first = table[0, 1, 0]  # response to unit gain at zero replacement
    c, d = table[pairs[:, 0] == 1, :, 1].T  # maximum replacement after first observation
    k = c + d / first
    exact = k * y[0] - y[1:]
    shared = float(np.max(exact / (1 + k)))
    if shared <= 0 or np.min(exact - shared * k) < -shared - 1e-9:
        raise ValueError("Lower frontier not certified by this path")
    if abs(r.best(y, (pairs, table))["error"] - shared) > 1e-8:
        raise ValueError("Inconsistent minimax balance")
    return first, k, shared


def profile(y, certificate, tolerance, times):
    first, k, shared = certificate
    if not (0 <= tolerance <= shared):
        raise ValueError("Outside the certified segment")
    u = y[0] - tolerance
    gap = k * u - y[1:]
    if max(gap) + 1e-9 < -min(gap):
        raise ValueError("Lower path not optimal")
    return {
        "tolerance": float(tolerance),
        "gain": float(u / first),
        "fit": [float(u), *(k * u).tolist()],
        "max_later": float(max(gap)),
        "at_min": times[int(np.argmax(gap)) + 1],
    }


def analyze(means, edges, *, verify=False):
    checks = []
    result = {}
    for arm, maps in zip(r.m.ARMS, edges, strict=True):
        y = np.asarray(means[arm]["mean_curve"]["observed"])
        cert = frontier(y, maps, r.m.TIMES)
        first, k, shared = cert
        samples = [profile(y, cert, float(f * shared), r.m.TIMES) for f in np.linspace(0, 1, 21)]
        if verify:
            for case in samples:
                objective = lp.solve(maps, r.m.TIMES, y, first_tolerance=case["tolerance"])
                checks.append(abs(objective - case["max_later"]))
        result[arm] = {
            "first_fraction_max": float(first),
            "minimum_ratios": k.tolist(),
            "exact_first": samples[0],
            "halfway": samples[10],
            "balanced": samples[20],
        }
    if verify:
        if len(checks) != 63 or max(checks) > 1e-7:
            raise ValueError("Independent LP disagrees")
        print(f"{len(checks)} LPs, maximum discrepancy {max(checks):.3g}")
    return {
        "from": SOURCE,
        "post_hoc": True,
        "units": "plasma MPE percentage points",
        "minutes": r.m.TIMES,
        "means": result,
    }


def render(*, verify=False):
    data = json.loads(r.OUTPUT.read_text(encoding="utf-8"))
    analysis = analyze(data["histories"], r.endpoints(), verify=verify)
    s = json.dumps(analysis, allow_nan=False)
    return json.dumps(json.loads(s, parse_float=lambda v: round(float(v), 9)), indent=2) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lp", action="store_true", help="Verify with scipy.optimize.linprog")
    choice = parser.add_mutually_exclusive_group(required=True)
    choice.add_argument("--write", action="store_true")
    choice.add_argument("--check", action="store_true")
    args = parser.parse_args()
    raw = render(verify=args.lp)
    if args.write:
        OUTPUT.write_text(raw, encoding="utf-8")
    elif raw != OUTPUT.read_text(encoding="utf-8"):
        raise SystemExit("Review the oral enrichment frontier")
