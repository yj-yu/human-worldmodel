"""Conditional transfer between periods of the same historical crossover.

Every curve has been seen. This is a post hoc failure analysis. It never
changes a person's dosing schedule. Plasma is ng/mL, amounts are mg of
parent equivalents, velocities per hour and area ng h/mL.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np

from . import exposure_carryover as d
from . import exposure_carryover_crosscheck as x
from . import exposure_carryover_score as s
from .exposure_train import simplify

PLAN = "679b71afe547fb250b56bc44556a88c86ef25216"
OUT = Path(__file__).with_suffix(".json")
P = d.PARENT
I = d.INDEX
STEP = d.a.c.transition
LOSS = (("liver", "liverEG"), ("kidney", "kidneyEG"), ("kidney", "urine"))
HOUR = 24.0
LIMIT = 0.043
FORMULATION = "d9d193867780c788c71daa322ec7a716f0cceb6edc84e22c7820f8292e43a4d8"
# Reproduce using refit_controls(). The observation windows are those
# already used for the control-arm areas in exposure_carryover_crosscheck.
CONTROLS = {
    0: [0.9220989744105932, 1.488315760788665, 0.8057101536514722, 0.5546881979754937],
    2: [1.0978945230747013, 1.244580059128984, 0.8458218012571227, 0.5425894655460922],
    3: [1.0692329101973106, 1.1516676374459054, 0.8587149863428117, 0.5404421820052134],
}
# Control first, then combination in both papers. The order in Table 2
# of the evogliptin paper is reversed and its first block is another drug.
HALF = {
    0: {"control": (25, 8.44, 1.17), "combined": (25, 8.03, 0.94)},
    3: {"control": (18, 7.12, 0.69), "combined": (18, 6.68, 0.81)},
}
METHODS = ("fixed", "shift", "limited", "tilt", "control")


def refit_controls():
    archive = d.pinned()
    for i, coefficients in CONTROLS.items():
        clock, observed = d.p.series(i)
        fit = d.Repeat(archive, "fast", clock)
        control = fit.predict(observed[np.searchsorted(clock, d.REVEAL)])
        np.testing.assert_allclose(
            control["factors"]["trough"], coefficients, atol=2e-5, rtol=0
        )


def contribution(q):
    if not 0 <= q <= 1:
        raise ValueError("Retention must be a fraction")
    return q**4 / (1 + q + q * q + q**3)


def retention(b, gap):
    """Lower bound for at least one daily retention. Handle the closed ends."""
    if not np.isfinite([b, gap]).all() or b <= 0:
        raise ValueError("Unknown trough")
    if gap <= 0:
        return {
            "q": 0.0,
            "hours": 0.0,
            "status": "unconstrained" if gap == 0 else "negative",
        }
    if gap > b / 4:
        return {"q": None, "hours": None, "status": "impossible"}
    if gap == b / 4:
        return {"q": 1.0, "hours": None, "status": "no_decay"}
    lo, hi = 0.0, 1.0
    for _ in range(60):
        q = (lo + hi) / 2
        if contribution(q) * b < gap:
            lo = q
        else:
            hi = q
    if hi >= 1:
        return {"q": 1.0, "hours": None, "status": "no_decay"}
    return {"q": hi, "hours": -HOUR * math.log(2) / math.log(hi), "status": "bounded"}


def half_cap(n, mean, sd):
    """Hypothetical extension of terminal fits, with rounding to two decimals."""
    if (
        not isinstance(n, int)
        or n < 2
        or sd < 0
        or mean <= 0
        or not np.isfinite([mean, sd]).all()
    ):
        raise ValueError("Invalid sample moment")
    return mean + 0.005 + (sd + 0.005) * (n - 1) / math.sqrt(n)


def diagnostic(y, margin, forecast, slopes=None):
    pre, last = map(float, (y[0], y[-1]))
    if (
        not np.isfinite([pre, last, margin, *forecast]).all()
        or margin < 0
        or min(pre, last) <= margin
    ):
        raise ValueError("Invalid reading interval")
    gap = last - pre
    low, high = gap - 2 * margin, gap + 2 * margin
    expected = forecast[-1] - forecast[0]
    row = {
        "pre": pre,
        "last": last,
        "gap": gap,
        "gap_range": [low, high],
        "fixed_change": expected,
        "gap_unexplained": max(0, low - expected, expected - high),
        "nominal": retention(pre, gap),
        "favorable": retention(pre + margin, max(0, low))
        if high >= 0
        else retention(pre + margin, high),
    }
    if slopes:
        upper = half_cap(*slopes)
        possible = (pre + margin) * contribution(2.0 ** (-HOUR / upper))
        row["extension"] = {
            "n_mean_sd": slopes,
            "max_half": upper,
            "max_gap": possible,
            "shortfall": max(0, low - possible, -high),
        }
    return row


def removal(m, factor):
    if not np.isfinite(factor) or not 0.5 <= factor <= 2:
        raise ValueError("Removal multiplier")
    r = m.copy()
    np.fill_diagonal(r, 0.0)
    for a, b in LOSS:
        r[I[a], I[b]] *= factor
    if np.min(r) < 0:
        raise ValueError("Negative flow")
    np.fill_diagonal(r, -r.sum(axis=1))
    return r


class Interval:
    def __init__(self, archive, coeff):
        self.m = d.rates(archive, "rif0", coeff)
        self.unit = 1000 / archive["systems"]["rif0"]["volumes"]["vein"]
        day = STEP(self.m, HOUR)
        row = np.eye(len(I))[I["input"]] * d.MG
        rows = [row]
        for _ in range(1, d.EVENTS):
            rows.append(rows[-1] @ day)
        self.rows = np.stack(rows)
        self.start = self.rows.sum(axis=0)

    def last(self, factor):
        return (
            self.start @ STEP(removal(self.m, factor), HOUR)[:, I["vein"]] * self.unit
        )

    def calibrate(self, target):
        if not math.isfinite(target) or target <= 0:
            raise ValueError("Positive control concentration")
        lo, hi = 0.5, 2.0
        if self.last(lo) <= target:
            return lo, True
        if self.last(hi) >= target:
            return hi, True
        for _ in range(42):
            mid = (lo + hi) / 2
            if self.last(mid) > target:
                lo = mid
            else:
                hi = mid
        return (lo + hi) / 2, False

    def run(self, hour, factor, verify=False):
        t = np.asarray(hour)
        if (
            t.ndim != 1
            or t.size < 2
            or not np.isfinite(t).all()
            or t[0] != 0
            or t[-1] != HOUR
            or (np.diff(t) <= 0).any()
        ):
            raise ValueError("Final interval clock")
        m = removal(self.m, factor)
        # Run all five events on the same new clock. Include the original
        # irreversible exits in the initial state, never as a fresh input.
        states = np.stack([self.rows @ STEP(m, h) for h in t])
        np.testing.assert_allclose(states.sum(axis=2), d.MG, atol=2e-8, rtol=0)
        if np.min(states) < 0:
            raise ArithmeticError("Negative mass")
        total = states.sum(axis=1)
        block = m[np.ix_(P, P)]
        y = np.linalg.solve(-block.T, (self.start - total[-1])[P])
        area = y[d.V] * self.unit
        plasma = total[:, I["vein"]] * self.unit
        urine = total[:, I["urine"]]
        if verify:
            self.check(m, t, states, area)
        return {
            "plasma": plasma,
            "factor": factor,
            "auc": area,
            "urine_mg": urine[-1] - urine[0],
            "cumulative_mg": urine[-1],
            "earlier_last": states[-1, 1:, I["vein"]].sum() * self.unit,
            "balance": np.max(np.abs(total.sum(axis=1) - d.MG * d.EVENTS)),
        }

    def check(self, m, t, states, area):
        from scipy.linalg import expm

        # Check prior days separately so errors in the initial states do
        # not disappear in a comparison of two subsequent evolutions.
        prior = np.stack([expm(self.m * h)[I["input"]] * d.MG for h in d.AGE])
        exact = np.stack([prior @ expm(m * h) for h in t])
        np.testing.assert_allclose(exact, states, atol=5e-8, rtol=3e-8)
        block = m[np.ix_(P, P)]
        jump = expm(block * 0.005)
        row = prior.sum(axis=0)[P]
        curve = [row[d.V]]
        for _ in range(4800):
            row = row @ jump
            curve.append(row[d.V])
        area2 = np.trapezoid(curve, dx=0.005) * self.unit
        np.testing.assert_allclose(area2, area, rtol=1e-6, atol=0.0002)


def predict(
    archive, coefficients, control_coefficients, clock, end_control, verify=False
):
    """No combination outcome argument. end_control is additional information."""
    ctrl = Interval(archive, control_coefficients)
    main = Interval(archive, coefficients)
    factor, bound = ctrl.calibrate(end_control)
    limited = math.exp(np.clip(math.log(factor), -LIMIT, LIMIT))
    r = math.log(end_control / ctrl.last(1))
    fits = {
        k: main.run(clock, z, verify)
        for k, z in (("fixed", 1.0), ("shift", factor), ("limited", limited))
    }
    expected = d.model(archive, "rif0", coefficients, clock)
    np.testing.assert_allclose(
        fits["fixed"]["plasma"], expected, rtol=3.0e-8, atol=1.0e-7
    )
    base = ctrl.run(clock, 1.0, verify)
    adjusted = ctrl.last(factor)
    if not bound:
        np.testing.assert_allclose(adjusted, end_control, atol=1.0e-7, rtol=0)
    return {
        "control": base["plasma"],
        "control_input": end_control,
        "calibrated": adjusted,
        "at_limit": bound,
        "r": r,
        "models": fits,
        "tilt": expected * np.exp(r * clock / HOUR),
    }


def grade(t, combo, control, trial):
    curves = {k: trial["models"][k]["plasma"] for k in ("fixed", "shift", "limited")}
    curves.update({"tilt": trial["tilt"], "control": control})
    return {k: s.metrics(t, combo, curve) for k, curve in curves.items()}


def pool(scores):
    if not scores:
        raise ValueError("Empty score")
    out = {}
    for k in METHODS:
        group = [r[k] for r in scores]
        z = {f: np.mean([r[f] for r in group]) for f in group[0]}
        z["factor"] = np.exp(np.mean(np.log([r["factor"] for r in group])))
        z["mae24"] = np.mean([abs(r["last"]) for r in group])
        out[k] = z
    return out


def compare(series):
    scores = {"all": pool(list(series.values()))}
    for skip in series:
        scores["omit_" + skip] = pool([r for k, r in series.items() if k != skip])
    return {
        "scores": scores,
        "passed": {
            name: all(
                row[name][k] < row[base][k]
                for row in scores.values()
                for k in ("factor", "normalized")
                for base in ("fixed", "tilt")
            )
            for name in ("shift", "limited")
        },
    }


def analyze(verify=False):
    a = d.pinned()
    cases = {}
    readings = {i: {} for i in [-1, 0, 1]}
    lock = s.locked()["predictions"]
    for i, base in CONTROLS.items():
        name = d.p.IDS[i]
        record = lock[name]
        coeff = record["factors"]["trough"]
        clock, control = d.p.series(i)
        margin = d.p.CAL[i][-1] / d.p.CAL[i][-2]
        runs = {
            delta: predict(a, coeff, base, clock, control[-1] + delta * margin, verify)
            for delta in readings
        }
        main = runs[0]
        np.testing.assert_allclose(
            main["models"]["fixed"]["plasma"], record["plasma"]["trough"], rtol=6e-7
        )
        # Read the known target only after the transfer calculation.
        combo = s.measured(i)
        row = {
            "margin": margin,
            "hours": clock,
            "endpoints": {},
            "control_coefficients": base,
            "observed": {"control": control, "combined": combo},
            "reported_area": x.TABLE[i]["auc"],
            "central": main,
            "sensitivity": {},
        }
        for key, y, z in [
            ("control", control, main["control"]),
            ("combined", combo, main["models"]["fixed"]["plasma"]),
        ]:
            row["endpoints"][key] = diagnostic(y, margin, z, HALF.get(i, {}).get(key))
        if i in x.AUXILIARY:
            zero, scale, marks = x.AUXILIARY[i]
            pre, last = 10.0 ** ((zero - np.array(marks)[[0, -1]]) / scale)
            row["duplicate"] = {
                "pre": pre,
                "last": last,
                "gap": last - pre,
                "nominal": retention(pre, last - pre),
            }
        for delta, trial in runs.items():
            current = control.copy()
            current[-1] = trial["control_input"]
            results = grade(clock, combo, current, trial)
            readings[delta][name] = results
            if delta:
                row["sensitivity"][str(delta)] = {
                    "control_input": current[-1],
                    "factor": trial["models"]["shift"]["factor"],
                    "at_limit": trial["at_limit"],
                    "scores": results,
                }
            else:
                row["scores"] = results
        cases[name] = row
    return simplify(
        {
            "plan": PLAN,
            "network": d.NETWORK,
            "combination_lock": s.DIGEST,
            "source": a["source"],
            "cases": cases,
            "analysis": {str(k): compare(r) for k, r in readings.items()},
        },
        8,
    )


def verify_sources(folder):
    def xml(k):
        name = "fgart" + k + ".xml"
        data = (folder / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != (
            FORMULATION if k == "11054906" else d.p.SHA[name]
        ):
            raise ValueError("Changed XML " + k)
        return ET.fromstring(data)

    def rows(t):
        for tr in t.findall(".//tr"):
            yield ["".join("".join(cell.itertext()).split()) for cell in tr]

    for i, report in HALF.items():
        table = xml(d.p.IDS[i]).findall(".//table-wrap")[0 if i == 0 else 1]
        block = list(rows(table))
        start = next(j for j, row in enumerate(block) if row[0] == "Empagliflozin")
        entry = next(r for r in block[start:] if r[0].startswith("t1/2"))
        for name, k in zip(
            ["control", "combined"], [1, 2] if i == 0 else [2, 1], strict=True
        ):
            n, mu, st = report[name]
            assert f"N={n}" in "".join(block[0])
            if i == 3:
                assert f"N={n}" in "".join(block[start + 1])
            if tuple(map(float, re.findall(r"\d+\.\d+", entry[k]))) != (mu, st):
                raise ValueError("Changed half-life summary")
    last = list(rows(xml("11054906").findall(".//table-wrap")[1]))
    rec = next(r for r in last if r[0] == "γCL(%)")
    if rec[1] != f"{LIMIT}(4.30)":
        raise ValueError("Occasion scale")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    cli.add_argument(
        "--verify",
        action="store_true",
        help="Check refits, full matrices and quadrature with SciPy",
    )
    cli.add_argument("--verify-sources", type=Path)
    args = cli.parse_args()
    if args.verify_sources:
        verify_sources(args.verify_sources)
    if args.verify:
        refit_controls()
    result = analyze(args.verify)
    if args.write:
        OUT.write_text(
            json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
        )
    for key, row in result["cases"].items():
        print(key, "control shift", row["central"]["models"]["shift"]["factor"])
    for k, v in result["analysis"]["0"]["scores"]["all"].items():
        print(k, v["mae"], v["factor"], v["mae24"])
    print(result["analysis"]["0"]["passed"])


if __name__ == "__main__":
    main()
