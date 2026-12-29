"""Verify the ds000114 derivatives and stream four IBC movement regions.

Only group values may be committed. Input and download paths must be outside
the checkout. The IBC regions are read from the pinned browser archive so a
second download of the 60 statistical maps isn't required.
"""

from __future__ import annotations

import base64
import csv
import gzip
import hashlib
import json
from pathlib import Path
import struct
from tempfile import NamedTemporaryFile
from urllib.request import urlopen
import zlib

import numpy as np

if __package__:
    from . import motor_transfer as tr
else:
    import motor_transfer as tr

HERE = Path(__file__).resolve().parent
ASSETS = tr.ibc.ROOT / "src/human_worldmodel/studio3d/assets"
MANIFEST = "f1fc9adf963326dc63c44f663eb3481fb842f45ecf3e1f731796a9a888fe6aeb"
ARCHIVE = "427326bdec6ba26664d1c9b3864021a09fd47433f70fdb47c06b6f9e6e9ffeb8"
EVENTS = "32d8e344b7156fcb275d20a50f7662b42cfce8451a85a6d7c92b5b8e946ebd0c"
EVENT_URL = "https://openneuro.org.s3.amazonaws.com/ds000114/task-fingerfootlips_events.tsv"
N = 184
TR = 2.5
COUNT = int(np.prod(tr.SHAPE))
CUES = ("Finger", "Foot", "Lips")
MOTION = ("trans_x", "trans_y", "trans_z", "rot_x", "rot_y", "rot_z")
FIELDS = ("brain_mask.nii.gz", "preproc_bold.nii.gz")


def pinned(path, digest):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError("Source changed: " + path.name)
    return raw.decode("utf-8")


def regions():
    lines = pinned(ASSETS / "hwm_motor_data.js", ARCHIVE).splitlines()
    meta = json.loads(lines[2].removeprefix("  grid:").removesuffix(","))
    blocks = json.loads(lines[4].removeprefix("  fields:").removesuffix(","))
    selected = []
    for task, block in zip(meta["tasks"][:4], blocks[1:5], strict=True):
        data = zlib.decompress(base64.b64decode(block, validate=True))
        n = task["count"]
        ids = np.frombuffer(data, dtype="<u4", count=n)
        z = np.frombuffer(data, dtype="<u2", count=n, offset=4 * n)
        selected.append(ids[z >= 200])
        if len(selected[-1]) != task["region"]:
            raise ValueError("Inconsistent IBC region size")
    return selected


def hashes():
    rows = csv.DictReader(pinned(HERE / "motor_time.tsv", MANIFEST).splitlines(), delimiter="\t")
    entries = {(r["unit"], r["visit"], r["field"]): r["sha256"] for r in rows}
    if set(entries) != {(f"sub-{i:02d}", v, k) for i in range(1, 11) for v in tr.VISITS for k in FIELDS}:
        raise ValueError("Incomplete BOLD manifest")
    return entries


def acquire(path, url, expected, download):
    if path.resolve().is_relative_to(tr.ibc.ROOT):
        raise ValueError("Use a source directory outside this repository")
    digest = hashlib.sha256()
    if not path.exists() and download:
        path.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=path.parent, delete=False) as f:
            temporary = Path(f.name)
            try:
                with urlopen(url, timeout=300) as src:
                    while block := src.read(1024 * 1024):
                        digest.update(block)
                        f.write(block)
                        if f.tell() > 400_000_000:
                            raise ValueError("Unexpected image size")
                if digest.hexdigest() != expected:
                    raise ValueError("Unexpected download for " + path.name)
                f.close()
                temporary.replace(path)
            finally:
                temporary.unlink(missing_ok=True)
    else:
        with path.open("rb") as f:
            while block := f.read(1024 * 1024):
                digest.update(block)
        if digest.hexdigest() != expected:
            raise ValueError("Unexpected bytes for " + path.name)
    return path


def get_run(folder, person, visit, pins, download):
    p = f"sub-{person:02d}"
    tag = p + "_" + visit
    key = f"fmriprep/ds000114-fmriprep/{p}/{visit}/func/{tag}_task-fingerfootlips_space-MNI152NLin2009cAsym_res-2_desc-"
    paths = [
        acquire(folder / (tag + suffix), tr.BUCKET + key + kind, pins[p, visit, kind], download)
        for kind, suffix in zip(FIELDS, ("_mask.nii.gz", ".nii.gz"), strict=True)
    ]
    motion = tr.paths(p, visit)["motion"]
    paths.append(
        acquire(folder / Path(motion).name, tr.BUCKET + motion, tr.sources()[p, visit, "motion"], download)
    )
    return paths


