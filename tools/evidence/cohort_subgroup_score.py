"""Evaluate the locked within-study gradients against Sone et al. Figure S2."""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import itertools
import json
import shutil
import subprocess
from pathlib import Path
from zipfile import ZipFile

import numpy as np

from . import cohort_subgroups as sg
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
SOURCE = OUT.with_name("cohort_subgroups_s2.csv")
LOCK = "b75949381c054d925ebd30b9ea97a355432de827"
DIGEST = "32eb4b2753f64b736bdf264f223a076744d3d54f20182418ef9608cb4b4501dd"
CHECK = "197dbc741287f5badb7439758afe64c8bd490aaadfefc9a24867339b879f516e"
RASTER = "210c0b43c9f1326d790569d1b626ea8dfd949750cab53390e47f71eed466ad74"
METHODS = ("registry", "expanded", "constant")


def frozen():
    raw = sg.OUT.read_bytes()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Forecast drift")
    return json.loads(raw)


def parse(raw):
    rows = []
    fields = csv.DictReader(io.StringIO(raw.decode()))
    expected = [
        (k, label, mg)
        for k, levels in sg.BINS.items()
        for label in levels
        for mg in sg.ARMS
    ]
    for (k, label, mg), r in zip(expected, fields, strict=True):
        if (r["split"], r["level"], int(r["mg"])) != (k, label, mg):
            raise ValueError("Review subgroup order")
        n, n0 = int(r["n_active"]), int(r["n_control"])
        lo, v, hi = [float(r[key]) for key in ("lower95", "delta_pp", "upper95")]
        y = int(r["figure_y"])
        p = float(r["p_interaction"])
        if not (
            0 < n <= 90
            and 0 < n0 <= 90
            and -2 < lo < v < hi < 0.5
            and abs(lo + hi - 2 * v) < 0.02001
            and 0 <= p <= 1
            and 50 < y < 1444
        ):
            raise ValueError("Review transcription")
        if mg == 25 and n0 != rows[-1]["control"]:
            raise ValueError("Control mismatch")
        if rows and (
            y <= rows[-1]["y"] or (k == rows[-1]["split"] and rows[-1]["p"] != p)
        ):
            raise ValueError("Order or interaction")
        rows.append(
            {
                "split": k,
                "level": label,
                "mg": str(mg),
                "observed": v,
                "ci": [lo, hi],
                "active": n,
                "control": n0,
                "y": y,
                "p": p,
            }
        )
    return rows


def read():
    blob = SOURCE.read_bytes()
    if hashlib.sha256(blob).hexdigest() != CHECK:
        raise ValueError("Changed S2 transcription")
    return parse(blob)


def marker(gray, rec):
    # Integer pixel centers, origin at upper left. S2 has -2 and +0.5
    # axis ticks at columns 478.7 and 821.7. Detect the vertical end caps
    # and the thicker disk, ignoring the thin horizontal stroke.
    y = rec["y"]
    dark = (gray[y - 7 : y + 8, 492:807] < 75).sum(axis=0)
    cols = np.flatnonzero(dark >= 8) + 492
    pieces = np.split(cols, 1 + np.flatnonzero(np.diff(cols) != 1))
    if (
        len(pieces) != 3
        or not all(1 <= len(a) <= 4 for a in pieces[::2])
        or len(pieces[1]) < 6
    ):
        raise ValueError("Missing S2 marker")
    x = np.array([a.mean() for a in pieces])
    expected = 753.1 + 137.2 * np.array([rec["ci"][0], rec["observed"], rec["ci"][1]])
    err = float(np.max(np.abs(x - expected)))
    if err > 1:
        raise ValueError("Unexpected S2 marker position")
    return err


def verify(file, rows):
    raw = file.read_bytes()
    if hashlib.sha256(raw).hexdigest() != sg.SUPP_SHA:
        raise ValueError("Supplement changed")
    with ZipFile(io.BytesIO(raw)) as z:
        tiff = z.read("word/media/image2.tiff")
    if hashlib.sha256(tiff).hexdigest() != RASTER:
        raise ValueError("Figure changed")
    program = shutil.which("magick") or shutil.which("convert")
    if not program:
        raise RuntimeError("ImageMagick needed only for checking the TIFF")
    data = subprocess.run(
        [program, "tiff:-", "-depth", "8", "gray:-"],
        input=tiff,
        stdout=subprocess.PIPE,
        check=True,
        timeout=30,
    ).stdout
    gray = np.frombuffer(data, dtype=np.uint8).reshape(1532, 1298)
    return max(marker(gray, rec) for rec in rows)


def evidence(rows):
    locked = frozen()
    return [
        {
            **r,
            **{
                k: locked[k]["groups"][r["split"]][r["level"]]["a1c"][r["mg"]]
                for k in METHODS[:2]
            },
            "constant": locked["registry"]["overall"][r["mg"]],
        }
        for r in rows
    ]


def point(a, k):
    return a[k] - a["observed"]


def evaluate(rows, k, threshold):
    splits = {}
    n_cells = n_pairs = inside = 0
    for name in sg.BINS:
        parts = []
        for dose in sg.ARMS:
            cell = [
                r
                for r in rows
                if r["split"] == name
                and r["mg"] == str(dose)
                and min(r["active"], r["control"]) >= threshold
            ]
            if len(cell) < 2:
                continue
            pairs = list(itertools.combinations(cell, 2))
            err = [abs(point(a, k) - point(b, k)) for a, b in pairs]
            parts.append(
                {
                    "gradient": np.mean(err),
                    "cell": np.mean([abs(point(a, k)) for a in cell]),
                }
            )
            n_pairs += len(pairs)
            n_cells += len(cell)
            inside += sum(int(a["ci"][0] <= a[k] <= a["ci"][1]) for a in cell)
        if parts:
            splits[name] = {
                "doses": len(parts),
                **{
                    label: np.mean([a[label] for a in parts])
                    for label in ["cell", "gradient"]
                },
            }
    if not splits:
        raise ValueError("No comparable groups")
    return {
        "by_split": splits,
        "comparisons": n_pairs,
        "cells": n_cells,
        "inside": inside,
        "split_doses": sum(a["doses"] for a in splits.values()),
        **{
            label: np.mean([s[label] for s in splits.values()])
            for label in ["gradient", "cell"]
        },
    }


def score():
    data = evidence(read())
    return simplify(
        {
            "lock": LOCK,
            "source_sha": CHECK,
            "all": {k: evaluate(data, k, 0) for k in METHODS},
            "at_least_20": {k: evaluate(data, k, 20) for k in METHODS},
            "rows": data,
        }
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--supplement", type=Path)
    cli.add_argument("--write", action="store_true")
    a = cli.parse_args()
    if a.supplement:
        print("Maximum marker error in pixels", verify(a.supplement, read()))
    data = score()
    if a.write:
        OUT.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")
    if data != json.loads(OUT.read_bytes()):
        raise ValueError("Rebuild subgroup checks")
    for block in ("all", "at_least_20"):
        for lab, d in data[block].items():
            print(
                block,
                lab,
                d["cells"],
                d["inside"],
                d["comparisons"],
                d["gradient"],
                d["cell"],
            )
            print({k: round(v["gradient"], 4) for k, v in d["by_split"].items()})


if __name__ == "__main__":
    main()
