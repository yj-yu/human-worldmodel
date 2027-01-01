"""Secondary diagnostics for the fifth administration. Keep the primary score unchanged."""

from __future__ import annotations

import argparse
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np

from . import exposure_carryover_score as s
from .exposure_carryover import (
    INDEX,
    MG,
    PARENT,
    Repeat,
    V,
    full,
    model,
    p,
    pinned,
    rates,
)
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
# Additional readings, not used in the locked forecasts. Linear and log
# panels duplicate study means. They are not independent experiments.
HOURS = np.array([0.0, 1.0, 2.0, 6.0, 12.0, 24.0])
AUXILIARY = {
    0: (1958.0, 613.0, [984, 349, 318, 486, 694, 939]),
    2: (389.19, 135.31, [192, 47, 43, 84, 130, 187]),
}
# Arithmetic summaries of subject-level endpoints, not means at a common
# time. Check the indicated Table 1, 3, and 2 against archived article XML.
TABLE = {
    0: {"peak": 609.40, "auc": 4097.87},
    2: {"peak": 455.17, "auc": 3025.86},
    3: {"peak": 473.45, "auc": 3036.54},
}


def area(archive, key, v):
    """For five equal doses spaced by 24 h, the final area equals one dose's 0-120 h area."""
    m = rates(archive, key, v)
    block = m[np.ix_(PARENT, PARENT)]
    start = np.eye(len(m))[INDEX["input"]]
    end = s.m.a.c.transition(m, 120)[0]
    y = np.linalg.solve(-block.T, (start - end)[PARENT])
    return y[V] * MG * 1000 / archive["systems"][key]["volumes"]["vein"]


def profile(archive, key, v):
    auc = area(archive, key, v)
    t = np.arange(0, 2401) / 100
    curve = model(archive, key, v, t)
    np.testing.assert_allclose(auc, np.trapezoid(curve, t), atol=0.001, rtol=1e-6)
    mass, _ = full(archive, key, v, t[[0, -1]])
    urine = mass[:, :, INDEX["urine"]].sum(axis=1)
    # Renal fraction between the preceding and following troughs, including
    # all oral events, equals cumulative parent urine through hour 120.
    du = urine[1] - urine[0]
    np.testing.assert_allclose(du, mass[1, -1, INDEX["urine"]], atol=1e-9)
    return {"auc": auc, "peak": curve.max(), "time": t[curve.argmax()], "urine": du}


def compare():
    archive = pinned()
    frozen = s.locked()
    reference = json.loads(s.OUT.with_name("exposure_forward.json").read_text())[
        "reported"
    ]
    results = {}
    for i, reported in TABLE.items():
        code = p.IDS[i]
        t, c = p.series(i)
        obs = s.measured(i)
        rec = reference[code]
        case = frozen["predictions"][code]
        comp = Repeat(archive, "fast", t)
        primary = comp.predict(c[np.searchsorted(t, HOURS[:3])])
        row = {
            "reported": reported,
            "reported_ratios": {k: rec[k + "_ratio"] for k in reported},
            "linear_area": np.trapezoid(obs, t),
            "linear_peak": obs.max(),
            "models": {},
        }
        for name, v in case["factors"].items():
            src = profile(archive, "rif0", v)
            base = profile(archive, "rif0", primary["factors"][name])
            row["models"][name] = {
                "reference": base,
                "combined": src,
                "ratio": {k: src[k] / base[k] for k in reported},
            }
        if i in AUXILIARY:
            zero, scale, u = AUXILIARY[i]
            y = 10 ** ((zero - np.array(u)) / scale)
            ix = np.searchsorted(t, HOURS)
            trial = comp.predict(y[:3])
            scores = {}
            for name in ("two", "trough"):
                pred = trial["plasma"][name][ix]
                scores[name] = {
                    "predicted": pred,
                    "mae": np.mean(abs(pred[3:] - y[3:])),
                    "factor": np.exp(np.mean(abs(np.log(pred[3:] / y[3:])))),
                }
            row["secondary"] = {
                "clock": HOURS,
                "log": y,
                "linear": obs[ix],
                "scores": scores,
            }
        results[code] = row
    return simplify(results, n=7)


def verify_tables(folder):
    for i, row in TABLE.items():
        name = "fgart" + p.IDS[i] + ".xml"
        r = ET.parse(p.checked(folder / name, p.SHA[name]))
        table = r.findall(".//table-wrap")[{0: 0, 2: 2, 3: 1}[i]]
        values = [
            ["".join("".join(v.itertext()).split()).replace(",", "") for v in e]
            for e in table.findall(".//tr")
        ]
        for key, j in zip(
            ("peak", "auc"), {0: (2, 3), 2: (7, 8), 3: (10, 11)}[i], strict=True
        ):
            if not any(
                ("cmax" if key == "peak" else "auc") in v.lower() for v in values[j][:2]
            ):
                raise ArithmeticError("Changed endpoint")
            if not re.match(
                f"{row[key]:.2f}".replace(".", "[.]"),
                values[j][{0: 2, 2: (8 if key == "peak" else 7), 3: 1}[i]],
            ):
                raise ValueError((i, j, values[j]))


def main():
    arg = argparse.ArgumentParser(description=__doc__)
    arg.add_argument("--write", action="store_true")
    arg.add_argument("--verify-tables", type=Path)
    opts = arg.parse_args()
    if opts.verify_tables:
        verify_tables(opts.verify_tables)
    report = compare()
    if opts.write:
        OUT.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    else:
        s.m.a.same(report, json.loads(OUT.read_text()))
    for code, v in report.items():
        print(code, v["reported_ratios"], v["models"]["trough"]["ratio"])
        if "secondary" in v:
            print(v["secondary"]["scores"])


if __name__ == "__main__":
    main()
