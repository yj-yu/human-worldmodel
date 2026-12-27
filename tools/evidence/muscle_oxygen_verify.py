"""Independent XML, window and least-squares check of both cycling analyses."""

import argparse
import hashlib
import json
import statistics
import zipfile
from collections import defaultdict
from pathlib import Path
from xml.etree import ElementTree

import numpy as np

HERE = Path(__file__).resolve().parent


def records(book, page):
    shared = ElementTree.fromstring(book.read("xl/sharedStrings.xml"))
    strings = ["".join(entry.itertext()) for entry in shared]
    with book.open(f"xl/worksheets/sheet{page}.xml") as stream:
        for _, row in ElementTree.iterparse(stream):
            if not row.tag.endswith("}row"):
                continue
            values = []
            for field in row:
                cell = field.find("{*}v")
                if cell is not None:
                    values.append(
                        strings[int(cell.text)]
                        if field.get("t") == "s"
                        else float(cell.text)
                    )
            row.clear()
            if values:
                yield values


def load(path):
    report = json.loads((HERE / "muscle_oxygen.json").read_text())
    with path.open("rb") as src:
        if hashlib.file_digest(src, "sha256").hexdigest() != report["sha256"]:
            raise ValueError("Use the published v1 spreadsheet")
    curves = defaultdict(list)
    with zipfile.ZipFile(path) as book:
        page = records(book, 1)
        next(page)
        lactate = {(j, w): y for j, _, _, w, y in page}
        page = records(book, 2)
        next(page)
        for t, v, _, j, region, _, w, *_ in page:
            curves[j, region, w].append((round(86400 * t), v))
    return report, lactate, curves


def matrix(lactate, curves, lo):
    def reading(j, region, power):
        t = curves[j, region, 1.5][0][0] + (power - 1.5) * 360 + lo
        subset = [v for stamp, v in curves[j, region, power] if t <= stamp < t + 60]
        return statistics.fmean(subset) if len(subset) >= 24 else np.nan

    data = []
    for (person, power), y in sorted(lactate.items()):
        if 2 <= power <= 4:
            levels = [
                [reading(person, site, p) for p in (1, power - 1, power - 0.5)]
                for site in ("VL_D", "BF_D", "GM_D", "TA_D")
            ]
            optics = [v - r for first, last, v in levels for r in (first, last)]
            b = lactate[person, power - 0.5]
            data.append([person, power, y, *optics, b, b - lactate[person, power - 1]])
    x = np.array(data)
    return x[np.isfinite(x).all(axis=1)]


def estimate(data, cols):
    predictions = np.zeros(len(data))
    stages = data[:, 1, None] == np.unique(data[:, 1])
    for k in set(data[:, 0]):
        held = data[:, 0] == k
        x = data[:, cols]
        intercepts = stages[~held]
        training = x[~held]
        # Keep the intercepts explicit. Residualize for the feature penalty only.
        residual = (
            training - intercepts @ np.linalg.lstsq(intercepts, training, rcond=None)[0]
        )
        penalty = np.sqrt(20 * np.mean(residual**2, axis=0))
        design = np.c_[stages, x]
        ridge = np.c_[np.zeros((len(cols), stages.shape[1])), np.diag(penalty)]
        truth = np.r_[data[~held, 2], np.zeros(len(cols))]
        coef = np.linalg.lstsq(np.vstack([design[~held], ridge]), truth, rcond=None)[0]
        predictions[held] = design[held] @ coef
    return np.abs(predictions - data[:, 2])


def check(path):
    report, blood, curves = load(path)
    for lo, key in ((108, "primary"), (48, "earlier")):
        ref = report[key]
        data = matrix(blood, curves, lo)
        assert len(data) == ref["transitions"]
        assert len(set(data[:, 0])) == ref["participants"]
        features = {
            "mean": [],
            "vl": [3, 4],
            "four": list(range(3, 11)),
            "recent": [11, 12],
            "both": list(range(3, 13)),
        }
        for model, cols in features.items():
            err = estimate(data, cols)
            result = np.mean([err[data[:, 0] == who].mean() for who in set(data[:, 0])])
            assert abs(result - ref["mae"][model]) < 5.1e-7
            for group in ref["by_target_w_kg"]:
                at_power = err[data[:, 1] == group["power"]]
                assert len(at_power) == group["participants"]
                assert abs(at_power.mean() - group["mae"][model]) < 5.1e-7
        print("Direct least squares agrees for", key, len(data), "transitions")


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("workbook", type=Path)
    check(cli.parse_args().workbook)
