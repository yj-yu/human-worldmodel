"""Only the optical chair-transfer channels from COMFI and LG-MIAR.

See CHAIR.md for public data, licences, coordinates and release-specific
details. Inputs may be the two unmodified ZIPs or the selected member cache.
"""

from __future__ import annotations

import gzip
import io
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

import numpy as np

# SHA-256 of concatenated binary SHA-256 digests of the selected uncompressed
# records, in archive path order. No identity data are needed for matching.
STUDIES = {
    "comfi": (
        "mocap.zip",
        18,
        "e5dabfec88b4c81c3cf2179f23905cc034ef23ac89410970d45aa86d37aa31f7",
    ),
    "miar": (
        "LGMIAR.zip",
        12,
        "702d1f5a20976b41a375adfe0460f64ad4ce99bab8039810f39df58f9acc87ad",
    ),
}
RATE = {"comfi": 100, "miar": 200}


def selected(study, archive):
    if study == "miar":
        return sorted(n for n in archive.namelist() if n.endswith("_sit2stand.edf"))
    return sorted(
        n
        for n in archive.namelist()
        if n.startswith("mocap/raw/")
        and n.endswith("/SitToStand/joint_center_positions.csv")
    )


def records(directory, study):
    filename, count, digest = STUDIES[study]
    directory = Path(directory)
    if (directory / filename).is_file():
        with ZipFile(directory / filename) as z:
            blocks = [z.read(n) for n in selected(study, z)]
    else:
        pattern = "*_centers.csv.gz" if study == "comfi" else "LGMIAR*_sit2stand.edf.gz"
        blocks = [
            gzip.decompress(p.read_bytes()) for p in sorted(directory.glob(pattern))
        ]
    if len(blocks) != count:
        raise ValueError(
            f"{study} needs {count} supervised chair records, got {len(blocks)}"
        )
    if sha256(b"".join(sha256(b).digest() for b in blocks)).hexdigest() != digest:
        raise ValueError(f"Wrong {study} release or order")
    return blocks


def comfi(raw):
    """Bilateral anatomical joint centres and foot proxies, mm to m."""
    f = io.BytesIO(raw)
    labels = f.readline().decode("ascii").strip().split(",")
    parts = ["Hip", "Shoulder", "Ankle", "Heel", "Big_Toe"]
    selected_cols = [
        labels.index(f"{side}_{part}_{axis}[mm]")
        for part in parts
        for side in ("Right", "Left")
        for axis in "XYZ"
    ]
    a = np.loadtxt(f, delimiter=",", usecols=selected_cols)
    return a.reshape(-1, 5, 2, 3) * 0.001


def miar(raw):
    """Read only the named 200 Hz marker vectors. Return Z-up coordinates."""
    k = int(raw[252:256])
    offset = 256

    def fields(width, convert):
        nonlocal offset
        values = [
            convert(raw[i : i + width].strip())
            for i in range(offset, offset + k * width, width)
        ]
        offset += k * width
        return values

    labels = fields(16, bytes.decode)
    offset += k * 80
    units = fields(8, bytes.decode)
    pmin, pmax, dmin, dmax = (fields(8, float) for _ in range(4))
    offset += k * 80
    lengths = fields(8, int)
    offset += k * 32
    n = int(raw[236:244])
    if offset != int(raw[184:192]) or n <= 0 or float(raw[244:252]) != 1:
        raise ValueError("Unexpected EDF layout")
    samples = np.frombuffer(raw, offset=offset, dtype="<i2").reshape(n, sum(lengths))

    def channel(label):
        # The right clavicle Z channel has a shortened name in this release.
        i = labels.index("rightClavicl_z" if label == "rightClavicle_z" else label)
        if units[i] != "mm" or lengths[i] != 200 or dmax[i] <= dmin[i]:
            raise ValueError("Unexpected marker calibration")
        left = sum(lengths[:i])
        x = samples[:, left : left + lengths[i]].ravel().astype(float)
        x[(x == dmin[i]) | (x == dmax[i])] = np.nan
        return pmin[i] + (x - dmin[i]) * (pmax[i] - pmin[i]) / (dmax[i] - dmin[i])

    parts = ["GT", "Clavicle", "Malleolus", "Heel", "Toe"]
    a = np.stack(
        [
            channel(f"{side}{part}_{axis}")
            for part in parts
            for side in ("right", "left")
            for axis in "xzy"
        ],
        axis=1,
    )
    # Despite the EDF unit string, calibrated optical numbers such as
    # 0.267 for the heel-to-toe length are consistent with metres.
    return a.reshape(-1, 5, 2, 3)


def load(directory, study):
    out = []
    for b in records(directory, study):
        a = (miar if study == "miar" else comfi)(b)
        a[(np.abs(a).sum(axis=-1) < 1e-8) | ~np.isfinite(a).all(axis=-1)] = np.nan
        foot = np.nanmedian(np.linalg.norm(a[:, 3] - a[:, 4], axis=-1))
        if not 0.11 < foot < 0.38:
            raise ValueError(f"Check {study} foot scale")
        out.append(a)
    return out
