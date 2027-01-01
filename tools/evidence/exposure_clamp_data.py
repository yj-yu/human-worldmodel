"""Public group statistics for the renal response comparison.

Manual extraction from Figure 1A and Table 2 of PMID 40608360, PMDA
review tables 15-16 and registered summary NCT01581658. Analytic script
uses no artwork and no individual-level records. See EXPOSURE_CLAMP.md.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np

ID = "fec0cf6a26f159b853bf3a00205196e4ae2bfb1d"
SHA = {
    "PMC12368380.1.xml": "a98cb3c650c058feacd09b655d05e82a7c5a50469c99497cb3cfaa763dfcf448",
    "dc250737f1.jpg": "b497622b270bb04fbd9b689159f6eee2f128b51aa0dd9012182ee3c4cb0b389a",
    "NCT05417646.json": "6e59a528b8a46c2e530eeb467f9e751c05a53317f6746f17b7dddca9dbf323fd",
    "530353000_22600AMX01387000_A100_3.pdf": "077c381c353d0678e2020c1330081ae5b3bfc79f68b726b78518c2c128c784da",
    "NCT01581658.json": "dd5f24a9a58ea7a47f99a301004c6c67c3b471f0ab38258ce33cf1aad022e00a",
}
GROUPS = ("MODY", "T2D")
ARMS = ("placebo", "active")
ORIGIN = 493.1
SCALE = 1.4005
PIXELS = 1.5
# y in pixel edge coordinates. Fasting, steps 1,2,3, whole.
# Never infer a missing marker from rounded endpoint summaries.
CENTERS = {
    "MODY": {
        "placebo": [488.0, 477.5, 428.0, 348.5, 420.5],
        "active": [445.0, 331.5, 250.5, 124.0, 238.0],
    },
    "T2D": {
        "placebo": [None, 488.0, 463.0, 416.0, 451.0],
        "active": [443.0, 374.5, 281.5, 206.5, 275.0],
    },
}
# Absolute rates use mL/min. Mean estimates, paired contrast, 95% CI for contrast.
TABLE = {
    "MODY": {
        "steps_n": 11,
        "total_n": 11,
        "fasting": 6.4,
        "gfr": 113.0,
        "total_g": [9.7, 34.2, 24.5, 20.6, 28.3],
        "recovered_mg_min": [250.0, 104.0, -148.0, -176.0, -119.0],
        "normalized_total_g": [8.3, 30.4, 22.1, 18.2, 26.1],
    },
    "T2D": {
        "steps_n": 8,
        "total_n": 10,
        "fasting": 7.1,
        "gfr": 103.0,
        "total_g": [5.6, 29.1, 23.5, 20.4, 26.5],
        "recovered_mg_min": [254.0, 101.0, -152.0, -169.0, -136.0],
        "normalized_total_g": [5.4, 29.0, 23.5, 20.7, 26.4],
    },
}
# Japanese study. Rows follow preserved, mild, moderate, severe.
JAPAN = {
    "n": [8, 6, 8, 7],
    "pre_glucose": [146.0, 145.0, 134.0, 128.0],
    "post_glucose": [125.0, 129.0, 126.0, 127.0],
    "pre_g": [2.79, 4.77, 1.59, 0.95],
    "post_g": [78.0, 66.5, 58.7, 21.7],
    "pmda_difference": [75.0, 62.6, 57.9, 23.7],
    "pmda_se": [4.84, 5.75, 4.86, 5.24],
    "adjusted": [74.9693, 62.5774, 57.8890, 23.7251],
    "se": [4.84068, 5.75125, 4.86126, 5.23506],
    "lo": [64.9786, 50.7075, 47.8559, 12.9205],
    "hi": [84.9600, 74.4474, 67.9222, 34.5297],
}


def readings():
    return {
        key: {
            arm: [None if y is None else (ORIGIN - y) / SCALE for y in row]
            for arm, row in data.items()
        }
        for key, data in CENTERS.items()
    }


def check():
    for key, case in readings().items():
        total = [case[a][-1] * 187.0 / 1000.0 for a in ARMS]
        np.testing.assert_allclose(total, TABLE[key]["total_g"][:2], rtol=0, atol=0.25)
    np.testing.assert_allclose(
        JAPAN["pmda_difference"], JAPAN["adjusted"], rtol=0, atol=0.05
    )
    np.testing.assert_allclose(JAPAN["pmda_se"], JAPAN["se"], rtol=0, atol=0.005)


def validate(folder: Path):
    """Optional digest check for exact source versions, plus registry checks."""
    for name, digest in SHA.items():
        if hashlib.sha256((folder / name).read_bytes()).hexdigest() != digest:
            raise ValueError("Source version changed: " + name)
    trial = json.loads((folder / "NCT05417646.json").read_text())
    primary = trial["protocolSection"]["outcomesModule"]["primaryOutcomes"][0]
    if (
        trial.get("hasResults")
        or primary["measure"] != "Urinary glucose excretion"
        or "3 hour" not in primary["timeFrame"]
    ):
        raise ValueError("Clamp endpoint changed")
    doc = json.loads((folder / "NCT01581658.json").read_text())
    v = doc["resultsSection"]["outcomeMeasuresModule"]["outcomeMeasures"][0]
    if (
        v["paramType"] != "LEAST_SQUARES_MEAN"
        or v["unitOfMeasure"] != "mg"
        or "24 hours" not in v["timeFrame"]
    ):
        raise ValueError("Renal endpoint changed")
    cells = v["classes"][0]["categories"][0]["measurements"]
    counts = v["denoms"][0]["counts"]
    ids = [f"OG00{i}" for i in range(4)]
    if [c["groupId"] for c in counts] != ids or [c["groupId"] for c in cells] != ids:
        raise ValueError("Unexpected group order")
    np.testing.assert_equal([int(c["value"]) for c in counts], JAPAN["n"])
    for item, field in (
        ("value", "adjusted"),
        ("lowerLimit", "lo"),
        ("upperLimit", "hi"),
        ("spread", "se"),
    ):
        np.testing.assert_allclose(
            [float(c[item]) / 1000 for c in cells], JAPAN[field], rtol=0, atol=1e-10
        )
    check()