def design(folder, download=False):
    path = acquire(folder / "task-fingerfootlips_events.tsv", EVENT_URL, EVENTS, download)
    with path.open(encoding="ascii") as f:
        rows = list(csv.DictReader(f, delimiter="\t"))
    time = np.arange(N) * TR
    cues = np.zeros((N, len(CUES)))
    for row in rows:
        first = float(row["onset"])
        past = first + float(row["duration"])
        cues[(time >= first) & (time < past), CUES.index(row["trial_type"])] = float(row["weight"])
    return cues


def check_header(raw, series, frames=N, seconds=TR):
    """Check acquisition timing and the pinned spatial grid, including per-run scaling."""
    interval = float(np.float32(seconds))
    if len(raw) != 352:
        raise ValueError("Incomplete NIfTI header")
    for off, fmt, expected in [
        (0, "i", (348,)),
        (40, "8h", (4 if series else 3, *tr.SHAPE, frames if series else 1, 1, 1, 1)),
        (70, "2h", (4, 16) if series else (2, 8)),
        (76, "5f", (1, 2, 2, 2, interval if series else 0)),
        (108, "f", (352,)),
        (252, "2h", (4, 4)),
        (280, "12f", (2, 0, 0, tr.ORIGIN[0], 0, 2, 0, tr.ORIGIN[1], 0, 0, 2, tr.ORIGIN[2])),
        (344, "4s", (b"n+1\0",)),
    ]:
        if struct.unpack_from("<" + fmt, raw, off) != expected:
            raise ValueError("Unexpected functional scan grid")
    scale, intercept = struct.unpack_from("<2f", raw, 112)
    if (
        not np.isfinite([scale, intercept]).all()
        or scale <= 0
        or (not series and (scale, intercept) != (1, 0))
    ):
        raise ValueError("Unexpected NIfTI scaling")
    return scale, intercept


def corners(xyz, mask):
    """Exactly aligned samples don't depend on zero-weight corners."""
    base = np.floor(xyz).astype(int)
    frac = xyz - base
    hits = []
    weights = []
    for corner in np.ndindex(2, 2, 2):
        v = np.array(corner)[:, None]
        hits.append(np.ravel_multi_index((base + v)[::-1], tr.SHAPE[::-1]))
        weights.append(np.prod(np.where(v, frac, 1 - frac), axis=0))
    ix, w = np.array(hits), np.array(weights)
    valid = np.all((w == 0) | mask.ravel()[ix], axis=0)
    return ix, w, valid


def extract(mask_path, series_path, groups, *, frames=N, seconds=TR):
    with gzip.open(mask_path, "rb") as f:
        check_header(f.read(352), False)
        mask = np.frombuffer(f.read(COUNT + 1), dtype=np.uint8)
    if mask.size != COUNT or mask.max() != 1:
        raise ValueError("Expected a binary mask on the functional grid")
    xyz = tr.locator(np.concatenate(groups))
    indices, weights, keep = corners(xyz, mask.astype(bool))
    curves = np.empty((frames, len(keep)), dtype=float)
    with gzip.open(series_path, "rb") as f:
        scale, intercept = check_header(f.read(352), True, frames, seconds)
        for i in range(frames):
            raw = f.read(2 * COUNT)
            if len(raw) != 2 * COUNT:
                raise ValueError("Incomplete time series")
            volume = np.frombuffer(raw, dtype="<i2")
            curves[i] = np.sum(volume[indices] * weights, axis=0) * scale + intercept
        if f.read(1):
            raise ValueError("Unexpected extra NIfTI data")
    curves[:, ~keep] = np.nan
    return curves


def confounds(path, frames=N):
    with path.open(encoding="ascii") as f:
        records = list(csv.DictReader(f, delimiter="\t"))
    if len(records) != frames:
        raise ValueError("Confounds and image length differ")

    def cols(names):
        return np.array([[float(row[k]) for k in names] for row in records])

    cos = cols(sorted(k for k in records[0] if k.startswith("cosine")))
    rigid = cols(MOTION)
    fd = np.array([float(row["framewise_displacement"].replace("n/a", "nan")) for row in records])
    nonsteady = cols(sorted(k for k in records[0] if k.startswith("non_steady_state_outlier"))).any(axis=1)
    if not np.isfinite(cos).all() or not np.isfinite(rigid).all():
        raise ValueError("Nonfinite nuisance series")
    keep = ~(nonsteady | (np.isfinite(fd) & (fd > 0.5)))
    return keep, cos, rigid
