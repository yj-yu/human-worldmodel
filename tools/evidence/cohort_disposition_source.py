"""Load the public mean profiles for the fixed disposition challenge."""

from __future__ import annotations

import argparse
import csv
import io
import json
import urllib.request
from dataclasses import dataclass
from hashlib import sha1, sha256
from pathlib import Path

import numpy as np

from . import cohort_disposition_lock as plan

FORECAST = "d23712115165754e7df1d8c9186d1262ff89a218"
LOCK_SHA = "c8e9de746fcfdb8f91b28e7012b454c9ce69fddc68556ab640e64a1e11acb50f"


def name(key):
    study, arm = key.split("/")
    return f"{study}_dapagliflozin_{arm}.tsv"


def url(key):
    return (
        f"https://raw.githubusercontent.com/matthiaskoenig/dapagliflozin-model/"
        f"{plan.REF}/simulations/{key.split('/')[0]}/datasets/{name(key)}"
    )


def check_git(key, data, expected=None):
    """Compare the exact bytes against the pinned public Git file ID."""
    v = sha1(f"blob {len(data)}\0".encode() + data, usedforsecurity=False).hexdigest()
    if v != (plan.BLOBS[key] if expected is None else expected):
        raise ValueError(f"Unexpected Git object for {key}")


def content(directory, key, fetch=False, *, figure=False):
    study = key.split("/")[0]
    site, expected = FIGURES[study]
    link = url(key)
    filename = name(key)
    if figure:
        link = f"https://raw.githubusercontent.com/matthiaskoenig/dapagliflozin-model/{plan.REF}/{site}"
        filename = Path(site).name.lstrip(".")
    path = Path(directory) / filename
    if path.exists():
        data = path.read_bytes()
        check_git(key, data, expected if figure else None)
    elif fetch:
        with urllib.request.urlopen(link, timeout=40) as r:
            data = r.read(1000000)
        check_git(key, data, expected if figure else None)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    else:
        raise FileNotFoundError(path)
    return data


FIGURES = {
    "Sha2015": [
        "src/pkdb_models/models/dapagliflozin/data/canagliflozin/Sha2015/.Sha2015_Fig2.tsv",
        "0ebf12bee0192f8a43b6e3fccb1c47c325e6287b",
    ],
    "Cho2021": [
        "src/pkdb_models/models/dapagliflozin/data/dapagliflozin/Cho2021/.Cho2021_Fig6.tsv",
        "3856b0620a45e688b7bdd69fa706b6cf8542c462",
    ],
    "Imamura2013": [
        "src/pkdb_models/models/dapagliflozin/data/dapagliflozin/Imamura2013/.Imamura2013_Fig2.tsv",
        "5418e2d2559597d82c4a04b250dca6f3dacfc762",
    ],
    "Jang2020": [
        "src/pkdb_models/models/dapagliflozin/data/dapagliflozin/Jang2020/.Jang2020_Fig2.tsv",
        "3c7fb957e8b00cc8a5089f887cc968a99c66b0ca",
    ],
    "Kim2023": [
        "src/pkdb_models/models/dapagliflozin/data/dapagliflozin/Kim2023/.Kim2023_Fig2.tsv",
        "d042031717088031d1f22d3eb79463228418134d",
    ],
    "Kim2023a": [
        "src/pkdb_models/models/dapagliflozin/data/dapagliflozin/Kim2023a/.Kim2023a_Fig2.tsv",
        "11e48eccda7631c6f1daf548233a9f4c679b4600",
    ],
    "Yang2013": [
        "src/pkdb_models/models/dapagliflozin/data/dapagliflozin/Yang2013/.Yang2013_Fig1.tsv",
        "30d548046317670cb109b2e7363713e34dff71b3",
    ],
}
# The export's base_experiment.py uses these grams per mol. The compartment
# equations retain the original 2013 publication's rounded mass ratio.
PARENT = 408.873
METABOLITE = 585.0
COUNTS = {
    "Kim2023": 18,
    "Jang2020": 16,
    "Kim2023a": 28,
    "Imamura2013": 22,
    "Cho2021": 37,
    "Sha2015": 54,
}


