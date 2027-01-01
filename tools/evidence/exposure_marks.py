"""Manual graph readings in original PDF image pixels. No source art.

Use the filled reference marks in the main plot where distinguishable.
Cross-check times and the semi-log insets. If a white test mark or error
bar obscures the reference, omit it or use the inset where visible.
Sensitivity curves use the midpoint of test and reference, using the
visible test mark as a proxy for the pair at unresolved positions.
Coordinates count from zero at the top left. Ranges in this module are
reading perturbations, never a study standard error.
"""

from __future__ import annotations

import numpy as np

from .exposure_combination import MEXICO, STUDIES
from .exposure_outcomes import checked

CLOCK1 = [
    0.33,
    0.67,
    1,
    1.33,
    1.67,
    2.0,
    2.33,
    2.67,
    3,
    3.33,
    3.67,
    4,
    4.5,
    5,
    6,
    8,
    12,
    24,
    48,
    72,
]
CLOCK2 = [
    0.25,
    0.5,
    0.75,
    1,
    1.25,
    1.5,
    1.75,
    2,
    2.5,
    3,
    3.5,
    4,
    4.5,
    5,
    6,
    8,
    10,
    12,
    16,
    24,
    36,
    48,
]
AXES = [
    (127.0, 18.99, 834.55, 1.0905),
    (421.0, 55.91, 2158.3, 15.57),
    (3684.0, 55.87, 2198.0, 7.36),
    (421.0, 55.91, 4642.1, 7.38),
    (3684.0, 55.87, 4642.1, 7.38),
]

BLACK = [
    [
        None,
        738,
        685,
        612,
        546,
        468,
        386,
        365,
        362,
        359,
        None,
        None,
        385,
        419,
        487,
        597,
        702,
        None,
        None,
        None,
    ],
    [
        None,
        2093,
        1990,
        1898,
        None,
        None,
        1661,
        1559,
        1455,
        1383,
        1325,
        None,
        1297,
        None,
        1374,
        None,
        None,
        None,
        None,
        None,
        None,
        None,
    ],
    [
        None,
        2157,
        2093,
        1955,
        None,
        None,
        1816,
        1734,
        1538,
        1382,
        None,
        None,
        1123,
        1085,
        1139,
        1422,
        1631,
        1764,
        1934,
        None,
        None,
        None,
    ],
    [
        None,
        4563,
        4436,
        None,
        4178,
        None,
        3954,
        3870,
        3690,
        3564,
        3510,
        None,
        None,
        3537,
        3661,
        3850,
        4057,
        4202,
        4375,
        None,
        None,
        None,
    ],
    [
        None,
        4577,
        4474,
        4431,
        None,
        None,
        None,
        3978,
        3693,
        3594,
        3478,
        3462,
        None,
        3538,
        3718,
        3950,
        4133,
        4273,
        None,
        None,
        None,
        None,
    ],
]
WHITE = [
    [
        809,
        749,
        692,
        620,
        510,
        394,
        328,
        310,
        323,
        323,
        349,
        355,
        396,
        409,
        505,
        592,
        709,
        798,
        828,
        834,
    ],
    [
        2158,
        2117,
        2018,
        1936,
        1862,
        1775,
        1689,
        1636,
        1542,
        1439,
        1352,
        1299,
        1271,
        1291,
        1357,
        1559,
        1718,
        1821,
        1958,
        2075,
        2141,
        2158,
    ],
    [
        2200,
        2133,
        2014,
        1920,
        1825,
        1751,
        1689,
        1632,
        1468,
        1361,
        1246,
        1168,
        1163,
        1172,
        1217,
        1489,
        1677,
        1800,
        1960,
        2092,
        2154,
        2183,
    ],
    [
        4638,
        4585,
        4478,
        4313,
        4147,
        3999,
        3854,
        3764,
        3590,
        3537,
        3479,
        3503,
        3517,
        3561,
        3632,
        3883,
        4089,
        4225,
        4394,
        4539,
        4609,
        4629,
    ],
    [
        4638,
        4606,
        4535,
        4453,
        4329,
        4226,
        4127,
        4032,
        3826,
        3689,
        3582,
        3520,
        3492,
        3508,
        3619,
        3867,
        4107,
        4243,
        4412,
        4540,
        4606,
        4627,
    ],
]
INSETS = [
    (765.85, 8.545, 379.4, 93.27),
    (1676, 28.05, 1327, 352.0),
    (4937, 28.05, 1472, 349.5),
    (1676, 28.05, 3966, 372.5),
    (4937, 28.05, 3970, 374.4),
]

