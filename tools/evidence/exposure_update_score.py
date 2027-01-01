"""Score 180/240-minute forecasts with one additional observation at minute 150."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from statistics import mean

import numpy as np

from . import exposure_return_bounds as bounds
from . import exposure_update as fit
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
LOCK = "348798e360ced12282c45775014341a00b3a7f7a"
SHA = "d8c46d3df910ba8966161f6762bc1dabe2e4c11e10c2b5318c132738d8c3aed8"
LATER = {
    "control": [135.6298, 131.1788],
    "carrier": [125.0945, 139.7835],
    "placebo": [563.5, 561.0],
    "active": [558.0, 556.5],
    "all": [488.5, 582.0],
    "cc": [136.064, 145.1405],
    "tt_tc": [135.283, 142.5555],
    "ee": [384.1805, 394.5445],
    "kk": [389.127, 394.827],
}


def archive():
    if hashlib.sha256(fit.OUT.read_bytes()).hexdigest() != SHA:
        raise ValueError("Use the original minute-150 archive")
    z = json.loads(fit.OUT.read_text())
    if (
        z["plan"] != fit.PLAN
        or z["times"] != list(fit.TIMES)
        or set(z["groups"]) != set(LATER)
    ):
        raise ValueError("Check schedule and groups")
    return z


def cases(bank):
    rows = {}
    for k, v in bank["groups"].items():
        study = v["study"]
        if v["centers"] != fit.EARLY[study][k]:
            raise ValueError("Check extraction")
        target = fit.convert(study, k, LATER[k])
        errors = {m: fit.dev.residuals(z, target) for m, z in v["pred"].items()}
        rows[k] = {
            "study": study,
            "early": v["early"],
            "target": target,
            "errors": errors,
            "mae": {m: mean(map(abs, u)) for m, u in errors.items()},
        }
    return rows


def comparison(rows):
    methods = fit.dev.summarize(rows)
    primary = methods[fit.KEY]
    beats = {
        m: primary["pooled"]["mae"] < methods[m]["pooled"]["mae"] - 1e-9
        for m in fit.REF
    }
    per = {
        k: v["mae"] < methods["straight"]["studies"][k]["mae"] - 1e-9
        for k, v in primary["studies"].items()
    }
    return {
        "methods": methods,
        "wins": per,
        "beats": beats,
        "passes": all(beats.values()) and 2 * sum(per.values()) > len(per),
    }


def screens(bank, rows):
    def predictions(method):
        return {
            k: v["target"]
            if method == "observed"
            else bank["groups"][k]["pred"][method]
            for k, v in rows.items()
        }

    result = {}
    for method in ["observed", *next(iter(rows.values()))["errors"]]:
        levels = predictions(method)
        result[method] = {
            "below_fasting": [
                k for k, v in levels.items() if v[1] < rows[k]["early"][0] - 1e-9
            ],
            "outside_70_400": [
                [k, t, value]
                for k, z in levels.items()
                for t, value in zip(fit.TARGET, z, strict=True)
                if not 70 <= value <= 400
            ],
            "active_minus_placebo": fit.dev.residuals(
                levels["active"], levels["placebo"]
            ),
        }
    return result


def maps():
    """Two errors as linear combinations of G0, G120, G150, G180, G240."""
    g0, g120, g150, g180, g240 = np.eye(5)
    slope = (g0 - g120) / 120
    return {
        fit.KEY: np.array([g150 + 30 * slope - g180, g150 + 90 * slope - g240]),
        "straight": np.array([(g0 + g120) / 2 - g180, g0 - g240]),
        "restart": np.array([(g0 + 2 * g150) / 3 - g180, g0 - g240]),
        "hold": np.array([g150 - g180, g150 - g240]),
    }


def stress(bank, rows):
    """Keep the conditioning and scoring shifts common across methods."""
    jac = maps()
    ranges = {}
    for method in fit.REF:
        cases = {}
        for k, z in rows.items():
            radius = bank["groups"][k]["margin"]
            y = np.array(z["early"] + z["target"])
            a, b = jac[fit.KEY], jac[method]
            u, v = a @ y, b @ y
            for actual, m in [(u, fit.KEY), (v, method)]:
                if max(abs(actual - z["errors"][m])) > 1e-8:
                    raise ArithmeticError("Inconsistent contrasts")
            high, x = bounds.maximize(u, v, a, b, radius)
            negative, w = bounds.maximize(v, u, b, a, radius)
            cases[k] = {
                "study": z["study"],
                "gap": [-negative, high],
                "witness": [w, x],
            }
        ranges[method] = {
            "cases": cases,
            **bounds.aggregate(cases),
            "without_tcf": bounds.aggregate(no_tcf(cases))["pooled"],
        }
    return ranges


def no_tcf(rows):
    return {k: z for k, z in rows.items() if z["study"] != "tcf"}


def historical(bank, rows):
    """Post hoc propagation of observed development misses, per horizon.

    Conditioning is not exchangeable across populations. This intentionally
    gives no probabilistic coverage and is not a clinical risk estimate.
    """
    archive = bank["development"]["folds"]
    errors = np.array(
        [v[fit.KEY] for study in archive.values() for v in study["errors"].values()]
    )
    bounds = np.vstack((np.min(errors, axis=0), np.max(errors, axis=0)))
    cases = {}
    for k, z in rows.items():
        forecast = np.array(bank["groups"][k]["pred"][fit.KEY])
        low, high = forecast - bounds[::-1]
        cases[k] = {
            "low": low,
            "high": high,
            "contains": [
                bool(a <= y <= b)
                for a, y, b in zip(low, z["target"], high, strict=True)
            ],
        }
    return {"development_range": bounds, "cases": cases}


def evaluate():
    bank = archive()
    rows = cases(bank)
    summary = comparison(rows)
    return {
        "archive": LOCK,
        "sha256": SHA,
        "late_centers": LATER,
        "cases": rows,
        **summary,
        "without_tcf": comparison(no_tcf(rows)),
        "without_villareal": comparison(
            {k: v for k, v in rows.items() if v["study"] not in ("kir", "tcf")}
        ),
        "historical": historical(bank, rows),
        "screen": screens(bank, rows),
        "joint_bounds": stress(bank, rows),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    a = parser.parse_args()
    z = simplify(evaluate())
    a.out.write_text(json.dumps(z, allow_nan=False, indent=2) + "\n")
    print(
        "passes", z["passes"], z["wins"], "without TCF7L2", z["without_tcf"]["passes"]
    )
    for k, v in z["methods"].items():
        print(
            k,
            round(v["pooled"]["mae"], 3),
            *[round(w["mae"], 3) for w in v["studies"].values()],
        )
    for k, r in z["joint_bounds"].items():
        print(k, "gap bounds", r["pooled"], "without TCF7L2", r["without_tcf"])
