"""Audit units and order of operations in the public ElDash urine workbook.

Independent of the plasma model. Every computation is limited to an
interval within one worksheet. No linkage across samples or periods.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
FILES = {
    "evening": (
        "Cumulative_amount_of_glucose_excretion_at_the_Evening_dose_over_the_24_hours.xlsx",
        "a01edef62d18883df8fde77bc6d2d08dcc52ef93803fcd60a716ead29dd73bfd",
    ),
    "morning": (
        "Cumulative_amount_of_glucose_excretion_at_Morning_dose_over_24_hours.xlsx",
        "fb10d7f998e6b6d47730af0f6c06478df7478c9d78f8df575498688531b8be9f",
    ),
}
TIMES = ("0-4", "4-8", "8-12", "12-24")
REPORT = {"evening": [23.5, 13, 21, 69], "morning": [19, 14, 9, 39]}


def geometric(x):
    return float(np.exp(np.log(x).mean()))


def audit(raw):
    """Columns B:G. All returns are aggregate or structural."""
    if raw.shape != (16, 6) or not np.isfinite(raw).all() or np.any(raw <= 0):
        raise ValueError("Expected one complete interval")
    test, ml, dl, product, running, scaled = raw.T
    # Check the operations, without assigning unverified units to the assay.
    if (
        not np.allclose(ml / 100, dl, atol=1e-7, rtol=0)
        or not np.allclose(test * dl, product, atol=1e-7, rtol=0)
        or not np.allclose(running / 1000, scaled, atol=1e-7, rtol=0)
    ):
        raise ValueError("Check concentration, volume and scaling")
    return {
        "n": len(raw),
        "first_equals_product": bool(
            np.isclose(running[0], product[0], atol=1e-7, rtol=0)
        ),
        "row_matches": int(
            np.count_nonzero(np.abs(np.diff(running) - product[1:]) < 1e-7)
        ),
        "stored_geo": geometric(scaled),
        "stored_sd": float(scaled.std(ddof=1)),
        "forward_geo": geometric(np.cumsum(product) / 1000),
        "reverse_geo": geometric(np.cumsum(product[::-1]) / 1000),
        "mean_volume_ml_if": float(ml.mean()),
        "mean_g_if": float(product.mean() / 1000),
    }


def sheet(values, formulas):
    headers = [i for i, row in enumerate(values) if row[0] == "Sample No."]
    if len(headers) != 1:
        raise ValueError("Check sample header")
    j = headers[0] + 1
    body = values[j : j + 16]
    if len({r[0] for r in body if r[0] is not None}) != 16:
        raise ValueError("Check number of distinct samples")
    result = audit(np.array([r[1:7] for r in body], float))
    # Check direct references to the preceding sample, in the same column
    # and the same time sheet. Cached values are checked independently.
    count = sum(
        formulas[r - 1][5] == f"=SUM(F{r - 1},E{r})" for r in range(j + 2, j + 17)
    )
    if count not in (0, 15):
        raise ValueError("Partial or unexpected formulas")
    pos = [
        (i, l + 1)
        for i, row in enumerate(values)
        for l, v in enumerate(row)
        if isinstance(v, str) and v.strip().lower() == "geo mean"
    ]
    if len(pos) != 1:
        raise ValueError("Missing geometric mean")
    i, l = pos[0]
    # One static summary reports F rather than the scaled column G.
    if (
        l not in (5, 6)
        or abs(values[i][l] / (1000 if l == 5 else 1) - result["stored_geo"]) > 1e-6
    ):
        raise ValueError("Geometric summary mismatch")
    code = formulas[i][l]
    if l == 6 and code != f"=GEOMEAN(G{j + 1}:G{j + 16})":
        raise ValueError("Unexpected summary range")
    if count == 0 and any(isinstance(row[5], str) for row in formulas[j : j + 16]):
        raise ValueError("Unexpected static column")
    return {**result, "formula_count": count, "summary_from": "G" if l == 6 else "F"}


def period(root, name):
    import openpyxl

    filename, digest = FILES[name]
    path = (Path(root) / filename).resolve()
    if path.is_relative_to(OUT.resolve().parents[2]):
        raise ValueError("Keep study sources outside this repository")
    if sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError("Unexpected CC0 file revision")

    def tables(cache):
        wb = openpyxl.load_workbook(path, read_only=True, data_only=cache)
        try:
            return [list(s.values) for s in wb.worksheets]
        finally:
            wb.close()

    report = {}
    for key, a, b in zip(TIMES, tables(True), tables(False), strict=True):
        report[key] = sheet(a, b)
    return {
        "sha256": digest,
        "intervals": report,
        "reported": REPORT[name],
        "sum_mean_g_if": sum(v["mean_g_if"] for v in report.values()),
        "sum_mean_ml_if": sum(v["mean_volume_ml_if"] for v in report.values()),
    }


def evaluate(folder):
    return simplify(
        {
            "eligible_for_mass_validation": False,
            "periods": {key: period(folder, key) for key in FILES},
        },
        6,
    )


def read():
    d = json.loads(OUT.read_bytes())
    if d["eligible_for_mass_validation"] or {
        k: v["sha256"] for k, v in d["periods"].items()
    } != {k: v[1] for k, v in FILES.items()}:
        raise ValueError("Review the source data before any mass validation")
    return d


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("outside_dir", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    record = evaluate(args.outside_dir)
    if args.write:
        OUT.write_text(json.dumps(record, indent=2, allow_nan=False) + "\n")
    if read() != record:
        raise ValueError("Source diagnostics changed")
    for k, v in record["periods"].items():
        print(
            k,
            sum(s["row_matches"] for s in v["intervals"].values()),
            v["sum_mean_g_if"],
        )
