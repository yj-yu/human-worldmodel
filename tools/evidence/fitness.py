"""Adapt Jang et al. (2019), Table 2, CC BY 4.0, doi:10.3390/jcm8122191.

Age-specific healthy Korean KISS FitS treadmill estimates. This is a
cross-sectional reference, not individual gas analysis or model validation.
"""

from __future__ import annotations

import hashlib
from math import isfinite
from pathlib import Path
from xml.etree import ElementTree

KOREA = "eca2359bf7b343fa1d011737cf6d1e9b151a5ebdb3fbc6ef48b4cc75e29cefc5"


def value(cell: str, count: str) -> dict:
    mean, sd = (float(x.strip()) for x in cell.split("±"))
    n = int(count)
    if not (isfinite(mean) and isfinite(sd) and mean > 0 and sd > 0 and n > 1):
        raise ValueError("Invalid fitness summary")
    return {"mean": mean, "sd": sd, "n": n}


def healthy_groups(path: Path) -> list[dict]:
    """Retain the six fully defined, supported age bins in the published table."""
    xml = path.read_bytes()
    if hashlib.sha256(xml).hexdigest() != KOREA:
        raise ValueError("Expected PMC6947150.1, the original Open Access XML")
    root = ElementTree.fromstring(xml)
    rows = [
        ["".join(cell.itertext()).strip().replace("–", "-") for cell in row]
        for row in root.findall(".//*[@id='jcm-08-02191-t002']//tr")
    ]
    if len(rows) != 10 or rows[0][::4] != ["Men", "Women"] or rows[8][::4] != [">80", ">80"]:
        raise ValueError("Unexpected fitness grouping")
    groups = []
    for i, row in enumerate(rows[2:8]):
        low, high = (20 + i * 10 if i else 19), 29 + i * 10
        if row[0] != row[4] or row[0] != f"{low}-{high}":
            raise ValueError("Age groups do not align")
        groups.append({
            "low": low,
            "high": high,
            "men": value(*row[1:3]),
            "women": value(*row[5:7]),
        })
    for key, column in (("men", 2), ("women", 6)):
        total = sum(g[key]["n"] for g in groups) + int(rows[8][column])
        if total != int(rows[9][column]):
            raise ValueError("Participant counts do not reconcile")
    return groups
