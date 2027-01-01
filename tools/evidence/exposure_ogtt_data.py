"""Aggregate interaction results and checks for the oral glucose challenge.

Liu et al., Nat Commun 2026, DOI 10.1038/s41467-026-71798-x.
No participant data. Table 1, Table 3 and figures 1-2. See EXPOSURE_OGTT.md.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

PLAN = "4527cd6f91e7d995878f29ff468ee060c9eee433"
XML = "b137369e875bec0ce77b5283c80b3c24804245dfaf1347182cd40af43ea640b8"
REG = "b8de41362b562c374114e08a660a00eab7042cbf558996c7248c6f4a08978642"
N = 16
FBG = 160.4
# Arithmetic challenge means, SD and endpoint-specific counts. Order is
# empagliflozin, combination, dorzagliatin. P for combination vs empagliflozin.
PD = {
    "glucose": {
        "mean": [465.10, 290.30, 381.00],
        "sd": [161.28, 98.87, 104.25],
        "n": [15, 14, 14],
        "unit": "mg·h/dL",
        "p": "<0.0001",
    },
    "cpeptide": {
        "mean": [11.47, 14.95, 12.42],
        "sd": [4.22, 8.25, 6.16],
        "n": [14, 13, 14],
        "unit": "ng·h/mL",
        "p": "0.030",
    },
    "insulin": {
        "mean": [96.05, 118.39, 103.43],
        "sd": [35.64, 62.90, 46.14],
        "n": [14, 14, 14],
        "unit": "μIU·h/mL",
        "p": "0.18",
    },
}
# The Fig 2 caption gives different counts for the combination in two
# comparisons. Only use the reported means of the sensitivity estimates.
IS = [3.85, 6.37, 5.75]
# Geometric means for the relevant monotherapy and its combination,
# separately reported adjusted ratios and two-sided 90% interval endpoints.
PK = {
    "empagliflozin": {
        "peak": [393.0, 387.0],
        "area": [3102.0, 3026.0],
        "peak_ratio": [0.9843, 0.8407, 1.1525],
        "area_ratio": [0.9753, 0.9435, 1.0082],
    },
    "dorzagliatin": {
        "peak": [855.0, 889.0],
        "area": [6492.0, 6469.0],
        "peak_ratio": [1.0394, 0.9045, 1.1944],
        "area_ratio": [0.9965, 0.9525, 1.0425],
    },
}


def validate(xml: Path, record: Path):
    """Verify source versions and planned endpoints using public metadata."""
    if (
        hashlib.sha256(xml.read_bytes()).hexdigest() != XML
        or hashlib.sha256(record.read_bytes()).hexdigest() != REG
    ):
        raise ValueError("Study source version changed")
    data = json.loads(record.read_text())
    protocol = data["protocolSection"]
    if (
        data.get("hasResults")
        or protocol["identificationModule"]["nctId"] != "NCT03790787"
    ):
        raise ValueError("Review registration")
    measures = protocol["outcomesModule"]
    first = [m["measure"] for m in measures["primaryOutcomes"]]
    second = [m["measure"] for m in measures["secondaryOutcomes"]]
    if not all(
        any(name.lower() in x.lower() for x in first)
        for name in (
            "GMR for AUC0-24h of empagliflozin",
            "GMR for Cmax of empagliflozin",
        )
    ):
        raise ValueError("Check PK endpoint")
    if not all(
        any(name.lower() in x.lower() for x in second)
        for name in (
            "iAUC0-4h of glucose",
            "iAUC0-4h of insulin",
            "iAUC0-4h of C-peptide",
        )
    ):
        raise ValueError("Check challenge endpoint")
