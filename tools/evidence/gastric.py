"""Adapt group-level MRI measurements for a volume and motility display.

Farivar et al. 2026 (Table 3, Fig. 2 and Table 5) and Neubauer et al.
2026 (text around Figs. 5–7), both CC BY 4.0. These are different people,
meals, time points and studies. Never align the two as one patient.
"""

from __future__ import annotations

import argparse
import itertools
import json
import re
from io import BytesIO
from pathlib import Path
from statistics import fmean
from xml.etree import ElementTree as ET

from ergometry import DYNAMICS, verify

VOLUME = "c8a7c215cbe6449f83672cd41d4d46d5e5446b25881bb26e6b1a91e194e757d0"
BOXES = "24283c988b3c9e13b0a3ad28f213560973b11875f17e14a7ad5ae52276e30eb9"
MOTION = "a30a5a52bcfb843e9e750867898e281e21632fd20de6a359e0edf2de2f811479"


def cross(image, x, a, b):
    """Locate the four arms of each black X, avoiding median and whisker lines."""

    def grey(x, y):
        return image.getpixel((x, y))[0]

    def contrast(x, y):
        return (grey(x, y + 3) + grey(x, y - 3)) * 0.5 - grey(x, y)

    def score(x, y):
        arms = [
            fmean(contrast(x + d * i, y + d * j) for d in range(2, 9))
            for i in (-1, 1)
            for j in (-1, 1)
        ]
        return fmean(arms) + 0.7 * min(arms)

    peak, y = max(
        (score(k, y), y) for k in range(x - 3, x + 4) for y in range(a, b + 1)
    )
    if peak < 110 or y in (a, b):
        raise ValueError("Mean marker missing or unclear")
    return y


def boxes(data):
    from PIL import Image

    image = Image.open(BytesIO(data))
    if image.size != (1600, 674):
        raise ValueError("Unexpected image size")
    columns = [-41, 0, 41]
    scans = []
    for i, (low, high) in enumerate([(130, 309), (320, 430), (410, 525), (440, 553)]):
        points = [cross(image, 496 + 240 * i + offset, low, high) for offset in columns]
        # Tick centers at y=70 and 560 correspond to 1200 and 0 mL.
        scans.append([round((560 - y) * 1200 / 490) for y in points])
    return list(zip(*scans, strict=True))


def numbers(text):
    return [float(x.replace(",", ".")) for x in re.findall(r"\d+[.,]?\d*", text)]


def half(means):
    for i, (a, b) in enumerate(itertools.pairwise(means)):
        if a >= means[0] / 2 >= b and a > b:
            return round(120 * (i + (a - means[0] / 2) / (a - b)), 2)
    raise ValueError("No half-volume crossing")


def volumes(directory):
    doc = ET.fromstring(verify(directory / "oa13499749.xml", VOLUME))

    def table(k):
        return [
            [" ".join("".join(col.itertext()).split()) for col in line]
            for line in doc.findall(".//table-wrap")[k].findall(".//tr")
        ]

    demographic, meals, halves = table(1), table(2)[1:], table(4)[2]
    if halves[0] != "Total (n = 15)" or [meals[i][0] for i in [0, 2, 3]] != [
        "High-fat",
        "High-carbohydrate",
        "High-protein",
    ]:
        raise ValueError("Unexpected cohort or meal labels")
    points = boxes(verify(directory / "414_2026_3836_Fig2_HTML.webp", BOXES))

    def recipe(row):
        fat, carbs, protein, kcal, weight = [numbers(cell)[0] for cell in row]
        return {
            "amount": carbs,
            "protein": protein,
            "fat": fat,
            "kcal": kcal,
            "weight": weight,
        }

    output = []
    for j, i in enumerate([0, 2, 3]):
        initial, sd = numbers(meals[i][-1])
        if abs(points[j][0] - initial) > 3:
            raise ValueError("Graph disagrees with Table 3 at time zero")
        means = [initial, *points[j][1:]]
        recipes = [recipe(meals[i][2:-1])]
        if i == 0:
            recipes.append(recipe(meals[1][1:]))
        output.append(
            {
                "recipes": recipes,
                "means": means,
                "initialSD": sd,
                "t50": numbers(halves[j + 1]),
                "crossing": half(means),
            }
        )
    return {"n": 15, "age": numbers(demographic[4][1])[0], "arms": output}


def motility(directory):
    doc = ET.fromstring(verify(directory / "oa13195351.xml", MOTION))
    protocol = " ".join("".join(doc.itertext()).split())
    # The paper's two endpoint means are labelled by the END of each
    # 180-second cine acquisition relative to the capsule, not the meal.
    if not all(
        text in protocol
        for text in (
            "within 15 min at t = − 30 min",
            "240 mL water in an upright position at t = 0 min",
            "at t = 4, 22, 42, 62, 82 min",
            "FLASH2 data were acquired for 180 s",
        )
    ):
        raise ValueError("Unknown gastric motility clock")
    results = next(
        node
        for node in doc.findall(".//body/sec")
        if node.findtext("title") == "Results"
    )
    text = " ".join("".join(results.itertext()).split())

    def read(fragment):
        pairs = re.findall(
            r"(\d+\.\d+)\s*±\s*(\d+\.\d+)(?:%| (?:cpm|mm/s)) at (7|85) min", fragment
        )
        if [t for a, b, t in pairs] != ["7", "85", "7", "85"]:
            raise ValueError("Unknown recording times")
        return [[float(a), float(b)] for a, b, t in pairs]

    velocity = text.index("The mean propagation velocity")
    closure = text.index("Occlusion increased progressively")
    hz = read(
        text[text.index("Gastric peristaltic wave frequency remained") : velocity]
    )
    speeds = read(text[velocity:closure])
    reductions = read(text[closure : text.index("Fig. 7Mean Occlusion", closure)])
    if "Twelve healthy participants" not in text:
        raise ValueError("Missing participant count")
    return [
        {
            "arm": i // 2,
            "minute": (7, 85)[i % 2],
            "cpm": hz[i],
            "speed": speeds[i],
            "occlusion": reductions[i],
        }
        for i in range(4)
    ]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    report = {"volume": volumes(args.directory), "motion": motility(args.directory)}
    js = (
        "// MRI group summaries adapted from Farivar and Neubauer, 2026. CC BY 4.0. See tools/evidence/README.md.\n(globalThis.HWMStudio ||= {}).GastricData = "
        + json.dumps(report, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        + ";\n"
    )
    path = DYNAMICS.with_name("hwm_gastric_data.js")
    if args.check:
        if path.read_text() != js:
            raise SystemExit("Stale MRI results")
    else:
        path.write_text(js)
    for arm in report["volume"]["arms"]:
        print(arm["means"], arm["t50"], arm["crossing"])
    for arm in report["motion"]:
        print(arm)
