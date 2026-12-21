"""Continuous clock sensitivity of a shared, monotone, unit-gain rule."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import renal_clock_lp as model
    from . import renal_clock_search as search
    from . import renal_history_data as data
else:
    import renal_clock_lp as model
    import renal_clock_search as search
    import renal_history_data as data

HERE = Path(__file__).resolve().parent
REPORT = HERE / "renal_clock_results.json"
PROOF = HERE / "renal_clock_pairs.json"
# Simple *witnesses* found by exploring the optimization. These shifts
# are deliberately nonunique. They are neither estimates nor priors.
WITNESS = {
    0: (0, 0, 0, 0, 0),
    0.25: (0.25, 0, 0, 0, 0.25),
    0.5: (0.1337145744, 0, 0, 0.5, 0.3662854256),
    1: (0.25, 0, 0, 0.75, 0.75),
    2: (0.25, 0.625, 0, 0.75, 0.75),
    5: (1, 0, 3, 0, 1),
}


def digits(x):
    return round(float(x), 9)


def array(x):
    return [digits(v) for v in x]


def analysis():
    obs = data.collect()
    nominal = model.Solver(obs)
    wide = model.Solver(data.collect(2, 0.3))
    results = []
    proof = {}
    for h, offset in WITNESS.items():
        fit, _, q = nominal.at(offset)
        row = {"minutes": h, "witness": list(offset), "upper": digits(fit)}
        cert = {"q": np.round(q, 13).tolist()}
        if h:
            ranked, cert["ranked"] = search.ordering(nominal, h)
            stress, cert["stress"] = search.ordering(wide, h)
            row.update(rank_lower=digits(ranked), stress_lower=digits(stress))
            if h <= 1:
                lower, upper, _, count, steps = search.continuous(nominal, h)
                if count != 120 or steps > 30000 or upper - lower > 0.00500001:
                    raise ArithmeticError("Subdivision")
                row["simplex_lower"] = digits(lower)
                row["simplex_upper"] = digits(upper)
                ranked = max(ranked, lower)
            if h == 1:
                plain, cert["unordered"] = search.ordering(nominal, h, free=True)
                if abs(plain - fit) > 1e-7:
                    raise ArithmeticError("Primary independent-pair bound")
                row["unordered_lower"] = digits(plain)
            if abs(ranked - fit) > 1e-7 or stress > ranked + 1e-7:
                raise ArithmeticError("Bounds do not meet at the witness")
        else:
            ranked = fit
            row["stress_lower"] = digits(wide.solve([wide.system.b]).lower)
        row["lower"] = digits(ranked)
        yhat = obs.c_low * q
        errs = np.abs(obs.rate_high - yhat)
        row["mae_by_panel"] = array(
            [np.mean(errs[obs.panel == j]) for j in range(1, 6)]
        )
        row["predicted_mg_min"] = array(yhat)
        results.append(row)
        proof[str(h)] = cert
    if max(np.diff([r["upper"] for r in results])) > 1e-7:
        raise ArithmeticError("Nested offset domains")
    # No improvement is possible with one common shift and freely
    # chosen response. Verify explicitly as a numerical control.
    controls = [nominal.at([m] * 5)[0] for m in WITNESS]
    if min(controls) < results[0]["upper"] - 1e-7:
        raise ArithmeticError("A common delay only discards information")
    return {
        "pixels_sha256": sha256(data.src.PIXELS.read_bytes()).hexdigest(),
        "unit": "mg/min",
        "panel": obs.panel.tolist(),
        "minute": obs.minute.tolist(),
        "observed": array(obs.rate_low),
        "common_offset": array(controls),
        "separate_rules": digits(model.lp.solve(obs, 60, individual=True)[0]),
        "settings": results,
    }, proof


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    config = p.parse_args()
    report, proof = analysis()
    for r in report["settings"]:
        print(r["minutes"], r["lower"], r["upper"], r["stress_lower"])
    if config.check:
        if report != json.loads(REPORT.read_text()):
            raise SystemExit("Clock results differ")
    else:
        REPORT.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
        PROOF.write_text(
            json.dumps(proof, separators=(",", ":"), allow_nan=False) + "\n"
        )


if __name__ == "__main__":
    main()
