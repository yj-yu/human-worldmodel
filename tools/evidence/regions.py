"""Coull et al., 2021, DOI 10.1007/s00421-020-04503-5, CC BY 4.0.

Read absolute local sweat rates and infrared skin measurements from the
two published supplementary tables. Never rescale them to a personal total.
"""

from __future__ import annotations

import hashlib
import math
import re
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

PADS = "c6d12595edbeeba878cd4a943f6701421c5d3ce33236a1e976bab849ba859786"
INFRARED = "e50d533fffa6cc29cf4707a6e07ecaf2a659ce900ea138e81cf0dfc226cf9d34"


def tables(path: Path, sha: str) -> list[list[list[str]]]:
    if hashlib.sha256(path.read_bytes()).hexdigest() != sha:
        raise ValueError("Expected Coull et al. PMC7815578.1 supplement")
    with ZipFile(path) as file:
        xml = ElementTree.fromstring(file.read("word/document.xml"))
    return [
        [["".join(c.itertext()).strip() for c in row.findall("{*}tc")] for row in tab.findall("{*}tr")]
        for tab in xml.findall(".//{*}tbl")
    ]


def absolute(row: list[str]) -> list[float]:
    """g/m²/h in table order: minimum, maximum, median, mean, SD."""
    lo, hi, median, mean, sd = map(float, row)
    if not (0 <= lo <= median <= hi and lo <= mean <= hi and 0 < sd and math.isfinite(hi + sd)):
        raise ValueError("Unexpected local sweat summary")
    return [lo, hi, median, mean, sd]


def skin(cell: str) -> list[float]:
    """Retain mean and SD in degrees Celsius, without test annotations."""
    match = re.fullmatch(r"(\d+\.\d+)\s*±\s*(\d+\.\d+)[*#]*", cell)
    if not match:
        raise ValueError(f"Unexpected infrared measurement {cell}")
    mean, sd = map(float, match.groups())
    if not 20 < mean < 45 or sd < 0:
        raise ValueError("Unexpected skin temperature summary")
    return [mean, sd]


def evaluate(pads: Path, infrared: Path) -> dict:
    rest, walk = tables(pads, PADS)
    (temp,) = tables(infrared, INFRARED)
    if len(rest) != 31 or len(walk) != 31 or len(temp) != 20:
        raise ValueError("Unexpected table size")
    if rest[0][0] != "Table A" or walk[0][0] != "Table B" or temp[-1][0] != "Mean of all regions":
        raise ValueError("Unexpected table order")
    sweating = []
    for a, b in zip(rest[3:], walk[3:], strict=True):
        if a[0] != b[0] or len(a) != 13 or len(b) != 13:
            raise ValueError("Mismatched pads")
        sweating.append(
            {"site": a[0], "values": [absolute(row[i : i + 5]) for row in (a, b) for i in (1, 6)]}
        )
    temperatures = []
    for row in temp[3:-1]:
        if len(row) != 11:
            raise ValueError("Missing skin time point")
        temperatures.append({"site": row[0], "values": [skin(cell) for cell in row[1:]]})
    for sites in (sweating, temperatures):
        if len({s["site"] for s in sites}) != len(sites):
            raise ValueError("Repeated site label")
    return {"sweat": sweating, "skin": temperatures}
