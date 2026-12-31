"""Approximate marker centers from the six Dublin panels, in source JPEG pixels.

Merlo, Nolan, Branigan, Holton, Fitzgibbon & Horner (2026), Exp Physiol,
doi:10.1113/EP093894. Adapted under https://creativecommons.org/licenses/by/4.0/
Digitization, unit conversion and contrasts by this project. See MEAL_RIDE_PLAN.md.

Extract PDF pages 7 and 25 using pdfimages -j. Zero-based rows from the top.
Each record holds the instrument, times, zero, pixels per mmol/L, exercise
and rest y coordinates. Exercise is RED in Fig 2 and BLUE in Fig A2.
Half pixels record midpoint choices and should not be read as precision.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

SOURCE = "https://pmc-oa-opendata.s3.amazonaws.com/PMC13830226.1/PMC13830226.1.pdf"
HASH = {
    "pdf": "a5278571957ea0642c279708a14809b596f5d22eb2ffa61df1924e29a1819754",
    "figure_2": "d94bcac64d39f3c7d0c7f4e6184416798399ae7f9194d3b7af17bca6afb04fcd",
    "figure_A2": "81106916f11fb84267aa74573915825621bb87e1d796e4e2b2a8624c835d42f8",
}
MG = 18.0156
# x at 0 and 120 min. The six panels in publication order.
AXES = {
    "C": (107, 886),
    "G": (1172, 1951),
    "C1": (179, 961),
    "C2": (1105, 1885),
    "G1": (206, 986),
    "G2": (1151, 1961),
}
# Tables 1 & A5. Signed area in mmol min/L and change at 60 min in mmol/L.
PRINTED = {
    "C": (-46.1, -1.5),
    "G": (-3.5, -0.9),
    "C1": (-48.8, -1.5),
    "C2": (-43.4, -1.8),
    "G1": (-14.4, -1.5),
    "G2": (7.4, -0.1),
}
cap = [0, 10, 20, 30, 35, 40, 45, 50, 55, 60, 70, 80, 90, 100, 110, 120]
cgm = list(range(0, 121, 5))
_ROWS = [
    (
        "C",
        cap,
        388,
        52,
        [
            388,
            295,
            243,
            270,
            324,
            385,
            436,
            444,
            443,
            439,
            402.5,
            379,
            365,
            368.5,
            381,
            397,
        ],
        [
            388,
            279,
            251,
            276,
            318.5,
            309,
            337,
            347,
            368,
            361,
            375.5,
            387.5,
            376,
            390.5,
            386,
            387,
        ],
    ),
    (
        "G",
        cgm,
        387.5,
        52,
        [
            387.5,
            387.5,
            363,
            319,
            279.5,
            251.5,
            242,
            242,
            255,
            299.5,
            367,
            404,
            429,
            459,
            455,
            435.5,
            414.5,
            395,
            381.5,
            385,
            385.5,
            386,
            390.5,
            394,
            402,
        ],
        [
            387.5,
            391,
            353,
            309,
            262.5,
            244.5,
            241,
            267,
            291,
            316,
            338.5,
            367,
            382,
            393.5,
            401.5,
            407.5,
            407,
            410,
            414.5,
            415,
            411.5,
            406.5,
            411.5,
            409,
            411,
        ],
    ),
    (
        "C1",
        cap,
        441.5,
        54.7,
        [
            441.5,
            339.5,
            282,
            319,
            369,
            430,
            475,
            478,
            498,
            484.5,
            455,
            424.5,
            406,
            421,
            434,
            444,
        ],
        [
            441.5,
            318.5,
            293,
            314,
            333.5,
            342,
            374,
            390,
            379.5,
            406.5,
            413,
            439,
            438.5,
            435,
            434.5,
            435,
        ],
    ),
    (
        "C2",
        cap,
        453.5,
        54.9,
        [
            453.5,
            362,
            309,
            335.5,
            397.5,
            451,
            512.5,
            518,
            504,
            500.5,
            486.5,
            450,
            434,
            441.5,
            451.5,
            475,
        ],
        [
            453.5,
            346,
            315,
            345,
            384,
            387,
            413,
            419.5,
            445,
            431.5,
            455.5,
            454,
            431,
            464.5,
            457,
            456.5,
        ],
    ),
    (
        "G1",
        cgm,
        1336,
        54.75,
        [
            1336,
            1334.5,
            1304,
            1259,
            1230.5,
            1196,
            1179,
            1188.5,
            1202,
            1241,
            1312,
            1331.5,
            1365.5,
            1401,
            1400,
            1381,
            1365,
            1339.5,
            1329,
            1320,
            1321,
            1325,
            1330,
            1337.5,
            1344,
        ],
        [
            1336,
            1340,
            1298,
            1246,
            1206,
            1184,
            1182,
            1196,
            1209,
            1237,
            1258,
            1296,
            1312,
            1328.5,
            1338,
            1350,
            1354,
            1356,
            1364.5,
            1362.5,
            1358,
            1349,
            1350,
            1351,
            1355,
        ],
    ),
    (
        "G2",
        cgm,
        1326.5,
        56.8,
        [
            1326.5,
            1328.5,
            1306.5,
            1254.5,
            1199,
            1173,
            1171,
            1160,
            1175,
            1224,
            1299.5,
            1366.5,
            1385,
            1414,
            1404.5,
            1383.5,
            1355,
            1338.5,
            1322.5,
            1337,
            1335,
            1332.5,
            1338,
            1339,
            1349,
        ],
        [
            1326.5,
            1330,
            1294,
            1250,
            1189,
            1172,
            1170,
            1210.5,
            1246,
            1274.5,
            1300,
            1323,
            1339,
            1344,
            1353,
            1356,
            1354,
            1358,
            1361,
            1362,
            1360,
            1358,
            1364.5,
            1356,
            1355,
        ],
    ),
]


@dataclass(frozen=True)
class Panel:
    name: str
    time: np.ndarray
    zero: float
    scale: float
    pixels: np.ndarray

    def __post_init__(self):
        if (
            self.pixels.shape != (2, len(self.time))
            or not np.all(self.pixels[:, 0] == self.zero)
            or not np.isfinite(self.pixels).all()
            or not np.all(np.diff(self.time) > 0)
            or self.time[0] != 0
            or self.time[-1] != 120
            or self.scale <= 0
        ):
            raise ValueError("Invalid panel")

    @property
    def arms(self):
        return (self.zero - self.pixels) / self.scale

    @property
    def delta(self):
        return MG * (self.arms[0] - self.arms[1])

    def check(self):
        y = self.delta / MG
        a, b = PRINTED[self.name]
        i = np.flatnonzero(self.time == 60).item()
        duration = np.diff(self.time)
        area = (y[1:] + y[:-1]) @ duration / 2
        return {
            "area": area,
            "printed_area": a,
            "area_difference": area - a,
            "at_60": y[i],
            "printed_60": b,
            "difference_60": y[i] - b,
        }


PANELS = {
    k: Panel(k, np.array(t), zero, scale, np.array([ex, rest], float))
    for k, t, zero, scale, ex, rest in _ROWS
}


def audit():
    out = {
        "hashes": HASH,
        "units": "mmol/L and mmol min/L",
        "comparison": {k: v.check() for k, v in PANELS.items()},
    }
    for key in ("C", "G"):
        v = PANELS[key]
        diff = v.arms - 0.5 * (PANELS[key + "1"].arms + PANELS[key + "2"].arms)
        p, q = np.unravel_index(np.argmax(np.abs(diff)), diff.shape)
        out[key] = {
            "mean_abs_pool_minus_repeats": np.mean(np.abs(diff)),
            "peak_signed_discrepancy": diff[p, q],
            "arm": ("exercise", "rest")[p],
            "minute": int(v.time[q]),
        }
    return out
