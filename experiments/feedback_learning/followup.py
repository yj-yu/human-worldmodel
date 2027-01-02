# SPDX-License-Identifier: MIT
"""Reproduce the two follow-ups without altering any original prediction."""

from __future__ import annotations

import argparse
import json
import os
from dataclasses import dataclass
from pathlib import Path

for key in (
    "OPENBLAS_NUM_THREADS",
    "OMP_NUM_THREADS",
    "MKL_NUM_THREADS",
    "BLIS_NUM_THREADS",
):
    os.environ[key] = "1"

import numpy as np

import aggregate
import display
import eicu
import paired_display
import panel_coverage
import prepare
import records
import transfer
import transport


@dataclass
class Forecast:
    tests: tuple
    scales: np.ndarray
    last: np.ndarray
    recipients: np.ndarray
    codes: dict
    calibration: dict
    evidence: dict


def plan(indices, s, reference, y0, points, intervals):
    """Create candidate banks and intervals before applying any evaluation filters."""
    idx = list(indices)
    sc = s[idx]
    last = points["last"][:, idx]
    recipients = np.isfinite(last).all(1)
    ref = reference["last"][:, idx]
    y = y0[:, idx]
    complete = np.isfinite(ref).all(1) & np.isfinite(y).all(1)
    nn = display.neighbors(last[recipients], ref[complete], sc)
    cal = {}
    codes = {}
    for name, pred in points.items():
        expected = reference[name][:, idx]
        if name != "last":
            cal[name] = panel_coverage.fit(expected, y, sc)
            np.testing.assert_array_equal(
                cal[name]["eligible"]["radius"], intervals[name]["radius"][idx]
            )
        residuals = (y - expected)[complete]
        cube = np.maximum(0, pred[recipients][:, None, idx] + residuals[nn])
        if not np.isfinite(cube).all():
            raise ValueError("Incomplete draw")
        codes[name] = (
            (cube > last[recipients, None, :]) @ (1 << np.arange(len(idx)))
        ).astype(np.uint8)
    evidence = {
        "recipients": int(recipients.sum()),
        "references": int(complete.sum()),
        "neighbors": aggregate.numeric(nn),
        "profiles": {k: aggregate.numeric(v) for k, v in codes.items()},
    }
    return Forecast(indices, sc, last, recipients, codes, cal, evidence)


def evaluate(data, predictions, rows, observed, *, repeats=4000):
    """Score common complete panels. No identity, measurement or case is returned."""
    idx = list(data.tests)
    selected = rows & data.recipients & np.isfinite(observed[:, idx]).all(1)
    count = int(selected.sum())
    report = {
        "tests": [records.LABS[j] for j in idx],
        "scales": data.scales,
        "complete_repeats": count,
        "bank": data.evidence,
    }
    if count < 100:
        return report
    y = observed[selected][:, idx]
    truth = (y > data.last[selected]).astype(int)
    report.update({"coverage": {}, "screens": {}})
    for name, codes in data.codes.items():
        if name in data.calibration:
            report["coverage"][name] = panel_coverage.evaluate(
                data.calibration[name],
                predictions[name][selected][:, idx],
                y,
                data.scales,
            )
        bits = (
            codes[selected[data.recipients], :, None] & (1 << np.arange(len(idx)))
        ) > 0
        report["screens"][name] = paired_display.summarize(bits, truth, repeats=repeats)
    return report


def internal(source):
    ids, h, p, s, q, _, p0, y0 = prepare.prepare(source, include_c=True)
    lock = json.loads(aggregate.reference("forecast").read_text())
    if (
        lock["forecasts"] != {k: aggregate.numeric(v) for k, v in p.items()}
        or lock["source"] != records.verify(records.source(source, "c"), "c")
        or lock["ids"] != aggregate.numeric(ids)
        or lock["input"] != aggregate.numeric(h.matrix())
    ):
        raise ValueError("Point predictions changed")
    points = {name: p[name] for name in display.METHODS}
    data = plan(transport.PANELS["all"], s, p0, y0, points, {"hybrid": q})
    before = lock["display"]
    for k in ("recipients", "references", "neighbors"):
        if data.evidence[k] != before[k]:
            raise ValueError("Different neighbors")
    for key, v in data.evidence["profiles"].items():
        if v != before[key]["profiles"]:
            raise ValueError("Different sign profiles")
    print(
        "Verified internal point forecasts, neighbors and candidate banks", flush=True
    )
    y = records.outcomes(source, "c", ids)
    result = evaluate(data, points, np.ones(len(y), dtype=bool), y)
    original = json.loads(aggregate.reference("displays").read_text())
    for k, v in result["screens"].items():
        orig = original[k]["displays"]
        np.testing.assert_allclose(
            [
                v["full_brier"][0],
                v["screens"]["single"]["brier"][0],
                v["medoid_law"][0],
                v["medoid_as_point_mass"][0],
            ],
            [
                orig["uniform"]["brier"],
                orig["uniform"]["mismatch"],
                orig["hamming"]["brier"],
                orig["hamming"]["mismatch"],
            ],
            rtol=0,
            atol=1e-10,
        )
    return result


def external(source, folder):
    (c, h, pc), (ids, pe), s, q, p0, y0 = transfer.with_calibration(source, folder)
    indices = transport.PANELS["seven"]
    cdata = plan(indices, s, p0, y0, pc, q)
    edata = plan(indices, s, p0, y0, pe, q)
    keep, _, y, _ = eicu.targets(folder, ids)
    yc = records.outcomes(source, "c", c)
    return {
        "c": evaluate(cdata, pc, h.get("Age") >= 18, yc),
        "eicu": evaluate(edata, pe, keep, y),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--eicu", type=Path, help="run seven-test transfer instead")
    parser.add_argument("--write", type=Path)
    args = parser.parse_args()
    if not __debug__:
        parser.error("Enable assertions")
    source = records.external(args.data)
    if args.eicu:
        aggregate.emit(
            "pairs_transfer", external(source, records.external(args.eicu)), args.write
        )
    else:
        aggregate.emit("pairs", internal(source), args.write)


if __name__ == "__main__":
    main()
