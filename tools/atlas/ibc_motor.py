"""Rebuild the group display and test across participants from IBC Z maps.

See MOTOR.md for the exact CC0 release and MOTOR_PLAN.md for the scoring
rule. Keep all input images outside the checkout.
"""

from __future__ import annotations

import argparse
import base64
import csv
import gzip
import hashlib
import json
from pathlib import Path
import struct
import zlib
from urllib.request import urlopen

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
TASKS = ("left_hand", "right_hand", "left_foot", "right_foot", "tongue")
METHODS = ("peak", "region", "full")
SHAPE = (105, 126, 91)
ORIGIN = (-78, -112, -50)
SPACING = 1.5
MANIFEST = "455c0d811016c1b3bb8d82aca10d0b7206ae93e52a42b1b7c72893a5aa74cf6b"
PUBLIC = "https://neurovault.org/media/images/2138/"
THRESHOLD = 2.0


def sources():
    raw = (HERE / "ibc_maps.tsv").read_text(encoding="ascii")
    if hashlib.sha256(raw.encode("ascii")).hexdigest() != MANIFEST:
        raise ValueError("Expected the pinned IBC contrast manifest")
    rows = list(csv.DictReader(raw.splitlines(), delimiter="\t"))
    if len({r["image"] for r in rows}) != 60 or [r["contrast"] for r in rows] != list(TASKS) * 12:
        raise ValueError("Expected five distinct maps for each of twelve people")
    return rows


def read_volume(blob):
    """Read only this release's fixed, unscaled RAS-flipped NIfTI-1 grid."""
    raw = gzip.decompress(blob)

    def check(offset, fmt, expected):
        if struct.unpack_from("<" + fmt, raw, offset) != expected:
            raise ValueError("Unexpected IBC image header")

    check(0, "i", (348,))
    check(40, "8h", (3, *SHAPE, 1, 1, 1, 1))
    check(70, "2h", (64, 64))
    check(76, "4f", (-1, SPACING, SPACING, SPACING))
    check(108, "3f", (352, 1, 0))
    check(252, "2h", (0, 2))
    check(280, "12f", (-SPACING, 0, 0, -ORIGIN[0], 0, SPACING, 0, ORIGIN[1], 0, 0, SPACING, ORIGIN[2]))
    check(344, "4s", (b"n+1\0",))
    data = np.frombuffer(raw, dtype="<f8", offset=352).reshape(SHAPE[::-1])[:, :, ::-1]
    if not np.isfinite(data).all():
        raise ValueError("Non-finite Z score")
    return data


def load(folder, download=False):
    folder = folder.resolve()
    if folder.is_relative_to(ROOT):
        raise ValueError("Use a source directory outside this repository")
    data = np.empty((12, 5, *SHAPE[::-1]), dtype=np.float64)
    if download:
        folder.mkdir(parents=True, exist_ok=True)
    for n, row in enumerate(sources()):
        path = folder / (row["image"] + ".nii.gz")
        local = path.exists()
        if download and not local:
            with urlopen(PUBLIC + row["filename"], timeout=120) as res:
                raw = res.read(10_000_000)
        else:
            raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != row["sha256"]:
            raise ValueError("Unexpected bytes for image " + row["image"])
        if not local:
            with path.open("xb") as f:
                f.write(raw)
        p, t = divmod(n, len(TASKS))
        data[p, t] = read_volume(raw)
        if t and not np.array_equal(data[p, t] != 0, data[p, 0] != 0):
            raise ValueError("Available region differs between conditions")
    return data


def training(data, people):
    """Build support from training maps only. Input is [participant,task,z,y,x]."""
    shape = data.shape
    support = np.ones(shape[2:], dtype=bool)
    for p in people:
        support &= np.all(data[p] != 0, axis=0)
    indices = np.flatnonzero(support)
    if not len(indices):
        raise ValueError("Empty training mask")
    bank = np.empty((shape[1], len(indices)))
    values = np.empty((len(people), len(indices)))
    for t in range(shape[1]):
        for i, p in enumerate(people):
            values[i] = data[p, t].ravel()[indices]
        bank[t] = np.median(values, axis=0, overwrite_input=True)
    return indices, bank


def correlation(q, b):
    def unit(x):
        v = x - x.mean(axis=1, keepdims=True)
        norm = np.linalg.norm(v, axis=1, keepdims=True)
        return v / np.where(norm == 0, 1, norm)

    return unit(q) @ unit(b).T


def selections(bank):
    return [np.array([np.argmax(x)]) for x in bank], [np.flatnonzero(x >= THRESHOLD) for x in bank]


def score(queries, bank, selections):
    result = {}
    for k, rows in zip(METHODS[:2], selections, strict=True):
        result[k] = np.column_stack(
            [queries[:, ix].mean(axis=1) if len(ix) else np.zeros(len(queries)) for ix in rows]
        )
    result["full"] = correlation(queries, bank)
    return result


def decide(scores):
    # Map ties to an extra column. Each query is decoded independently.
    maxima = scores == scores.max(axis=1, keepdims=True)
    return np.where(maxima.sum(axis=1) == 1, np.argmax(scores, axis=1), scores.shape[1])