@dataclass(frozen=True)
class Curve:
    key: str
    n: int
    hours: np.ndarray
    ng_ml: np.ndarray
    inserted: bool
    sha256: str

    @property
    def scored(self):
        return self.hours <= 24

    @property
    def label(self):
        return "d3og" if self.key in plan.METABOLITE.values() else "parent"


def rows(data):
    return list(csv.DictReader(io.StringIO(data.decode("utf-8")), delimiter="\t"))


def decode(key, data):
    if key not in plan.BLOBS:
        raise ValueError("Unknown trial arm")
    study, arm = key.split("/")
    met = key in plan.METABOLITE.values()
    grams_per_mol = METABOLITE if met else PARENT
    # mol/m³ is mmol/L, equal to 1000 micromol/L.
    unit = "µmole/l" if study == "Sha2015" else "mole/meter^3"
    factor = grams_per_mol * (1.0 if study == "Sha2015" else 1000.0)
    label = "dapagliflozin 3-o-glucuronide" if met else "dapagliflozin"
    intervention = arm.removeprefix("3_o_glucuronide_").replace("__", ", ")
    n = COUNTS.get(study, 14 if intervention == "SD_DAP10" else 13)
    raw = []
    for r in rows(data):
        if (
            r["study"] != study
            or r["individual"]
            or r["value"]
            or float(r["count"]) != n
            or r["intervention"] != intervention
            or r["substance"] != label
            or r["tissue"] != "plasma"
            or r["measurement_type"] != "concentration"
            or r["time_unit"] != "hr"
            or r["mean_unit"] != unit
        ):
            raise ValueError(f"Check arm, units or population for {key}")
        raw.append((float(r["time"]), float(r["mean"]) * factor))
    if len(raw) < 3 or not np.isfinite(raw).all() or np.min(raw) < 0:
        raise ValueError(f"Check data for {key}")
    t, y = np.array(raw).T
    t[t <= 0.03] = 0
    t[np.abs(t - 24) <= 0.1] = 24
    if np.any(np.diff(t) <= 0) or t[-1] > 48:
        raise ValueError(f"Check time grid for {key}")
    missing = key in (plan.ARMS["yang_single"].source, plan.METABOLITE["yang_single"])
    if bool(t[0] > 0) != missing:
        raise ValueError(f"Check origin for {key}")
    if missing:
        t = np.r_[0.0, t]
        y = np.r_[0.0, y]
    return Curve(key, n, t, y, missing, sha256(data).hexdigest())


def check_figure(curve, source, fig):
    # The matching digitized source, before per-volume unit conversion.
    label = rows(source)[0]["label"]
    a = [r for r in rows(fig) if r["label"] == label]
    if len(a) != len(curve.hours) - int(curve.inserted):
        raise ValueError(f"Check figure size for {curve.key}")
    for r, t, y in zip(
        a,
        curve.hours[int(curve.inserted) :],
        curve.ng_ml[int(curve.inserted) :],
        strict=True,
    ):
        factor = {"µmole/l": PARENT, "ng/ml": 1.0, "μg/l": 1.0}.get(r["unit"])
        if (
            factor is None
            or float(r["time"]) != t
            or abs(float(r["mean"]) * factor - y) > 1e-8
        ):
            raise ValueError(f"Unit/sampling mismatch for {curve.key}")


def read(directory, *, fetch=False):
    out = {}
    for key in plan.BLOBS:
        data = content(directory, key, fetch)
        curve = decode(key, data)
        fig = content(directory, key, fetch, figure=True)
        check_figure(curve, data, fig)
        out[key] = curve
    return out


def locked():
    data = plan.LOCK.read_bytes()
    if sha256(data).hexdigest() != LOCK_SHA:
        raise ValueError("Frozen profile forecast changed")
    parsed = json.loads(data)
    for mod in (plan, plan.pk, plan.original, plan.numeric):
        path = Path(mod.__file__)
        if sha256(path.read_bytes()).hexdigest() != parsed["sha256"][path.name]:
            raise ValueError(f"Check frozen {path.name}")
    return parsed


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    cli.add_argument(
        "--fetch", action="store_true", help="Download any missing public files"
    )
    args = cli.parse_args()
    locked()
    curves = read(args.directory, fetch=args.fetch)
    print(
        len(curves),
        "profiles",
        sum(len(r.hours) - r.inserted for r in curves.values()),
        "samples",
    )
