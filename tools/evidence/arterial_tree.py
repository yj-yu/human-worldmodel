"""Extract the reference parameters of a 55-vessel systemic arterial tree.

Willemet, Chowienczyk & Alastruey (2015), DOI 10.1152/ajpheart.00175.2015,
Table A1, CC BY 3.0. The table defines a virtual reference system.
Parent indices encode the bifurcations of the model, not an atlas mesh.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree

SOURCE = "2c81d982c46dd4b05afdde97e264573d5d480aebea219b3fd376db9b744a5115"
OUT = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_pulse_data.js"
)
# Table labels are one-based. At the arch, branches leave after 1, 2, 14.
# 9-11 and 23-25 include ulnar branches. Popliteal segments are included
# in 46/52. Use the order in Table A1 even where the drawing is schematic.
BRANCHES = {
    1: (2, 3),
    2: (14, 15),
    3: (4, 5),
    4: (6, 7),
    5: (12, 13),
    7: (8, 9),
    9: (10, 11),
    14: (18, 19),
    15: (16, 17),
    18: (26, 27),
    19: (20, 21),
    21: (22, 23),
    23: (24, 25),
    27: (28, 29),
    28: (34, 35),
    29: (30, 31),
    30: (32, 33),
    35: (36, 37),
    37: (38, 39),
    39: (40, 41),
    41: (42, 43),
    42: (44, 45),
    43: (50, 51),
    44: (46, 47),
    46: (48, 49),
    50: (52, 53),
    52: (54, 55),
}


def parse(source: bytes) -> list[list]:
    if hashlib.sha256(source).hexdigest() != SOURCE:
        raise ValueError("Expected the XML file PMC4537944.1")
    article = ElementTree.fromstring(source)
    table = article.find('.//table-wrap[@id="TA1"]')
    if table is None:
        raise ValueError("Missing Table A1")
    links = [
        (child, parent) for parent, children in BRANCHES.items() for child in children
    ]
    if Counter(c for c, _ in links) != Counter(range(2, 56)) or not all(
        c > p for c, p in links
    ):
        raise ValueError("Expected 54 downstream edges")
    parent = dict(links)
    vessels = []
    for i, row in enumerate(table.findall(".//tr")[2:], 1):
        label, length, diameters, _, speed, resistance, compliance = [
            "".join(c.itertext()).strip() for c in row
        ]
        number, name = label.split(". ", 1)
        if (
            int(number) != i
            or (resistance == "—") != (i in BRANCHES)
            or (compliance == "—") != (i in BRANCHES)
        ):
            raise ValueError(
                f"Check terminal resistance and capacitance on segment {i}"
            )
        d0, d1 = map(float, diameters.split("→"))
        c0, c1 = map(float, speed.split("→"))
        r, k = (0, 0) if i in BRANCHES else (float(resistance), float(compliance))
        vessels.append([parent.get(i, 0), name, float(length), d0, d1, c0, c1, r, k])
    if len(vessels) != 55 or len(BRANCHES) != 27:
        raise ValueError("Incomplete arterial tree")
    return vessels


def build(source: bytes) -> str:
    rows = ",\n".join("  " + json.dumps(r, ensure_ascii=True) for r in parse(source))
    return (
        """/* Willemet, Chowienczyk & Alastruey (2015), Table A1, CC BY 3.0.
 * doi:10.1152/ajpheart.00175.2015. Adapted by tools/evidence/arterial_tree.py.
 * Parent, name, length cm, inlet/outlet diameter mm, local wave speed m/s,
 * total terminal resistance (10^10 Pa s/m^3), compliance (10^-10 m^3/Pa).
 */
globalThis.HWMStudio.PulseData = Object.freeze([
"""
        + rows
        + "\n].map(Object.freeze));\n"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("xml", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    output = build(args.xml.read_bytes())
    if args.check:
        if OUT.read_bytes() != output.encode("utf-8"):
            raise SystemExit("Pulse reference differs from the source")
    else:
        OUT.write_bytes(output.encode("utf-8"))


if __name__ == "__main__":
    main()
