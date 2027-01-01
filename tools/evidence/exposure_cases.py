"""Regenerate the compact time-resolved error explorer from public study means.

Prediction uses design coordinates and already revealed means only. Inputs,
handling of nominal times and licenses are in EXPOSURE_CURATED.md. Each
prediction is checked against the archived experiment before export.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import exposure_browser as web
from . import exposure_curated as data
from . import exposure_replication as replication
from . import exposure_revision as rev
from . import exposure_reweight as w
from . import exposure_strata as external
from .exposure_train import simplify

ASSET = web.TARGET.with_name("hwm_exposure_cases.js")
PAPERS = {
    "Chen2020": 32498113,
    "Li2020": 32799565,
    "Macha2013d": 23497760,
    "Macha2014": 24491572,
    "Zhao2015": 26101175,
    "Sarashina2014": 25199997,
    "Macha2014f": 23859488,
}
MODES = ("unchanged", "renal", "power")


def predict(meal, mg, clock, history, mode, egfr):
    if egfr is not None:
        return rev.forecast(egfr, mode, mg, clock, history)
    if mode != "unchanged":
        raise ValueError("No kidney study")
    net = w.design(meal, mg, 1, tuple(clock))
    y = net.condition(history)
    return {
        "conditional": y["plasma"],
        "prior": net.weights @ net.design,
        "low": y["low"],
        "high": y["high"],
    }


def record(values, paper, meal, mg, base=None, kidney=None):
    ts = np.array(list(values))
    actual = np.array(list(values.values()))
    egfr = None if kidney is None else kidney["egfr"]
    output = {
        "paper": paper,
        "pmid": PAPERS[paper],
        "meal": meal,
        "mg": mg,
        "egfr": egfr,
        "peak": max(actual),
        "time": ts[ts >= 1],
        "observed": actual[ts >= 1],
        "models": {},
    }
    if egfr is not None:
        output["typical"] = rev.typical(egfr, mg, ts[ts >= 1])
    for mode in MODES if kidney is not None else MODES[:1]:
        predictions = {}
        history = []
        for h in w.CLOCK:
            history.append(values[h])
            mask = ts > h
            # The solver sees the sampling clock and supplied observations, never the future curve.
            s = predict(meal, mg, ts, history, mode, egfr)
            rows = {k: s[k][mask] for k in ("prior", "conditional", "low", "high")}
            metrics = w.score(s["conditional"], actual, ts, h)
            key = str(int(h))
            if base and mode == "unchanged":
                original = base["rows"][key]
                np.testing.assert_allclose(original["time"], ts[mask])
                np.testing.assert_allclose(
                    original["prediction"], rows["conditional"], rtol=1e-9
                )
            if kidney:
                prior = kidney["models"][mode][key]
                np.testing.assert_allclose(
                    prior["metrics"]["regional"]["normalized"],
                    metrics["normalized"],
                    rtol=1e-7,
                )
                np.testing.assert_allclose(
                    prior["last"]["estimate"], rows["conditional"][-1], rtol=1e-9
                )
                if prior["inside"] != int(
                    np.sum(
                        (rows["low"] <= actual[mask]) & (actual[mask] <= rows["high"])
                    )
                ):
                    raise ValueError("Range coverage changed")
            predictions[key] = rows
        output["models"][mode] = predictions
    return output


def build(folder):
    profiles = data.study(folder)
    test = web.load("strata")
    arm = web.load("replication")
    if (
        test["source"] != data.COMMIT
        or arm["source"] != data.COMMIT
        or test["lock"] != external.LOCK
        or arm["plan"] != data.PLAN
    ):
        raise ValueError("Source or experiment mismatch")
    all_cases = {}
    for paper, names in (replication.PRIMARY | replication.CLINICAL).items():
        for code in names:
            base = arm["arms"][code]
            if "4" not in base["rows"]:
                continue
            kidney = (
                test["development"][paper]["groups"][code]
                if paper == "Sarashina2014"
                else None
            )
            all_cases[code] = record(
                profiles[code], paper, base["meal"], base["mg"], base, kidney
            )
    for code, sha in external.HASH.items():
        lab = "Macha2014f"
        v = data.read_profile(folder, external.name(code), sha)
        all_cases["test_" + code] = record(
            v, lab, "fast", 50, kidney=test["test"][lab]["groups"][code]
        )
    if len(all_cases) != 17:
        raise ValueError("Review eligible studies")
    return all_cases


def render(result):
    return (
        "// Derived aggregate comparisons · Alejandro et al. 2026 · 10.5281/zenodo.18480677 · tools/evidence/exposure_cases.py\n"
        "(globalThis.HWMStudio ||= {}).ExposureCases = "
        + json.dumps(simplify(result, 6), separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    opts = parser.parse_args()
    output = build(opts.folder)
    text = render(output)
    if opts.check:
        if ASSET.read_text() != text:
            raise SystemExit("Stale browser error explorer")
    else:
        ASSET.write_text(text)
    print(len(output), len(text))