# Override small and late values using visible log marks. At the last
# fasted point the means shown lie below the single-sample assay limit.
# Keep small group means on the linear scale, excluding from log errors.
LOG_REF = [
    {0.33: 245, 72: 419},
    {0.25: 1628, 0.5: 1102, 0.75: 962, 36: 1295, 48: 1663},
    {0.5: 1213, 0.75: 1065},
    {0.25: 4081, 0.5: 3582, 0.75: 3429, 36: 3705},
    {0.25: 4032, 0.5: 3619, 0.75: 3459, 24: 3557, 36: 3736, 48: 3888},
]
LOG_TEST = [
    {48: 307, 72: 406},
    {0.5: 1172, 0.75: 990, 36: 1328, 48: 1641},
    {0.25: 1663, 0.5: 1134, 0.75: 983, 36: 1196, 48: 1335},
    {0.25: 4101, 0.5: 3640, 0.75: 3467, 36: 3721, 48: 3869},
    {0.25: 4102, 0.5: 3710, 0.75: 3537, 24: 3542, 36: 3719, 48: 3872},
]


def decode(i):
    clock = CLOCK1 if not i else CLOCK2
    _, _, y0, scale = AXES[i]
    _, _, zero, decade = INSETS[i]
    out = []
    for h, ref, test in zip(clock, BLACK[i], WHITE[i], strict=True):

        def read(y, log, h=h):
            if h in log:
                value = 10 ** ((zero - log[h]) / decade)
                return value, value * np.expm1(
                    np.log(10.0) * (2.0 if i == 0 else 6.0) / decade
                )
            if y is None:
                return None, None
            return max(0.0, (y0 - y) / scale), (4.0 if not i else 14.0) / scale

        r, u = read(ref, LOG_REF[i])
        t, _ = read(test, LOG_TEST[i])
        # Unresolved 0.25 h test mark in panel A.
        avg = (r + t) / 2 if r is not None else t
        if i == 1 and h == 0.25:
            avg = r
        out.append((h, r, u, avg, t))
    return np.array(out, dtype=float)


def verify(folder):
    """Check the PDF identity and panel registration at the recorded readings."""
    import pymupdf

    for k, page, indices in (("fh25.pdf", 4, [0]), ("fhfed.pdf", 6, [1, 2, 3, 4])):
        with pymupdf.open(checked(folder / k, MEXICO[k][1])) as pdf:
            images = []
            for item in pdf[page].get_images():
                pix = pymupdf.Pixmap(pdf, item[0])
                images.append(
                    np.frombuffer(pix.samples, np.uint8)
                    .reshape(pix.height, pix.width, pix.n)[:, :, 0]
                    .copy()
                )
        pixels = np.vstack(images)
        if pixels.shape != ((934, 1568) if page == 4 else (4904, 6548)):
            raise ValueError("Changed plot grid")
        for i in indices:
            x0, dx, *_ = AXES[i]
            for h, y in zip(CLOCK1 if not i else CLOCK2, BLACK[i], strict=True):
                if y is not None:
                    x = round(x0 + dx * h)
                    r = 4 if page == 4 else 12
                    if (
                        np.mean(pixels[y - r : y + r + 1, x - r : x + r + 1] < 128)
                        < 0.36
                    ):
                        raise ValueError(("Check reference marker", STUDIES[i], h))
