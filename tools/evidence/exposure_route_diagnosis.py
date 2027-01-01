"""Error attribution after unsealing. No model selection or new fitting here.

The product of mean exposure and mean clearance seldom equals a finite
urine measurement. Report the remainders on both sides of that identity.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from statistics import mean

from . import exposure_route_trial as t
from .exposure_train import simplify
from .source_index import DOCUMENTS

s = t.src
OUT = Path(__file__).with_suffix(".json")

# PMDA P201400167 printed 41–42, table 15 and paragraph above it.
# FDA 204629 printed 100 and NCT01907113, 1:30 h plasma protein binding.
# AUC0-inf nmol h / L, CLr0-96 mL/min, recovery % of study event and PPB %.
REFERENCES = {
    s.JP: (
        (7560, 24.1, 19.1, 84.7),
        (9730, 16.4, 16.8, 85.5),
        (10800, 13.2, 14.6, 85.1),
        (12200, 4.45, 5.41, 81.4),
    ),
    s.KIDNEY: (
        (10600, 28.5, 16.1, 85.18),
        (12700, 18.6, 11.7, 83.70),
        (13000, 11.8, 7.69, 82.68),
        (17700, 3.95, 3.64, 81.02),
    ),
}


def compare(row, ref, mode):
    model = row["models"][mode]
    if row["through"] != 96 or abs(ref[2] - row["observed"]) > 0.051:
        raise ValueError("Endpoint mismatch")
    k = 0.006 / row["mg"]
    a0, r0 = ref[0] * s.c.m.NM, ref[1]
    a1, r1 = model["area"], model["rate"]
    y0, y1 = row["observed"], model["percent"]
    result = {
        "rate": k * (r1 - r0) * (a0 + a1) / 2,
        "area": k * (a1 - a0) * (r0 + r1) / 2,
        "model_covariance": model["eventual"] - k * r1 * a1,
        "after96": y1 - model["eventual"],
        "reference_gap": k * r0 * a0 - y0,
    }
    if abs(sum(result.values()) - (y1 - y0)) > 1e-7 or result["after96"] > 1e-7:
        raise ArithmeticError("Product identity")
    return {**result, "total": y1 - y0}


def analyze(data):
    result = {}
    summaries = {}
    for study in s.PRIMARY:
        group = {}
        for i, k in enumerate(s.STRATA):
            row = data["profiles"][study][k]
            ref = REFERENCES[study][i]
            filtration = (1 - ref[3] / 100) * row["egfr"]
            group[k] = {
                "anchor_auc": ref[0] * s.c.m.NM,
                "anchor_rate": ref[1],
                "bound_90min": ref[3],
                "filtration_1_73": filtration,
                "net_difference": ref[1] - filtration,
                "terms": {m: compare(row, ref, m) for m in t.MODES},
            }
        result[study] = group
    for m in t.MODES:
        parts = [
            result[study][key]["terms"][m]
            for study in s.PRIMARY
            for key in s.STRATA[1:]
        ]
        summaries[m] = {k: mean(d[k] for d in parts) for k in parts[0]}
    # Check the alternative typo in curation Tab2, with the same observed value.
    jp = [data["profiles"][s.JP][k] for k in s.STRATA[1:]]
    earlier = {
        m: mean(abs(r["models"][m]["earlier"]["72"] - r["observed"]) for r in jp)
        for m in t.MODES
    }
    return {
        "protocol": s.LOCK,
        "source_sha256": {
            key: DOCUMENTS[key][1] for key in ("PMDA-P201400167", "FDA-204629")
        },
        "terms": summaries,
        "alternative72": earlier,
        "diagnoses": result,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    a = parser.parse_args()
    d = simplify(analyze(json.loads(t.OUT.read_text())))
    a.out.write_text(json.dumps(d, indent=2, allow_nan=False) + "\n")
    print(d["terms"]["varied"])
    print(d["alternative72"])
