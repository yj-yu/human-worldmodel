"""Offline extraction of Sarashina et al. (2013) and NCT01451775 only.

For provenance and the tablet/assay context see EXPOSURE_PLAN.md. These
functions accept public publications and registry results outside git.
They require no subject-level data. No network or persistent image cache.
"""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

import numpy as np

JAPAN_SHA = "23326b5baee9f9b6e834c3051b17dca1cc008a76c12063845d9b6b63d614ac7b"
FIGURE_SHA = "cff81c26499f989788884c2d2b52bfd43b8338b1b465e45685d9dd492e2e4908"
# Figure 1B. The published nominal sampling schedule (h).
TIME = np.array(
    [
        1 / 6,
        1 / 3,
        0.5,
        0.75,
        1.0,
        1.5,
        2.0,
        3.0,
        4.0,
        6.0,
        8.0,
        10.0,
        12.0,
        14.0,
        24.0,
        34.0,
        48.0,
        72.0,
    ]
)
DOSE = np.array([1.0, 5.0, 10.0, 25.0, 100.0])
# Approximate search centres in the lower panel of the original JPEG.
# A separate 10 mg + OGTT series uses solid circles and is NOT included.
# Missing markers are obscured (especially in the rising phase) or absent.
X = [
    241,
    245,
    250,
    254,
    260,
    273,
    285,
    308,
    330,
    379,
    426,
    474,
    520,
    567,
    803,
    1040,
    1369,
    1934,
]
GUIDES = [
    ("circle", 2, [627, 586, 561, 551, 550, 572, 583, 608, 639, 668, 685, 704, 773]),
    ("solid", 5, [423, 413, 434, 451, 482, 509, 536, 559, 577, 663, 740, 810]),
    ("square", 7, [366, 379, 405, 435, 460, 481, 504, None, 662, 741]),
    ("filled", 5, [297, 282, 288, 294, 329, 354, 381, 406, 425, 501, 579, 651, 738]),
    (
        "triangle",
        2,
        [
            279,
            208,
            178,
            188,
            170,
            154,
            172,
            211,
            243,
            271,
            295,
            311,
            395,
            468,
            555,
            646,
        ],
    ),
]


def symbol(shape):
    y, x = np.mgrid[-13:14, -13:14]
    if shape in ("triangle", "filled"):
        outside = np.maximum(y - 9, (1.78 * abs(x) - y - 11) / 2)
        width = 5.0
    elif shape == "circle":
        outside = np.hypot(x, y) - 10.8
        width = 5.0
    else:
        outside = np.maximum(abs(x), abs(y)) - 10.8
        width = 5.0
    inside = outside < 0
    if shape not in ("solid", "filled"):
        inside &= outside >= -width
    return inside


def locate(image):
    # Calibrate all five decade ticks from a clean vertical strip.
    axis = image[:, 197:203].mean(axis=1) < 150
    idx = np.flatnonzero(axis[:875])
    ticks = np.array(
        [np.mean(q) for q in np.split(idx, np.flatnonzero(np.diff(idx) > 1) + 1)]
    )
    if len(ticks) != 5 or np.max(abs(np.diff(ticks) - 205)) > 3:
        raise ValueError("Unexpected log ticks")
    slope, bias = np.polyfit(ticks, [4, 3, 2, 1, 0], 1)
    centers = np.full((5, len(TIME)), np.nan)
    similarity = centers.copy()
    for i, (shape, first, ys) in enumerate(GUIDES):
        mask = symbol(shape)
        for j, y0 in enumerate(ys, first):
            if y0 is None:
                continue
            best = np.inf
            for y in range(y0 - 4, y0 + 5):
                for x in range(X[j] - 2, X[j] + 3):
                    crop = image[y - 13 : y + 14, x - 13 : x + 14] < 128
                    # Weight missing symbol ink above the crossing trace,
                    # the interior or the standard-deviation whisker.
                    error = (mask & ~crop).sum() * 2 + (~mask & crop).sum()
                    loss = error + 0.85 * ((y - y0) ** 2 + (x - X[j]) ** 2)
                    if loss < best:
                        best = loss
                        centers[i, j] = y
                        similarity[i, j] = 1.0 - error / (mask.size + mask.sum())
    if np.nanmin(similarity) < 0.45:
        raise ValueError("Insufficient symbol support")
    return centers, slope, bias, similarity


def read_japan(pdf):
    import pymupdf

    with pymupdf.open(pdf) as doc:
        # Table 3 has six active columns, of which the final OGTT arm
        # is excluded. Table 4 has placebo followed by five active doses.
        def row(page, y):
            values = []
            for x, b, _, _, s, *_ in doc[page].get_text("words"):
                if x <= 124 or abs(b - y) > 1.15:
                    continue
                m = re.fullmatch(r"\(?(\d[\d,]*(?:\.\d+)?)\)?[bcd]?", s)
                if not m:
                    raise ValueError("Unexpected text in outcome row")
                values.append((x, float(m[1].replace(",", ""))))
            if len(values) != 6:
                raise ValueError("Outcome alignment")
            return np.array([v for _, v in sorted(values)])

        data = {
            k: row(3, y)[:5]
            for k, y in [
                ("auc", 107.9),
                ("cv_auc", 116.6),
                ("peak", 142.8),
                ("cv_peak", 151.4),
                ("tmax", 159.8),
                ("half", 177.6),
                ("fe", 212.5),
                ("clr", 230.0),
            ]
        }
        data.update(
            {
                k: row(4, y)
                for k, y in [
                    ("auec", 107.9),
                    ("g24", 142.8),
                    ("g72", 159.8),
                    ("cv_glucose", 151.4),
                ]
            }
        )
        img = doc.extract_image(12)["image"]
        if hashlib.sha256(img).hexdigest() != FIGURE_SHA:
            raise ValueError("Wrong panel")
        pic = pymupdf.Pixmap(img)
        image = np.frombuffer(pic.samples, dtype=np.uint8).reshape(2428, 1961)
        centers, slope, bias, similarity = locate(image[1390:])
        data.update(
            series=10.0 ** (centers * slope + bias), slope=slope, similarity=similarity
        )
    return data


def japan(pdf):
    path = Path(pdf)
    if hashlib.sha256(path.read_bytes()).hexdigest() != JAPAN_SHA:
        raise ValueError("Use the pinned publication")
    return read_japan(path)


def food(record):
    data = json.loads(Path(record).read_text())
    # Do not consume outcomes from other studies, even if a bulk export
    # is supplied for reproduction.
    rows = [
        s
        for s in data.get("studies", [data])
        if s["protocolSection"]["identificationModule"]["nctId"] == "NCT01451775"
    ]
    if len(rows) != 1:
        raise ValueError("Only NCT01451775 calibrates this stage")
    metrics = rows[0]["resultsSection"]["outcomeMeasuresModule"]["outcomeMeasures"]
    out = {}
    for m, k, u in zip(
        metrics[:2], ["auc", "peak"], ["nmol*h/L", "nmol/L"], strict=True
    ):
        if m["unitOfMeasure"] != u or m["paramType"] != "GEOMETRIC_MEAN":
            raise ValueError("Unexpected exposure measure")
        values = {
            p["groupId"]: float(p["value"])
            for p in m["classes"][0]["categories"][0]["measurements"]
        }
        names = {g["title"]: g["id"] for g in m["groups"]}
        out[k] = np.array(
            [
                values[names["Empa " + n]]
                for n in ["25 mg Fasted", "25 mg Fed", "10 mg Fasted"]
            ]
        )
    return out
