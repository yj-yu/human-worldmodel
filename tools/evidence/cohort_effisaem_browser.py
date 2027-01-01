"""Compile the EFFISAEM sensitivity experiment for local, deterministic replay.

Publish univariate histograms and log-weight coefficients. The browser
regenerates the synthetic adults and their response from the survey model.
Neither survey respondent records nor synthetic profile rows are shipped.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import cohort_effisaem as e
from . import cohort_effisaem_bounds as bounds
from . import cohort_effisaem_cases as cases
from . import cohort_effisaem_outcomes as obs
from . import cohort_effisaem_score as score
from . import cohort_effisaem_source as src
from .exposure_train import simplify

ASSET = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_trial_joint_data.js"
)
FIELDS = ("age", "bmi", "height", "weight", "egfr", "fpg")
CATS = (
    "young",
    "female",
    "low_bmi",
    "mid_bmi",
    "low_a1c",
    "mid_a1c",
    "high_egfr",
    "mid_egfr",
)
EXTRA = {"free": (), "fpg": ("fpg",), "egfr": ("egfr",), "both": ("fpg", "egfr")}


def rules(b):
    stats = b["baseline"]
    return [[stats[k][x] for x in ("mean", "sd")] for k in (*FIELDS[:-1], "fpg_mmol")]


def grids(q, b):
    law = e.transport.fit(
        np.arange(20, 71),
        **b["baseline"]["age"],
        n=b["n"],
        below=[(51, b["partitions"]["age"]["young"]["n"] / b["n"])],
    )
    result = {}
    for k, lo, hi, units in (
        ("bmi", 18, 48, 20),
        ("height", 130, 208, 10),
        ("egfr", 30, 135, 10),
        ("fpg", 75, 260, 10),
    ):
        index = np.rint((q[k] - lo) * units).astype(int)
        if not np.allclose(q[k], lo + index / units, atol=1e-10, rtol=0):
            raise ValueError("Changed support")
        counts = np.bincount(index, minlength=(hi - lo) * units + 1)
        result[k] = [lo, units, counts.tolist()]
    return {
        "grids": result,
        "ages": law.cdf,
        "bands": [int((q["a1c"] < cut).sum()) for cut in e.CUTS["a1c"]],
    }


def design(q, b):
    indicators = e.strata(q)
    anchors = sum(
        indicators[k] * (v["baseline"]["mean"] - 10)
        for k, v in b["partitions"]["a1c"].items()
    )
    fields = [np.ones(len(q["age"]))]
    for k, (mu, sd) in zip(FIELDS, rules(b), strict=True):
        x = q[k] / e.r.MM if k == "fpg" else q[k]
        z = (x - mu) / sd
        fields.extend([z, z * z])
    fields.extend(indicators[k] for k in CATS)
    fields.extend(anchors * indicators[k] for k in CATS if not k.endswith("_a1c"))
    return np.column_stack(fields)


def weights(q, b, y, cols, bal, ref, diag):
    """Change basis to compact features, retaining each original optimal law."""
    base = design(q, b)
    w = bal.weights
    data = {}

    def coefficients(x, p):
        beta = np.linalg.lstsq(x, np.log(p), rcond=None)[0].round(10)
        gap = max(abs(x @ beta - np.log(p)))
        if gap > 1e-7:
            raise ValueError("Approximation of log weights is too coarse")
        return beta

    data["reference"] = coefficients(base, w)
    for name, keys in e.CONTRASTS.items():
        z = e.strata(q)[keys[0]]
        p = w @ z
        a = (z - p) / (p * (1 - p))
        d = y["a1c"] * a
        inputs = np.column_stack([base, d, a * q["fpg"] / 100, a * q["egfr"] / 100])
        target = diag["nearest"][name]["contrast"]["delta_a1c"]
        nearest = e.margins.fit(e.matrix({**cols, "target": d - target}), prior=w)
        forecasts = {"retrospective": coefficients(inputs, nearest.weights)}
        for k, indices in EXTRA.items():
            c = cols.copy()
            for key in indices:
                v = a * q[key]
                c[key + "_diff"] = v - w @ v
            model = e.margins.fit(e.matrix(c), prior=w) if indices else bal
            for label, s in [("lower", -1), ("upper", 1)]:
                sol = model.extreme(s * d, 0.05)
                expected = ref["stress"][name][k]["0.05"][label]["gap"]
                if abs(s * sol.mean - expected) > 1e-8:
                    raise ValueError("Wrong direction for a sensitivity comparison")
                forecasts[k + "_" + label] = coefficients(inputs, sol.weights)
        data[name] = forecasts
    return data


def build():
    b = src.read()
    q = e.transported(b)
    cols = e.constraints(q, b)
    bal = e.margins.fit(e.matrix(cols))
    y = e.scenario(q, b)
    ref = e.read()["main"]
    d = obs.read()
    scores = score.read()
    checks = cases.read()
    if scores != score.build() or not e.same(
        simplify(e.group_results(q, bal.weights, y)), ref["groups"]
    ):
        raise ValueError("Check anchor forecasts")
    means = {}
    for name, row in d["a1c"].items():
        n = (
            b["n"]
            if name == "all"
            else next(z[name]["n"] for z in b["partitions"].values() if name in z)
        )
        means[name] = {
            "n": n,
            "change": row["change"],
            "lo": row["lo"],
            "hi": row["hi"],
            "predicted": ref["groups"][name]["a1c"],
        }
    return simplify(
        {
            "n": e.N,
            "seed": e.SEED,
            **grids(q, b),
            "weights": weights(q, b, y, cols, bal, ref, checks),
            "moments": rules(b),
            "credit": src.DOI,
            "week": 12,
            "study": means,
            "flow": d["flow"],
            "background": [b["n"] - b["metformin"], b["metformin"] - b["su"], b["su"]],
            "contrasts": scores["contrasts"],
            "sex_sd": checks["spread"]["end"]["sex"],
            "selection": checks["selection"]["a1c"],
            "fpg": scores["glucose_mg_dl"],
            "limit": bounds.read()["bounds"]["any_25"]["a1c"],
            "transfer": checks["transfer"],
            "lock": obs.LOCK,
            "diagnostics": {
                k: {
                    label: [a["0.05"][v]["gap"] for v in ("lower", "upper")]
                    for label, a in block.items()
                    if label in EXTRA
                }
                for k, block in ref["stress"].items()
            },
        }
    )


def render():
    body = json.dumps(
        build(), ensure_ascii=False, allow_nan=False, separators=(",", ":")
    )
    return (
        "// Generated by tools/evidence/cohort_effisaem_browser.py. Simulation coefficients and study summaries.\n"
        f"(globalThis.HWMStudio ||= {{}}).TrialJointData = {body};\n"
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    s = render()
    if args.write:
        ASSET.write_text(s)
    if s != ASSET.read_text():
        raise ValueError("Stale EFFISAEM asset")
    print(ASSET, len(s.encode()))


if __name__ == "__main__":
    main()
