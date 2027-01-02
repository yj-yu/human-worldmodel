# SPDX-License-Identifier: MIT
"""Audit the repository's frozen glucose model using five NCHS 2015-16 files."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

os.environ["OPENBLAS_NUM_THREADS"] = "1"
import numpy as np

import aggregate
import records
import survey_design as design

sys.path.insert(0, str(records.ROOT))
from tools.evidence import load_forecast_fit as models
from tools.evidence import load_forecast_verify as check
from tools.evidence.night_pulse_data import fetch_file

BASE = "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/{year}/DataFiles/"
FIT = "7cc5273e3470166307bfbd434162a289380b883e922b34f2297e132468bc4e55"
STUDY = "3d77c1bcafc17cc0f481f131a606e5fed28a10640acfdbf6352ec4e964b6894d"
FIELDS = {
    "DEMO": ("RIDAGEYR", "RIAGENDR", "RIDRETH3", "SDMVPSU", "SDMVSTRA"),
    "OGTT": ("LBXGLT", "GTXDRANK", "GTDCODE", "GTDDR2MN", "WTSOG2YR"),
    "GLU": ("LBXGLU",),
    "BMX": ("BMXBMI",),
    "GHB": ("LBXGH",),
}


def read(folder, download, cycle="I", *, size=False):
    """Use only the original eligible rows and the two additional audit labels."""
    tables = {}
    years = dict(zip("EFGHI", range(2007, 2017, 2), strict=True))
    older = cycle in ("E", "F")
    for name, columns in FIELDS.items():
        if older and name == "DEMO":
            columns = tuple(v for v in columns if v != "RIDRETH3")
        if size and name == "BMX":
            columns = (*columns, "BMXHT", "BMXWAIST")
        file = name + "_" + cycle + ".xpt"
        if records.external(folder / file).parent != folder:
            raise ValueError("Incorrect directory")
        raw = fetch_file(
            folder,
            file,
            check.DIGESTS[file],
            download,
            source=BASE.format(year=years[cycle]),
        )
        tables[name] = check.decode(raw, columns)
    frame = set()
    out = []
    for key, d in sorted(tables["DEMO"].items()):
        psu = d["SDMVSTRA"], d["SDMVPSU"]
        frame.add(psu)
        if not all(key in table for table in tables.values()):
            continue
        load = tables["OGTT"][key]
        if not (
            20 <= d["RIDAGEYR"] < 80
            and load["GTXDRANK"] == 1
            and load["GTDCODE"] == 0
            and 105 <= load["GTDDR2MN"] <= 135
        ):
            continue
        values = [
            tables["GLU"][key]["LBXGLU"],
            d["RIDAGEYR"],
            tables["BMX"][key]["BMXBMI"],
            tables["GHB"][key]["LBXGH"],
            load["LBXGLT"],
            load["WTSOG2YR"],
            *psu,
        ]
        if not np.all(np.isfinite(values) & (np.array(values) > 0)):
            continue
        if d["RIAGENDR"] not in (1, 2) or (
            not older and d["RIDRETH3"] not in design.CATEGORIES
        ):
            raise ValueError("Unrecognized survey category")
        extra = (
            (tables["BMX"][key]["BMXHT"], tables["BMX"][key]["BMXWAIST"])
            if size
            else ()
        )
        out.append([*values, d["RIAGENDR"], d.get("RIDRETH3", np.nan), *extra])
    rows = np.array(out)
    if cycle == "I":
        rows[:, [0, 4]] = rows[:, [0, 4]] * 0.9776 + 0.4994
    np.testing.assert_array_equal(rows[:, :8], check.read(folder, cycle))
    return rows, np.array(sorted(frame))


def frozen(data):
    """Check identity before subgroup analysis. No refitting or new tuning."""
    parent = records.ROOT / "tools/evidence"
    weights = parent / "load_forecast_fit.json"
    article = parent / "load_forecast_results.json"
    if records.fingerprint(weights) != FIT or records.fingerprint(article) != STUDY:
        raise ValueError("Different published model or study")
    fit = json.loads(weights.read_text())["models"]
    reference = json.loads(article.read_text())["main"]
    pred = {}
    for name in design.METHODS:
        model = fit[name + "_net"]
        q, _ = models.predict(model, data[:, :4])
        replay = np.array([check.replay(model, v) for v in data[:, :4]])
        np.testing.assert_allclose(q, replay, atol=1e-10, rtol=0)
        pred[name] = models.interval(q, model["factor"])
    return pred, reference


def audit(folder, download=False):
    data, frame = read(folder, download)
    pred, reference = frozen(data)
    values = design.measures(pred, data[:, 4])
    groups = design.domains(data[:, :4], data[:, 8], data[:, 9])
    results = {}
    for label, rows in groups.items():
        result = design.summarize(values, data[:, 5], data[:, 6:8], frame, rows)
        if label == "all":
            if result["n"] != reference["n"] or result["df"] != 15:
                raise ValueError("Unexpected eligible count or survey design")
            for j, name in enumerate(design.METHODS):
                row = reference["models"][name + "_net"]
                np.testing.assert_allclose(
                    result["metrics"][j],
                    [
                        row[m if m != "interval_score" else "score"]
                        for m in design.METRICS
                    ],
                    atol=1e-9,
                    rtol=0,
                )
            for j, pair in enumerate(("body_net-fasting_net", "a1c_net-body_net")):
                row = reference["pairs"][pair]
                np.testing.assert_allclose(
                    result["paired_mae_ci95"][:, j], row["ci"], atol=1e-9, rtol=0
                )
        results[label] = result
    return {
        "labs": ["Second plasma glucose"],
        "units": ["mg/dL"],
        "cycle": "NHANES 2015-16",
        "fit": FIT,
        "study": STUDY,
        "methods": design.METHODS,
        "metrics": design.METRICS,
        "paired": design.CONTRASTS,
        "ridreth3": {str(k): v for k, v in design.CATEGORIES.items()},
        "domains": results,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data", type=Path, required=True)
    p.add_argument("--download", action="store_true")
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    aggregate.emit(
        "survey", audit(records.external(args.data), args.download), args.output
    )


if __name__ == "__main__":
    main()
