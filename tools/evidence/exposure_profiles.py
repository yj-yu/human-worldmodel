"""Profile sources for the third transfer check. No future samples used to fit.

Figures are referenced by zero-based PDF pixels or vector coordinates.
The internal hash list identifies the exact versions. Keep all publications
outside the repository. No participant records are read.
"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET

import numpy as np

from .exposure_fetch import STORE
from .exposure_model import NM
from .exposure_outcomes import checked, number

SHA = {
    "fi10079507.pdf": "eea5fb9607d4e48c61ca58ac6a575ddec2f63b75777f3a91a47d0d4878e6e82d",
    "fi10377562.pdf": "a708568e22f61b5306862a37d557e25c9bdcd98918c9db12125730619b7cd5a6",
    "fi10432875.pdf": "c27b416a8e50fc582d072d479b72582b314bfed66ea8074938c3a1a52970e702",
    "fi13171293.pdf": "66fb42c08ee0715612bb60c2b11a8d4f205368787a67a9bcea91cd8c230428ff",
    "fi5451423.pdf": "978dded11870f956d36bcb46dffc47fc37f731e69df8d0e54eb2aabf7f7cb470",
    "fi8089085.pdf": "83e6beb9830ff41089b14455ca7b89e3d8f5f0e5c16ac4254c32eed50d5d71b3",
    "fi8167502.pdf": "62f06366b96674f5fcc156fb94725cefb11b30da4cb4d02205af9c5b5f2aa7b2",
    "fgart13171293.xml": "109e022193f75f22ad399840f6eac80e111d4274a1493dad050c6f74ccb60718",
    "fgart8089085.xml": "3047b466e76a2286bb8ccbd1216f0adf64775438834f70d6177f45bc6067eba7",
    "fgart10079507.xml": "ddd03098347e4bfea131c1d5bdb7b44bb35bd7c7d28d5086b12dd76978dd7587",
    "fgart10432875.xml": "8ef666ab61346b9c0759516d6d3372c30b3aaf5b13df3751758b03a034d4c94c",
}
IDS = ["8089085", "13171293", "10079507", "10432875", "10377562", "8167502", "5451423"]
PRIMARY = ("8089085", "13171293", "10432875")

# X coordinates are for figure checks. Y is linear except the second
# plot in which delta y corresponds to one log10 unit. The final column
# is a prespecified coordinate reading shift in pixels (or PDF points).
# For PMC10079507, transform vector tick positions onto image xref 30.
# For PMC10377562 read the vector reference circles in page space.
CAL = [
    (248, 778.0, 131.87, 2907.5, 3.26, 10.0),
    (74, 410.5, 32.13, 1709.0, 513.9, 6.0),
    (30, 6.5, 23.5, 288.5, 0.4694, 2.0),
    (44, 2486.0, 68.08, 1195.0, 1.81, 5.0),
    (0, 103.92, 4.0267, 664.43, 0.3319, 0.10),
    (271, 117.0, 9.38, 400.0, 2.5, 4.0),
    (244, 133.55, 50.0, 448.1, 0.6214, 2.0),
]
CLOCK = [
    [0, 0.33, 0.67, 1, 1.5, 2, 2.5, 3, 4, 6, 8, 10, 12, 24],
    [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 12, 24, 36, 48, 72],
    [0, 0.33, 0.67, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 12, 24],
    [0, 0.33, 0.67, 1, 1.5, 2, 2.5, 3, 4, 6, 8, 12, 24],
    [0, 0.33, 0.67, 1, 1.5, 2, 2.5, 3, 4, 6, 8, 10, 12, 24, 34, 48],
    [0.333, 0.667, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 6, 8, 10, 12, 24, 48],
    [0.5, 1, 1.5, 2, 3, 4, 8, 12],
]
# PMC8089085 Fig 3A black diamonds, PMC13171293 Fig 2a red circles,
# PMC10079507 Fig 2A open circles, PMC10432875 Fig 1b black open circles,
# PMC10377562 Fig 2A vector white reference marks, PMC8167502 Fig 4
# evening from 4 h only, and PMC5451423 Fig 6 single nmol/L series.
Y = [
    [
        2787,
        2539,
        1912,
        1639,
        1458,
        1401,
        1437,
        1621,
        1735,
        2093,
        2295,
        2423,
        2543,
        2754,
    ],
    [851, 728, 668, 639, 647, 682, 695, 737, 806, 928, 1186, 1430, 1558, 1660],
    [275, 236, 137, 97, 91, 106, 123, 135, 155, 185, 205, 224, 250, 273],
    [1146, 1016, 634, 519, 540, 572, 600, 639, 714, 874, 958, 1056, 1144],
    [
        664.43,
        649.73,
        594.14,
        560.24,
        550.94,
        558.47,
        567.31,
        571.25,
        584.24,
        606.98,
        622.80,
        631.49,
        640.63,
        656.35,
        661.15,
        663.07,
    ],
    [None] * 9 + [190, 242, 280, 311, 326, 391, None],
    [231, 149, 90, 204, 264, 294, 337, 368],
]
MORNING = [None] * 9 + [209, 264, 303, 326, 342, 388, None]


def requests():
    for name, digest in SHA.items():
        k = re.search(r"\d+", name)[0]
        obj = f"PMC{k}.1"
        yield name, STORE + obj + "/" + obj + "." + name.rsplit(".", 1)[1], digest


def series(i, shift=0.0, morning=False):
    if morning and i != 5:
        raise ValueError("No morning pair")
    _, _, _, zero, scale, uncertainty = CAL[i]
    t = np.asarray(CLOCK[i], dtype=float)
    y = np.array(MORNING if morning else Y[i], dtype=float)
    adjusted = (zero - y + shift * uncertainty) / scale
    c = 10**adjusted if i == 1 else np.maximum(0.0, adjusted) * (NM if i == 6 else 1.0)
    return t, c


def verify(folder):
    """Check identity, original image size and approximate mark registration."""
    import pymupdf

    for k, v in SHA.items():
        checked(folder / k, v)
    for i, k in enumerate(IDS):
        with pymupdf.open(folder / ("fi" + k + ".pdf")) as pdf:
            ref, x0, dx, *_ = CAL[i]
            if not ref:
                centers = [
                    (0.5 * (a["rect"].y0 + a["rect"].y1))
                    for a in pdf[4].get_drawings()
                    if 100 < a["rect"].x0 < 305
                    and 454 < a["rect"].y0 < 671
                    and a["fill"]
                    and min(a["fill"]) > 0.9
                    and 1.5 < a["rect"].width < 5
                ][:16]
                if len(centers) != 16 or not np.allclose(centers, Y[i], atol=0.01):
                    raise ValueError("Changed reference path")
                continue
            pix = pymupdf.Pixmap(pdf, ref)
            data = np.frombuffer(pix.samples, np.uint8).reshape(
                pix.height, pix.width, pix.n
            )
            radius = [13, 9, 4, 10, 0, 5, 4][i]
            for h, y in zip(CLOCK[i], Y[i], strict=True):
                if y is None:
                    continue
                x = round(x0 + dx * h)
                patch = data[
                    max(0, y - radius) : y + radius + 1,
                    max(0, x - radius) : x + radius + 1,
                ]
                if not patch.size or np.min(patch) > 136:
                    raise ValueError(("Missing marker", k, h))


def comparison(folder):
    """Arithmetic arm summaries and adjusted within-study geometric ratios."""
    out = {}
    for i, table, auc, peak, col, ratio, agent, n in [
        (0, 0, 3, 2, 1, 3, "lobeglitazone", 25),
        (1, 3, 4, 6, 2, 3, "chiglitazar", 16),
        (2, 2, 8, 7, 4, -1, "lobeglitazone with metformin", 23),
        (3, 1, 11, 10, 2, 3, "evogliptin", 18),
    ]:
        k = IDS[i]
        file = "fgart" + k + ".xml"
        root = ET.parse(checked(folder / file, SHA[file]))
        tab = root.findall(".//table-wrap")[table]
        rows = [
            [" ".join("".join(x.itertext()).split()) for x in r]
            for r in tab.findall(".//tr")
        ]

        def region(row, slot, i=i):
            if i == 0:
                return [float(row[slot]), *map(float, row[slot + 1].split(","))]
            result = [float(x) for x in re.findall(r"\d+\.\d+", row[slot])]
            if len(result) != 3:
                raise ValueError("Check interval")
            return [x / (100.0 if i == 1 else 1.0) for x in result]

        a, b = rows[auc], rows[peak]
        if "auc" not in a[0].lower() or "cmax" not in ("".join(b[:2])).lower().replace(
            " ", ""
        ):
            raise ValueError("Wrong endpoint")
        out[k] = {
            "n": n,
            "agent": agent,
            "peak": number(b[col]),
            "auc": number(a[col - 1 if i == 2 else col]),
            "peak_ratio": region(b, ratio),
            "auc_ratio": region(a, ratio),
        }
    return out
