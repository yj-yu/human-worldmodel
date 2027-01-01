"""Single-dose formulation transfer planned at 63f7e4f9.

Use the early test readings, the complete reference and no later test
measurements. Only historical group plasma means enter this experiment.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from pathlib import Path

import numpy as np

from . import exposure_carryover as d
from . import exposure_curated as source
from . import exposure_occasion as o
from .exposure_train import simplify

OUT = Path(__file__).with_name("exposure_reference_fit.json")
PLAN = "63f7e4f9fb9ae9dab4630863204cc93725fc889c"
DEVELOPMENT = "fa8475ee468494026ca2fc0db67d57dd77d8e65adb87721d81f66958b6454663"
REV = "14369f425c66c87e1a65e0aca561edc35fb839ea"
FILES = {
    "chen": {
        "reference": (
            "Chen2020_Fasting_R_EMP10",
            "7e981fc53bddd0a3f47809e79ac7b874184b3a8aef41c635712d8dc7e7fdd1b8",
        ),
        "test": (
            "Chen2020_Fasting_T_EMP10",
            "ca5d214fab5a8f725aa8d148e9e0e6ac4d078b5254f9f60ed2cd9e5fc839fb6d",
        ),
    },
    "jiang": {
        "reference": (
            "Jiang2023b_empagliflozin_ref",
            "b8e9f55dc5d07dde529c796526289a8f11a148f3ddef6535a3a031965c2db66d",
        ),
        "test": (
            "Jiang2023b_empagliflozin_test",
            "0741bf2d00d5df0337273169f79c2b81d7f728d176268ac4b25d8d98a23c186b",
        ),
    },
}
STARTS = ("primary", "alternative")
DEVIATION = (
    "The first two-start check did not agree before seeing the held-out means. "
    "Keep the original zero start as primary and freeze alternatives separately."
)
MG = {"chen": 10, "jiang": 25}
COUNTS = {"chen": {"reference": 30, "test": 29}, "jiang": {"reference": 27, "test": 27}}
UNIT = "mole/meter^3"
SCALE = source.m.MASS * 1000.0
SAMPLES = (1.0, 2.0)
GRID = d.GRID[1:]
NEUTRAL = "rif0"


def requests():
    if source.COMMIT != REV:
        raise ValueError("Curation revision")
    for case in FILES.values():
        for name, sha in case.values():
            path = name + ".tsv"
            yield path, source.BASE + name.split("_")[0] + "/datasets/" + path, sha


def rows(folder, k, arm):
    name, digest = FILES[k][arm]
    path = folder / (name + ".tsv")
    if path.is_symlink():
        raise ValueError("Expected regular file")
    data = path.read_bytes()
    source.check(data, digest)
    return csv.DictReader(data.decode().splitlines(), delimiter="\t")


def marker(row, k, arm):
    name, _ = FILES[k][arm]
    if (
        row.get("individual")
        or row["time_unit"] != "hr"
        or row.get("measurement_type", row.get("measurement")) != "concentration"
        or row["substance"] != "empagliflozin"
        or row["tissue"] != "plasma"
        or row["study"] + "_" + row["label"] != name
        or float(row["count"]) != COUNTS[k][arm]
        or row["mean_unit"].lower() != UNIT
    ):
        raise ValueError("Unexpected study descriptor")
    v = float(row["mean"])
    if not np.isfinite(v) or v < 0:
        raise ValueError("Missing or negative concentration")
    return v


def read_inputs(records, k, arm):
    if k not in FILES or arm not in FILES[k]:
        raise ValueError("Profile")
    raw = {}
    for row in records:
        h = source.clock(float(row["time"]))
        if arm == "test" and h not in SAMPLES:
            # Do not access the outcome column of any other record.
            continue
        if not 0 < h <= 24:
            continue
        v = marker(row, k, arm)
        if h in raw:
            raise ValueError("Two observations at the same time")
        if v > 0:
            raw[h] = v
    if not set(SAMPLES) <= raw.keys():
        raise ValueError("Unavailable early measurement")
    return dict(sorted(raw.items()))


def coefficient(terms):
    if not terms:
        raise ValueError("No development studies")
    a = np.array(terms, dtype=float)
    if (
        a.ndim != 2
        or a.shape[1] != 2
        or not np.isfinite(a).all()
        or (a[:, 1] < 0).any()
    ):
        raise ValueError("Invalid moment")
    top, bottom = a.sum(axis=0)
    return float(np.clip(top / bottom, 0.0, 1.0)) if bottom > 0 else 0.0


def learn():
    data = o.OUT.read_bytes()
    if hashlib.sha256(data).hexdigest() != DEVELOPMENT:
        raise ValueError("Development changed")
    m = json.loads(data)
    if m["plan"] != o.PLAN or set(m["cases"]) != {d.p.IDS[i] for i in o.CONTROLS}:
        raise ValueError("Development identity")
    products = {}
    for k, row in m["cases"].items():
        clock = np.asarray(row["hours"])
        within = (clock > 2) & (clock <= 24)
        fit = row["central"]
        y = row["observed"]
        e = np.log(np.array(y["control"]) / fit["control"])[within]
        z = np.log(np.array(y["combined"]) / fit["models"]["fixed"]["plasma"])[within]
        products[k] = [np.mean(e * z), np.mean(e * e)]
    return {
        "weight": coefficient(list(products.values())),
        "moments": products,
        "omit": {
            key: coefficient([v for k, v in products.items() if k != key])
            for key in products
        },
    }


def adjust(f, g, reference, weight):
    if not 0 <= weight <= 1:
        raise ValueError("Correction fraction")
    values = np.stack([f, g, reference]).astype(float)
    if (
        values.ndim != 2
        or not len(values[0])
        or not np.isfinite(values).all()
        or min(values.ravel()) <= 0
    ):
        raise ValueError("Invalid curves")
    target, base, measured = values
    return target * (measured / base) ** weight


def single(archive, mg, theta, clock, check=False):
    """One event, evaluated both spectrally and by summing positive transfers."""
    if (
        mg not in MG.values()
        or not np.isfinite(clock).all()
        or min(clock) <= 0
        or max(clock) > 24
    ):
        raise ValueError("Single event")
    op = d.rates(archive, NEUTRAL, theta)
    block = op[np.ix_(d.PARENT, d.PARENT)]
    w, v = np.linalg.eig(block)
    if np.max(w.real) >= 0:
        raise ArithmeticError("Parent survival")
    fraction = np.exp(clock[:, None] * w) @ (v[0, :] * np.linalg.inv(v)[:, d.V])
    if np.max(abs(fraction.imag)) > 1.0e-9 or np.min(fraction.real) <= 0:
        raise ArithmeticError("Not a concentration")
    if check:
        states = np.stack([o.STEP(op, h)[d.INDEX["input"]] for h in clock])
        if states.min() < 0:
            raise ArithmeticError("Negative state")
        np.testing.assert_allclose(states.sum(axis=1) * mg, mg, atol=1.0e-9, rtol=0)
        np.testing.assert_allclose(
            fraction.real, states[:, d.INDEX["vein"]], atol=1.0e-11, rtol=1.0e-7
        )
    return fraction.real * 1000 * mg / archive["systems"][NEUTRAL]["volumes"]["vein"]


def project(archive, mg, target):
    """Same penalties as d.project but no predose draw or earlier doses."""
    from scipy.optimize import least_squares

    if target.shape != GRID.shape or not np.isfinite(target).all() or min(target) <= 0:
        raise ValueError("Empirical trajectory")

    def cost(v):
        est = single(archive, mg, np.exp(v), GRID)
        return np.r_[
            np.log(est / target), (est - target) / max(target), 0.06 * v / d.SCALES
        ]

    def solve(start):
        out = least_squares(
            cost,
            start,
            jac="3-point",
            diff_step=0.0002,
            bounds=(-d.UPPER, d.UPPER),
            ftol=1.0e-10,
            xtol=1.0e-10,
            gtol=1.0e-9,
        )
        if not out.success:
            raise ArithmeticError(out.message)
        return out.x

    primary = solve(np.zeros(4))
    other = solve(np.array([-0.31, 0.28, -0.43, 0.46]))
    # The previous fifth-dose method used the zero start and asserted
    # agreement. These single-dose projections can have two minima.
    return {
        key: {"factors": np.exp(v), "objective": sum(cost(v) ** 2)}
        for key, v in zip(STARTS, [primary, other], strict=True)
    }


def forecasts(f, g, reference, weight, scale, empirical):
    return {
        "learned": adjust(f, g, reference, weight),
        "half": adjust(f, g, reference, 0.5),
        "fixed": f,
        "full": adjust(f, g, reference, 1.0),
        "copy": reference,
        "scaled": reference * scale,
        "empirical": empirical,
    }


def predict(archive, k, weight, raw_reference, early_test):
    if set(early_test) != set(SAMPLES) or not set(SAMPLES) <= set(raw_reference):
        raise ValueError("Input boundary")
    clock = np.array(sorted(raw_reference))
    observed = np.array([raw_reference[h] for h in clock]) * SCALE
    mg = MG[k]
    bank = d.fit.Bank("fast", mg)
    if not np.array_equal(bank.clock[:2], SAMPLES):
        raise ValueError("Changed early times")
    models = {}
    for name, row in (("reference", raw_reference), ("test", early_test)):
        values = [float(row[t] * SCALE) for t in SAMPLES]
        posterior = bank.update(values)
        design = posterior.mean(bank.design(GRID))
        choices = project(archive, mg, design)
        for result in choices.values():
            params = result["factors"]
            result["plasma"] = single(archive, mg, params, clock, check=True)
            matrix = d.rates(archive, NEUTRAL, params)
            tissue = np.stack([o.STEP(matrix, h)[d.INDEX["input"]] for h in clock]) * mg
            for out, state in [
                ("deep_mg", "deep"),
                ("other_mg", "other"),
                ("parent_urine_mg", "urine"),
            ]:
                result[out] = tissue[:, d.INDEX[state]]
        models[name] = {
            "early": values,
            "starts": choices,
            "empirical": posterior.mean(bank.design(clock)),
        }
    ratio = np.array(models["test"]["early"]) / models["reference"]["early"]
    scale = np.exp(np.mean(np.log(ratio)))
    all_fits = {
        test + "_" + ref: forecasts(
            models["test"]["starts"][test]["plasma"],
            models["reference"]["starts"][ref]["plasma"],
            observed,
            weight,
            scale,
            models["test"]["empirical"],
        )
        for test in STARTS
        for ref in STARTS
    }
    methods = all_fits.pop("primary_primary")
    return {
        "mg": mg,
        "hours": clock,
        "counts": COUNTS[k],
        "scale": scale,
        "models": models,
        "predictions": methods,
        "alternatives": all_fits,
        "reference": observed,
        "reference_raw": [raw_reference[h] for h in clock],
        "early_test_raw": [early_test[t] for t in SAMPLES],
    }


def generate(folder):
    archive = d.pinned()
    weight = learn()
    cases = {}
    for k in FILES:
        ref, test = [
            read_inputs(rows(folder, k, a), k, a) for a in ("reference", "test")
        ]
        cases[k] = predict(archive, k, weight["weight"], ref, test)
    meta = simplify(
        {
            "plan": PLAN,
            "deviation": DEVIATION,
            "revision": REV,
            "files": FILES,
            "source": archive["source"],
            "unit": UNIT,
            "conversion": SCALE,
            "development": DEVELOPMENT,
            "network": d.NETWORK,
            "prior": d.FILTER,
            "training": weight,
            "cases": cases,
        },
        10,
    )
    # Preserve the mol/m³ readings at source precision rather than rounding
    # them on the scale of the derived ng/mL concentrations.
    for k, v in cases.items():
        for key in ("reference_raw", "early_test_raw"):
            meta["cases"][k][key] = v[key]
    return meta


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--fetch", action="store_true")
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if args.fetch:
        source.fetch(args.folder, requests())
    out = generate(args.folder)
    if args.write:
        with OUT.open("x") as stream:
            json.dump(out, stream, ensure_ascii=False, allow_nan=False, indent=2)
            stream.write("\n")
    else:
        archived = json.loads(OUT.read_bytes())
        for k, row in out["cases"].items():
            ref = archived["cases"][k]
            for current, expected in [(row["predictions"], ref["predictions"])] + [
                (case, ref["alternatives"][key])
                for key, case in row["alternatives"].items()
            ]:
                for code, v in current.items():
                    np.testing.assert_allclose(v, expected[code], rtol=1e-5, atol=1e-5)
    print(out["training"])
    for k, row in out["cases"].items():
        print(k, row["models"]["test"]["early"], row["predictions"]["learned"][-1])


if __name__ == "__main__":
    main()