def evaluate(data):
    n, m = data.shape[:2]
    conditions = ("original", "reflected")
    confusion = {c: {k: np.zeros((m, m + 1), dtype=int) for k in METHODS} for c in conditions}
    coverage = {c: {k: np.zeros((m, 2), dtype=int) for k in METHODS} for c in conditions}
    paired = {key: np.zeros(3, dtype=int) for key in ("region_peak", "full_region")}
    sizes = []
    for held in range(n):
        support, bank = training(data, [p for p in range(n) if p != held])
        chosen = selections(bank)
        sizes.append([len(support), *[len(block) for block in chosen[1]]])
        for c, image in zip(conditions, (data[held], data[held, ..., ::-1]), strict=True):
            q = image.reshape(m, -1)[:, support]
            scores = score(q, bank, chosen)
            hits = {}
            for k, matrix in scores.items():
                y = decide(matrix)
                confusion[c][k][np.arange(m), y] += 1
                hits[k] = np.count_nonzero(y == np.arange(m))
            # Each held-out person has the same mask in all five queries.
            available = q[0] != 0
            for k, rows in zip(METHODS[:2], chosen, strict=True):
                for i, ix in enumerate(rows):
                    coverage[c][k][i] += (np.count_nonzero(available[ix]), len(ix))
            coverage[c]["full"][:] += (np.count_nonzero(available), len(available))
            if c == "original":
                for key in paired:
                    a, b = key.split("_")
                    paired[key][1 - int(np.sign(hits[a] - hits[b]))] += 1
    return {
        "participants": n,
        "labels": list(TASKS),
        "minimumMedian": THRESHOLD,
        "confusion": {c: {k: v.tolist() for k, v in row.items()} for c, row in confusion.items()},
        "coverage": {c: {k: v.tolist() for k, v in row.items()} for c, row in coverage.items()},
        "selectionRange": np.stack([np.min(sizes, axis=0), np.max(sizes, axis=0)], axis=1).tolist(),
        "winsTiesLosses": {k: v.tolist() for k, v in paired.items()},
    }


def display(data):
    """Pack native cells on common support. No participant image is serialized."""
    coverage = np.count_nonzero(data[:, 0] != 0, axis=0).astype(np.uint8)
    common = np.flatnonzero(coverage == len(data))
    minimum = 100
    chunks = []

    def push(raw):
        chunks.append(base64.b64encode(zlib.compress(raw, 9)).decode("ascii"))

    # Two coverage counts per byte, including cells outside the intersection.
    counts = coverage.ravel()
    push((counts[::2] | counts[1::2] << 4).tobytes())
    meta = []
    union = set()
    for t, label in enumerate(TASKS):
        values = data[:, t].reshape(len(data), -1)[:, common]
        medians = np.median(values, axis=0)
        keep = medians >= minimum / 100
        indices = common[keep]
        rows = values[:, keep]
        medians = medians[keep]
        peak = np.argmax(medians)
        # Round down to a hundredth to keep the exact 0.25-spaced display
        # boundaries. The peak is located before quantization.
        z = np.floor(medians * 100)
        if np.max(z) > 65535:
            raise ValueError("Z value cannot be encoded")
        counts = np.count_nonzero(rows >= THRESHOLD, axis=0).astype(np.uint8)
        positive = np.count_nonzero(rows > 0, axis=0).astype(np.uint8)
        agreement = (positive | (counts << 4)).tobytes()
        packed = indices.astype("<u4").tobytes() + z.astype("<u2").tobytes() + agreement
        push(packed)
        selector = medians >= THRESHOLD
        union.update(indices[selector].tolist())
        coord = np.unravel_index(indices[peak], coverage.shape)[::-1]
        meta.append(
            {
                "id": label,
                "count": len(indices),
                "region": int(selector.sum()),
                "peak": int(indices[peak]),
                "peakMM": [float(x) for x in np.array(coord) * SPACING + ORIGIN],
                "median": round(float(medians[peak]), 5),
            }
        )
    return {
        "shape": list(SHAPE),
        "origin": list(ORIGIN),
        "spacing": SPACING,
        "participants": len(data),
        "support": len(common),
        "minimum": minimum,
        "union": len(union),
        "tasks": meta,
    }, chunks


def group_script(meta, chunks, test):
    def encode(x):
        return json.dumps(x, separators=(",", ":"), allow_nan=False)

    return (
        "/* IBC group summaries, CC0. Rebuild with tools/atlas/ibc_motor.py. */\n"
        "globalThis.HWMStudio.MotorData=Object.freeze({\n"
        f"  grid:{encode(meta)},\n  test:{encode(test)},\n"
        f"  fields:{encode(chunks)},\n"
        "});\n"
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument(
        "--download", action="store_true", help="Fetch missing public Z maps and verify SHA-256"
    )
    cli.add_argument("--write", action="store_true", help="Update the tracked group summaries")
    cli.add_argument("--check", action="store_true", help="Check a fresh fit against the tracked files")
    args = cli.parse_args()
    if args.write and args.check:
        cli.error("Choose --write or --check")
    data = load(args.source, args.download)
    test = evaluate(data)
    meta, chunks = display(data)
    outputs = {
        HERE / "motor_results.json": json.dumps({"grid": meta, "test": test}, indent=2, allow_nan=False)
        + "\n",
        ROOT / "src/human_worldmodel/studio3d/assets/hwm_motor_data.js": group_script(meta, chunks, test),
    }
    if args.write or args.check:
        for path, body in outputs.items():
            if args.check:
                if path.read_text(encoding="utf-8") != body:
                    raise ValueError(f"Mismatch for {path.name}")
            else:
                path.write_text(body, encoding="utf-8")
            print(path.name, len(body))
    else:
        print(next(iter(outputs.values())), end="")


if __name__ == "__main__":
    main()
