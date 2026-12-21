"""Independent XML, augmented least squares and case-index bootstrap.

No analysis or workbook packages are imported from the primary calculation.
Checks the primary result and all matched hydration-to-glucose readouts.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

import numpy as np

DIGEST = "ccd8f2b768f8b2298621cdc8749c10db70638af940d594c242e765d4c9d67613"
SUMMARY = Path(__file__).with_name("overnight_results.json")


def read(path):
    """This independent parser is deliberately limited to one pinned archive."""
    if path.resolve().is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("Source workbook must be kept outside the repository")
    if hashlib.sha256(path.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Source changed")
    with zipfile.ZipFile(path) as book:
        strings = [
            "".join(x.text or "" for x in item.findall(".//{*}t"))
            for item in ET.fromstring(book.read("xl/sharedStrings.xml"))
        ]

        def sheet(index, first, last, columns):
            rows = ET.fromstring(book.read(f"xl/worksheets/sheet{index}.xml"))
            values = {}
            for c in rows.findall(".//{*}c"):
                ref = c.get("r")
                v = c.find("{*}v")
                if v is not None and v.text:
                    values[ref] = (
                        strings[int(v.text)] if c.get("t") == "s" else float(v.text)
                    )
            keys = []
            result = []
            for row in (first, last):
                ids = [values["A" + str(i)] for i in range(row, row + 16)]
                if len(set(ids)) != 16 or any(
                    not re.fullmatch(r"HP\d+", k) for k in ids
                ):
                    raise ValueError("Unexpected participant cells")
                keys.append(ids)
                result.append(
                    [
                        [values.get(c + str(i), np.nan) for c in columns]
                        for i in range(row, row + 16)
                    ]
                )
            if keys[0] != keys[1]:
                raise ValueError("Different visit order")
            return keys[0], np.asarray(result, dtype=float)

        keys, urine = sheet(11, 3, 21, "C")

        def same(*args):
            names, a = sheet(*args)
            if names != keys:
                raise ValueError("Sheet ordering")
            return a

        exposure = same(15, 3, 21, "B")[:, :, 0] * 25 / same(14, 3, 21, "B")[:, :, 0]
        weights = same(6, 3, 21, "EF")
        ratio = weights[:, :, 1] / weights[:, :, 0]
        osm = same(19, 3, 21, "D")
        glucose = same(25, 2, 20, "DEFGHIJKL")
        x = np.diff(exposure, axis=0)[0]
        y = np.diff(urine, axis=0)[0, :, 0]
        state = np.column_stack(
            (y / 400, (osm[1, :, 0] - osm[0, :, 0]) / 5, 50 * (ratio[1] - ratio[0]))
        )
        return x, y, state, glucose[1] - glucose[0]


def paired(x, y):
    least = []
    mean = []
    for i, t in enumerate(x):
        p = np.delete(x, i)
        q = np.delete(y, i)
        least.append(t * np.linalg.lstsq(p[:, None], q, rcond=None)[0][0])
        mean.append(q.mean())
    return np.abs(y - least) - np.abs(y - mean)


def primary(x, y, samples=10000, seed=54731):
    d = paired(x, y)
    omission = [paired(np.delete(x, i), np.delete(y, i)).mean() for i in range(len(x))]
    rng = np.random.default_rng(seed)
    estimates = []
    fixed = []
    for _ in range(samples):
        ids = rng.integers(len(x), size=len(x))
        train = ids[:, None] != ids[None, :]
        if not train.any():
            continue
        xx = x[ids]
        yy = y[ids]
        pred = xx * (train @ (xx * yy)) / (train @ (xx**2))
        control = (train @ yy) / train.sum(1)
        estimates.append(np.mean(np.abs(yy - pred) - np.abs(yy - control)))
        fixed.append(np.mean(d[ids]))
    return {
        "mae_shift": d.mean(),
        "omission_range": [min(omission), max(omission)],
        "refitted_interval": np.percentile(estimates, [2.5, 97.5]),
        "fixed_interval": np.percentile(fixed, [2.5, 97.5]),
        "improved_tied_worse": [(d < 0).sum(), (d == 0).sum(), (d > 0).sum()],
        "centered_slope_per_ml_kg": np.polyfit(x * 40, y, 1)[0],
        "through_zero_per_ml_kg": np.linalg.lstsq(x[:, None] * 40, y, rcond=None)[0][0],
    }


def guesses(x, z, g, j, hold, available):
    others = np.flatnonzero(available & (np.arange(len(x)) != hold))
    t = x[others, None]
    u = z[others]
    v = g[others, j]
    now = g[hold, 0]
    q = np.linalg.lstsq(t, np.column_stack((v, u)), rcond=None)[0][0] * x[hold]
    a = np.vstack((u, np.eye(3)))

    def ridge(target):
        return np.linalg.lstsq(a, np.r_[target, np.zeros(3)], rcond=None)[0]

    b = ridge(v)
    return {
        "zero": 0.0,
        "mean": np.mean(v),
        "dose": q[0],
        "forecast": b @ q[1:],
        "morning": b @ z[hold],
        "fasting": now,
        "fasting_hydration": now + z[hold] @ ridge(v - g[others, 0]),
    }


def compare(path):
    report = json.loads(SUMMARY.read_bytes())
    x, y, z, g = read(path)
    # The workbook keys are ordered numerically and match the sorted keys
    # used by the main calculation. Preserve this order for the random draws.
    differences = []

    def check(a, b):
        delta = np.abs(np.asarray(a) - np.asarray(b))
        if not np.isfinite(delta).all() or delta.max() > 5.1e-9:
            raise ValueError("Verification mismatch", a, b)
        differences.extend(np.ravel(delta).tolist())

    for name, value in primary(x, y).items():
        check(value, report["primary"][name])
    for label in ("paired", "complete"):
        block = report["updates"][label]
        errors = {}
        mask = np.isfinite(z).all(axis=1) & np.isfinite(g[:, 0])
        if label == "complete":
            mask &= np.isfinite(g).all(axis=1)
        for j in range(1, 9):
            target = block["times"][str(j * 15)]
            eligible = mask & np.isfinite(g[:, j])
            which = np.flatnonzero(eligible)
            check(len(which), target["n"])
            check(g[which, j].mean(), target["target"])
            out = [guesses(x, z, g, j, i, eligible) for i in which]
            for name in out[0]:
                a = np.asarray([row[name] for row in out])
                e = a - g[which, j]
                errors.setdefault(name, np.full((len(g), 8), np.nan))[which, j - 1] = e
                expected = target["estimates"][name]
                check(a.mean(), expected["mean"])
                check(np.mean(np.abs(e)), expected["mae"])
                check(np.sqrt(np.mean(e**2)), expected["rmse"])
        check(mask.sum(), block["people"])
        for name, e in errors.items():
            check(np.isfinite(e).sum(), block["paired_samples"])
            check(np.mean(np.nanmean(np.abs(e[mask]), axis=1)), block["mae"][name])
            check(
                np.sqrt(np.mean(np.nanmean(e[mask] ** 2, axis=1))), block["rmse"][name]
            )
    return len(differences), max(differences)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    count, error = compare(parser.parse_args().file)
    print(f"Checked {count} entries. Max difference {error:.3g}.")
