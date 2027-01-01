"""Verify empirical fed profiles before evaluating frozen estimators.

Coordinates in the original FDA review rasters, zero-based with pixel
centres at integers. Nominal hours from trial registries. Only distinct
symbols through 24 hours, without imputing occluded history. No scans or
individual data are redistributed. See EXPOSURE_FORMULATIONS.md.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from . import exposure_fed_inputs as ed
from .source_index import DOCUMENTS

H = (0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12, 24)
# PDF, file page, object, width, height, origin x / px per h,
# zero y / px per nmol per litre.
FIGURES = {
    48: ("208658", 12, 1349, 832, 133.85, 16.08, 661.5, 1.209),
    56: ("208658", 14, 1667, 2156, 397.25, 12.28, 970.5, 2.315),
    58: ("206073", 18, 1224, 1584, 298.3, 9.95, 1041.0, 0.349),
    96: ("212614", 22, 1117, 711, 108.0, 13.86, 559.5, 1.054),
    108: ("212614", 25, 1127, 700, 109.15, 13.96, 536.0, 2.59),
}


@dataclass(frozen=True)
class Arm:
    trial: str
    registry: str
    mg: int
    obj: int
    marker: str
    t: tuple
    x: tuple
    y: tuple

    def read(self, shift=(0, 0, 0, 0)):
        if len(shift) != 4 or not np.isfinite(shift).all() or max(map(abs, shift)) > 5:
            raise ValueError("Reading displacement")
        *_, y0, slope = FIGURES[self.obj]
        out = {}
        for h, y in zip(self.t, self.y, strict=True):
            dy = (
                shift[(1, 2, 4).index(h)]
                if h in (1, 2, 4)
                else shift[3]
                if h > 4
                else 0
            )
            out[h] = (y0 - y - dy) * ed.c.m.NM / slope
        if min(out.values()) <= 0 or len(out) != len(self.t):
            raise ValueError("Invalid reading")
        return out

    def check_clock(self):
        *_, x0, slope, _, _ = FIGURES[self.obj]
        if not (
            len(self.x) == len(self.t) == len(self.y) and np.all(np.diff(self.t) > 0)
        ):
            raise ValueError("Invalid marker count or ordering")
        for x, h in zip(self.x, self.t, strict=True):
            delta = abs((x - x0) / slope - h)
            limit = 0.06 if h in (1, 2, 4) else 0.12
            if not delta <= limit:
                raise ValueError(f"Check registered time {self.trial} {h}")


ARMS = {
    # In these two panels the dark series is the reference. The fixed
    # formulations lack distinct open two-hour symbols.
    "xr25": Arm(
        "1276.15",
        "NCT02230995",
        25,
        48,
        "black",
        H,
        (
            141.75,
            150,
            158,
            166.25,
            172.75,
            182,
            198,
            214,
            230,
            246,
            262,
            294.25,
            327,
            519.75,
        ),
        (
            569.62,
            251.5,
            87,
            73.38,
            73.75,
            94.12,
            116,
            168.12,
            232.38,
            309,
            357,
            425.88,
            486.12,
            610.38,
        ),
    ),
    "xr10": Arm(
        "1276.28",
        "NCT02266472",
        10,
        56,
        "black",
        H,
        (
            403.25,
            409.5,
            415,
            422,
            427.5,
            434,
            446.25,
            458.5,
            471,
            483,
            495.25,
            520,
            544.5,
            691.75,
        ),
        (
            881,
            722,
            572.25,
            518.5,
            516.75,
            512,
            523.5,
            560.5,
            621.62,
            684.88,
            727.88,
            786.25,
            833.5,
            931,
        ),
    ),
    "lina": Arm(
        "1275.3",
        "NCT01189201",
        25,
        58,
        "red",
        ed.T,
        (302, 305, 308, 313, 318, 323, 328, 338, 358, 378, 398, 418, 537.5),
        (1024, 960, 929, 895, 883, 875, 870, 875, 918, 947, 971, 988, 1025),
    ),
    # For 1361 the dark series is the fixed combination, not the reference.
    "three25T": Arm(
        "1361.3",
        "NCT03259490",
        25,
        96,
        "black",
        H,
        (
            114.75,
            121.75,
            129.5,
            135.75,
            143,
            149,
            163.5,
            178,
            191,
            205.5,
            218.5,
            246.25,
            273.75,
            440.75,
        ),
        (
            515.12,
            294.38,
            134.12,
            85.5,
            72.62,
            73.62,
            82.62,
            116.75,
            145.75,
            211.62,
            261.62,
            323.38,
            386.62,
            509.88,
        ),
    ),
    "three25R": Arm(
        "1361.3",
        "NCT03259490",
        25,
        96,
        "open",
        H,
        (
            114.75,
            121.25,
            129.25,
            135.75,
            142.5,
            149,
            163.5,
            177.75,
            191,
            205.75,
            218.75,
            246.25,
            273.75,
            440.75,
        ),
        (
            470.25,
            333.5,
            273.12,
            210.12,
            161.38,
            126,
            118.12,
            131.25,
            158.75,
            231.12,
            270.5,
            337.5,
            396.62,
            513.38,
        ),
    ),
    "three10T": Arm(
        "1361.11",
        "NCT03629054",
        10,
        108,
        "black",
        H,
        (
            116,
            122.75,
            130.75,
            137.5,
            143.75,
            150.5,
            165,
            179.5,
            192.75,
            207.25,
            220.5,
            248.25,
            276,
            444,
        ),
        (
            432.12,
            301.75,
            141.75,
            103,
            104.12,
            107,
            108.12,
            132.38,
            159.5,
            222.5,
            264.25,
            319.25,
            370.25,
            486.62,
        ),
    ),
    # The 4 h open marker is occluded. Earlier analysis only.
    "three10R": Arm(
        "1361.11",
        "NCT03629054",
        10,
        108,
        "open",
        tuple(t for t in H if t != 4),
        (
            116.25,
            122.75,
            130.5,
            137.25,
            143.75,
            150.5,
            178.25,
            192.75,
            207.75,
            221,
            248.25,
            276,
            444,
        ),
        (
            389.25,
            92,
            110.88,
            73.25,
            73.38,
            74.62,
            148,
            183.75,
            231.88,
            272,
            331.38,
            381,
            489.88,
        ),
    ),
}


def resource(nda):
    url, sha = DOCUMENTS["FDA-" + nda]
    return url.rsplit("/", 1)[1], "https://" + url, sha


def fetch(folder):
    ed.fetch_pdfs(
        folder, (resource(k) for k in sorted({a[0] for a in FIGURES.values()}))
    )


def visible(image, arm, x, y):
    i, j = round(y), round(x)
    tile = image[i - 8 : i + 9, j - 8 : j + 9, :]
    if arm.marker == "red":
        return (tile[4:13, 5:12, 0] - tile[4:13, 5:12, 1] > 79).sum() >= 56
    grey = tile.mean(axis=2)
    a, b = np.indices(grey.shape)
    rad = np.hypot(a + i - 8 - y, b + j - 8 - x)
    if arm.marker == "black":
        return np.mean(grey[rad <= 2]) < 70
    if arm.marker != "open":
        raise ValueError("Unknown symbol")
    # Lower arc still visible when the black point overlaps the upper arc.
    r = 4.18 if arm.obj == 96 else 2.83
    z = np.maximum(grey, 80)

    def ring(d):
        return np.average(z, weights=np.exp(-0.5 * ((rad - d) / 0.68) ** 2))

    return (ring(r + 1.6) + ring(r - 2)) / 2 - ring(r) > 18


def verify(folder):
    for obj, (nda, page, w, h, *_) in FIGURES.items():
        filename, _, digest = resource(nda)
        image = ed.figure(folder / filename, digest, page, obj, w, h)
        for arm in ARMS.values():
            if arm.obj != obj:
                continue
            arm.check_clock()
            for t, x, y in zip(arm.t, arm.x, arm.y, strict=True):
                if not visible(image, arm, x, y):
                    raise ValueError(
                        f"Marker mismatch on {arm.trial}, {t} h, {arm.marker}"
                    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--fetch", action="store_true")
    a = p.parse_args()
    if a.fetch:
        fetch(a.folder)
    verify(a.folder)
    for k, arm in ARMS.items():
        v = arm.read()
        print(
            k,
            arm.registry,
            arm.marker,
            len(v),
            [round(v[t], 2) for t in (1, 2, 4) if t in v],
            round(max(v.values()), 2),
        )
