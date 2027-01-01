"""Forecast two peaks from the known daily arm of a crossover.

No twice-daily concentration file is used here. Published summary
peaks, times and AUC were visible when choosing the comparisons.
See EXPOSURE_COHORT_SPLIT_PLAN.md for provenance and limitations.
"""

from __future__ import annotations

import argparse
import csv
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import response as r
from human_worldmodel.trials import split

from .cohort_korea import same
from .exposure_train import simplify

FILE = Path(__file__).with_name("cohort_split_lock.json")
FIT = FILE.with_name("exposure_fit.json")
FITSHA = "445658f6c76dc31f1e85198368684c68c34612c802d0929c36d2503fef37a48a"
PKSHA = "96a97602dba9c491fcdad863d524fedae3eba6f9ff494fdda2968a961b3dfdaa"
QD = "Macha2015a_empagliflozin_EMP10.tsv"
QDSHA = "887267c9323aa9be548edf696680484beb386944689a8348984ac9f298870683"
REF = "14369f425c66c87e1a65e0aca561edc35fb839ea"
POINTS = [
    0.0,
    0.33,
    0.67,
    1.0,
    1.5,
    2.0,
    3.0,
    4.0,
    6.0,
    8.0,
    10.0,
    12.0,
    12.33,
    12.67,
    13.0,
    13.5,
    14.0,
    15.0,
    16.0,
    18.0,
    20.0,
    22.0,
    24.0,
]


def check(path, digest):
    if sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Check version of {path.name}")


def curve(file, digest, arm):
    check(file, digest)
    rows = {}
    with file.open(encoding="utf-8") as fh:
        for v in csv.DictReader(fh, delimiter="\t"):
            if (
                v["study"] != "Macha2015a"
                or v["individual"]
                or v["intervention"] != arm
                or float(v["count"]) != 16
                or v["substance"] != "empagliflozin"
                or v["measurement_type"] != "concentration"
                or v["tissue"] != "plasma"
                or v["time_unit"] != "hr"
                or v["mean_unit"].lower() != "nmol/l"
            ):
                raise ValueError("Check aggregate source")
            t, y = float(v["time"]), float(v["mean"]) * r.NM
            if t in rows or not 0 <= t <= 24 or not np.isfinite(y) or y <= 0:
                raise ValueError("Check concentration series")
            rows[t] = y
    return np.array(sorted(rows.items())).T


def inputs():
    check(FIT, FITSHA)
    check(Path(r.__file__), PKSHA)
    t = json.loads(FIT.read_bytes())["models"]["exchange"]
    return {"fast": t["fast"]["ka"], "slow": t["fed"]["ka"], "extent": t["extent"]}


class Delay:
    """Exact first-order filter of a periodic piecewise-linear input.

    The state is continuous across the seam even if the measured endpoints
    of the driving curve differ. The seam uses the later observation at 24h.
    """

    def __init__(self, t, y, rate):
        x, v = map(np.asarray, (t, y))
        if (
            x.ndim != 1
            or x.size < 2
            or x.shape != v.shape
            or x.dtype.kind not in "iuf"
            or v.dtype.kind not in "iuf"
            or not np.isfinite(v).all()
            or not np.all(np.diff(x) > 0)
            or x[0] != 0
            or x[-1] != 24
            or not 1e-3 <= rate <= 50
        ):
            raise ValueError("Check periodic profile")
        self.t = x
        self.v = v
        self.k = rate
        self.slope = np.diff(v) / np.diff(x)

        def iterate(initial):
            out = [initial]
            for i, h in enumerate(np.diff(x)):
                out.append(self.flow(out[-1], i, h))
            return np.array(out)

        start = iterate(0.0)[-1] / (-np.expm1(-rate * 24))
        self.state = iterate(start)
        if abs(self.state[0] - self.state[-1]) > 1e-8:
            raise ValueError("Mismatched end state")

    def flow(self, z, i, h):
        s = -np.expm1(-h * self.k)
        return z + s * (self.v[i] - z) + self.slope[i] * (h - s / self.k)

    def sample(self, t):
        t = np.asarray(t)
        if t.dtype.kind not in "fiu" or not np.all((t >= 0) & (t <= 24)):
            raise ValueError("Expected hours in [0,24]")
        i = np.minimum(len(self.t) - 2, np.searchsorted(self.t, t, side="right") - 1)
        return np.interp(t, self.t, self.v), self.flow(self.state[i], i, t - self.t[i])


def at(times, source, fit):
    h = np.asarray(times, dtype=float)
    if h.ndim != 1 or not h.size:
        raise ValueError("Expected a vector of hours")
    delay = Delay(*source, fit["slow"])
    r = fit["slow"] / fit["fast"]
    morning, _ = delay.sample(h)
    # On a periodic day, elapsed time since the other daily event is
    # t+12 before noon, t-12 at and after noon.
    evening, z = delay.sample(np.where(h < 12, h + 12, h - 12))
    filtered = r * evening + (1 - r) * z
    half = morning * 0.5
    return {
        "qd": morning,
        "periodic": half + 0.5 * evening,
        "delay": half + 0.5 * filtered,
        "delay_extent": half + 0.5 * fit["extent"] * filtered,
        **mechanistic(h),
    }


def mechanistic(h, egfr=100.0):
    """Use only the active PK covariates. FPG and HbA1c don't enter plasma."""
    profiles = [r.profile(age=38, bmi=23.3, female=f, egfr=egfr) for f in (False, True)]
    p = r.parameters(
        {k: np.concatenate([q[k] for q in profiles]) for k in profiles[0]},
        variable=False,
    )
    weights = np.array([7.0, 9.0]) / 16.0
    return {
        tag: weights @ split.plasma(p, h, split=b, day=4)["plasma"]
        for tag, b in (("single", False), ("twice", True))
    }


def describe(y, h):
    def peak(p):
        idx = np.flatnonzero(p)
        pos = idx[np.argmax(y[idx])]
        return {"hour": h[pos], "peak": y[pos]}

    return {
        "first": peak(h <= 12.0),
        "second": peak(h > 12.0),
        "area": np.trapezoid(y, h),
    }


def build(source):
    fit = inputs()
    times = np.arange(1441) / 60.0
    y = at(times, source, fit)
    summaries = {k: describe(v, times) for k, v in y.items()}
    selected = at(POINTS, source, fit)
    for e in (80, 120):
        s = mechanistic(times, e)["twice"]
        summaries["egfr" + str(e)] = describe(s, times)
    return simplify(
        {
            "commit": "e8e468e5",
            "model_sha": PKSHA,
            "area_model": FITSHA,
            "source": QDSHA,
            "revision": REF,
            "fit": fit,
            "hours": POINTS,
            "forecasts": selected,
            "summaries": summaries,
        }
    )


def read():
    d = json.loads(FILE.read_bytes())
    if d["source"] != QDSHA or d["fit"] != inputs() or d["revision"] != REF:
        raise ValueError("Check lock")
    return d


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    d = build(curve(args.directory / QD, QDSHA, "EMP10"))
    if args.write:
        with FILE.open("x") as handle:
            json.dump(d, handle, allow_nan=False, indent=2)
            handle.write("\n")
    if not same(d, read()):
        raise ValueError("Check numerical replay")
    for k, a in d["summaries"].items():
        print(
            k,
            round(a["area"], 3),
            *[
                round(a[j][field], 3)
                for j in ("first", "second")
                for field in ("hour", "peak")
            ],
        )
