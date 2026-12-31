"""Fit pre-drink NN and linear quantiles, followed by one width calibration.
Usage is documented in LOAD_FORECAST.md. Row-level outputs are not exported.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import load_forecast_data as data
from . import load_forecast_fit as model
from . import load_forecast_scores as scores

FIT = data.HERE / "load_forecast_fit.json"
REPORT = data.HERE / "load_forecast_results.json"


def train(surveys, keys="EFG", verbose=False):
    # Keep the calibration cycle out of the optimizer. This accepts
    # exactly the locked training releases or their deletion subsets.
    if keys not in ("EFG", "FG", "EG", "EF"):
        raise ValueError("Invalid training cycles")
    x, y, w = data.pool(surveys, keys)
    fit = {
        "version": 1,
        "plan": data.PLAN,
        "cycles": list(keys),
        "calibration": "H",
        "features": ["fasting_mg_dl", "age_years", "bmi_kg_m2", "hba1c_percent"],
        "center": model.OFFSETS.tolist(),
        "scale": model.SCALES.tolist(),
        "clip": 5,
        "target": [120, 40],
        "width": model.WIDTH,
        "levels": model.LEVELS.tolist(),
        "seeds": list(model.SEEDS),
        "median": model.quantile(y, w, 0.5),
        "models": {},
    }
    for k in model.FEATURES:
        if verbose:
            print(f"Fit {keys} / {k}", flush=True)
        fit["models"].update(model.fit(x, y, w, k))
    cal = surveys["H"]
    for v in fit["models"].values():
        q, _ = model.predict(v, cal.x)
        v["factor"] = model.multiplier(q, cal.y, cal.weight)
    return fit


def validate(saved, new):
    if isinstance(new, dict):
        if set(saved) != set(new):
            raise ValueError("Keys changed")
        for key, v in new.items():
            validate(saved[key], v)
    elif isinstance(new, list):
        for x, y in zip(saved, new, strict=True):
            validate(x, y)
    elif isinstance(new, float):
        if not np.isclose(saved, new, rtol=1e-6, atol=1e-6):
            raise ValueError("Values changed")
    elif new != saved:
        raise ValueError("Mismatch")


def evaluate(surveys, counts, external, fit_model=train):
    fit = fit_model(surveys, "EFG", True)
    report = {
        "plan": data.PLAN,
        "counts": counts,
        "clock": {
            k: {
                "median": model.quantile(s.minute, s.weight, 0.5),
                "near": int(np.sum(np.abs(s.minute - 120) <= 5)),
            }
            for k, s in surveys.items()
        },
    }
    raw = surveys["I"]
    report.update(scores.evaluate(fit, raw, surveys["H"]))
    test = raw.bridge()
    report["omit"] = {}
    for key in "EFG":
        v = fit_model(surveys, "EFG".replace(key, ""), True)
        report["omit"][key] = scores.compare(
            v, test.x, test.y, test.weight, detail=False
        )
    report["external"] = {
        name: scores.compare(fit, x, y, np.ones(len(y)))
        for name, (x, y) in external.items()
    }
    return fit, report


def write(path, data, check):
    encoded = json.dumps(data, sort_keys=True, allow_nan=False, indent=2) + "\n"
    if check:
        validate(json.loads(path.read_text()), json.loads(encoded))
    else:
        path.write_text(encoded)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("challenges", type=Path)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--download", action="store_true")
    a = parser.parse_args()
    surveys, counts = {}, {}
    for key in data.RELEASES:
        surveys[key], counts[key] = data.load(a.folder, key, a.download)
    fit, report = evaluate(surveys, counts, data.external(a.challenges))
    write(FIT, fit, a.check)
    write(REPORT, report, a.check)
    print(report["main"]["pairs"]["body_net-fasting_net"])


if __name__ == "__main__":
    main()
