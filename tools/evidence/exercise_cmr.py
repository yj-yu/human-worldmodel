"""Build a comparison of published group summaries, with no participant fits.

The frozen calculation and screening decisions are in ef_response.py and
README.md. This is a separate study layer, not a default physiology change.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path
from xml.etree import ElementTree as ET

import ef_response as protocol

FILES = {
    "13740968": "7330fd0c9a4d673ba23be76de4b1a04b8efa28fad2a0f5cc73f92119d3d0d96b",
    "7900338": "316aca0c0d7f6e6517874bdb16480ea51cbae237e86ec455a023a5faf42691e9",
    "13189338": "209a5375eda38f252b9c479fac1ef214100ab2d6f80f1a169634b488e7ec13ad",
    "5735907": "335a587952b0e3adb5d4c7426f8d3c8108578af9c8a09431dc1b2d0a28e739d8",
    "6230906": "31c1f904546441d4e6232ea733e2d28dade89607a3a5c131696d02b3111c19a2",
    "10171617": "3dc4dc021f9afda79c37977c9f81834c6d2cf52ecc26de39e4ffbbde754b6dcd",
    "13503221": "fafbcb4a08016471e7274d11aaa6e1b52c05a26d2ddc0166d69fab03974180be",
}
OUTPUT = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_lv_exercise.js"
)
FIELDS = ("hr", "full", "empty", "stroke", "ef")


def txt(e):
    return " ".join("".join(e.itertext()).split())


def paper(path, pmc, index):
    raw = (path / f"oa{pmc}.xml").read_bytes()
    if hashlib.sha256(raw).hexdigest() != FILES[pmc]:
        raise ValueError(f"Check the source XML for PMC{pmc}")
    doc = ET.fromstring(raw)
    assert "creativecommons.org/licenses/by/4.0/" in txt(doc.find(".//license"))
    rows = doc.findall(".//table-wrap")[index - 1].findall(".//tr")
    return [[txt(c) for c in row] for row in rows]


def mean_sd(text):
    # Standard deviation in the same unit, without percentage changes in parentheses.
    m = re.match(r"(\d+(?:\.\d+)?)\s*±\s*(\d+(?:\.\d+)?)", text)
    if not m:
        raise ValueError("Expected a published mean ± SD")
    return list(map(float, m.groups()))


def stages(rows, keys, first=1):
    assert "HR" in rows[keys[0]][0]
    for j, row in enumerate(keys[1:], 1):
        assert rows[row][0].startswith(("LVEDV", "LVESV", "LVSV", "LVEF")[j - 1])
    return [
        {k: mean_sd(rows[row][i]) for k, row in zip(FIELDS, keys, strict=True)}
        for i in range(first, first + 3)
    ]


def modal(rows):
    return [tuple(s[k][0] for k in ("hr", "ef")) for s in rows]


def triples(studies):
    for pmc, name, stages in studies:
        for i, (hr, ef) in enumerate(stages[1:], start=1):
            yield pmc, f"{name}-{i}", *stages[0], hr, ef


def check(studies, *, extended=False, follow_up=False):
    result = protocol.compare(triples(studies), extended=extended, follow_up=follow_up)
    if not result:
        return None
    return {k: round(v, 4) for k, v in result.items() if k != "records"}


def build(path):
    dev = stages(paper(path, "13740968", 2), (4, 6, 8, 10, 12))
    assert tuple(modal(dev)) == protocol.DEVELOPMENT
    craven = stages(paper(path, "7900338", 4), (2, 7, 9, 11, 13))
    ost = paper(path, "13189338", 2)
    assert ost[1][1:4] == ["Rest", "Moderate", "Vigorous"]
    ut = stages(ost, (2, 6, 8, 10, 12))
    et = stages(ost, (2, 6, 8, 10, 12), 4)

    jaijee = paper(path, "6230906", 3)
    assert jaijee[1][1:5] == ["Normoxia", "Hypoxia", "Normoxia", "Hypoxia"]
    assert "Left ventricular" in jaijee[7][0] and "Ejection fraction" in jaijee[11][0]
    control = [tuple(mean_sd(jaijee[k][j])[0] for k in (3, 11)) for j in (1, 3)]
    first = [("6230906", "Jaijee", control)]
    assert check(first) is None

    # The two observations share a cell separated by a JATS <break />.
    # Read the XML nodes separately. Do not split concatenated numbers.
    schnell = paper(path, "5735907", 2)
    xml = ET.parse(path / "oa5735907.xml")
    table = xml.findall(".//table-wrap")[1].findall(".//tr")
    assert "Non-Athletes" in schnell[0][1] and "Athletes" in schnell[0][3]
    assert "HR" in schnell[22][0] and "LVEF" in schnell[4][0]

    def pair(col):
        points = []
        for row in (22, 4):
            cell = table[row][col]
            assert cell[0].tag == "break"
            points.append([mean_sd(cell.text)[0], mean_sd(cell[0].tail)[0]])
        return list(zip(*points, strict=True))

    follow = [
        ("7900338", "Craven", modal(craven)),
        ("13189338", "Östenson UT", modal(ut)),
        ("13189338", "Östenson ET", modal(et)),
        ("5735907", "Schnell non-athletes", pair(2)),
        ("5735907", "Schnell athletes", pair(4)),
    ]
    # Sensitivity checks outside eligibility. Do not pool with either screen.
    pulley = paper(path, "13503221", 2)
    assert "RT-MRI" in pulley[0][2]
    lifts = [tuple(mean_sd(pulley[k][j])[0] for k in (10, 6)) for j in (2, 3)]
    stops = paper(path, "10171617", 2)
    assert "LVEF" in stops[16][0]

    def medians(col):
        return [
            tuple(float(stops[k][j].split()[0]) for k in (3, 16))
            for j in (col, col + 2)
        ]

    outside = [
        ("13503221", "Röwer", lifts),
        ("10171617", "Östenson ET (stopped)", medians(1)),
        ("10171617", "Östenson SC (stopped)", medians(2)),
    ]
    errors = []
    for screen, rows in enumerate([first, follow, outside]):
        for pmc, label, h0, e0, h1, e1 in triples(rows):
            shift = protocol.ef_shift(h1 - h0)
            errors.append(
                [
                    screen,
                    pmc,
                    label,
                    h0,
                    e0,
                    h1,
                    e1,
                    round(e0 - e1, 3),
                    round(e0 + shift - e1, 3),
                ]
            )
    return {
        "stages": [dev, craven, ut, et],
        "errors": errors,
        "firstHigh": check(first, extended=True),
        "second": check(follow, follow_up=True),
        "secondHigh": check(follow, extended=True, follow_up=True),
    }


def asset(data):
    return (
        "/* Group study endpoints transcribed from CC BY 4.0 tables. See tools/evidence/README.md.\n"
        " * Ikeda et al. 2026, Craven et al. 2020, Östenson et al. 2026 & 2023,\n"
        " * Jaijee et al. 2018, Schnell et al. 2017 and Röwer et al. 2026.\n"
        " * Reproduce with tools/evidence/exercise_cmr.py. No individual data. */\n"
        "globalThis.HWMStudio.LVExercise = "
        + json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("source", type=Path)
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    result = build(args.source)
    print(*result["errors"], sep="\n")
    print({k: v for k, v in result.items() if k not in ("stages", "errors")})
    script = asset(result)
    if args.check:
        if OUTPUT.read_text(encoding="utf-8") != script:
            raise SystemExit("Exercise CMR reference changed")
    else:
        OUTPUT.write_text(script, encoding="utf-8")
