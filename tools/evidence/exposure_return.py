"""Fit a shared second-order return and freeze five-point OGTT forecasts.

Use only the two development score archives and the early coordinates below.
No dose inputs or implied drug effects. See EXPOSURE_RETURN_PLAN.md.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np

from . import exposure_mixture_score as ext
from .exposure_train import simplify

f = ext.f
PLAN = "6d842484c10059665691236d1030d57b273d9bb1"
OUT = Path(__file__).with_name("exposure_return_fit.json")
KEY = "damped"
ETAS = {KEY: 0.5, "secant": 0.0, "quadratic": 1.0}
HOURS = tuple((m - 120) / 60 for m in f.TIMES[5:])
MMOL = 18.0156
# Origins extrapolated to 0 mmol/L. PDF points or pixel edge coordinates.
# The uncertainty column is mg/dL, including the conversion of ±3 pixels.
SOURCES = {
    "japan": {
        "pmid": "39592886",
        "panel": "2a",
        "units": "pt",
        "origin": 127.04767,
        "scale": (127.04767 - 69.18867) / 25,
        "margin": 2.0,
        "file": "PMC11701202.1/PMC11701202.1.pdf",
        "sha256": "d464c30ec8eb540182aaf5e5c0bb85e2964fa69f60a2833dfb43e1de2f84684f",
    },
    "dundee": {
        "pmid": "33693776",
        "panel": "2a",
        "units": "px",
        "origin": 494.4,
        "scale": 20.33,
        "margin": 3 * MMOL / 20.33,
        "file": "PMC8692237.1/dgab151_fig2.jpg",
        "sha256": "7a3861a00dff3e5a878bd1c8f0ea628a1379e85977ac8a58dd636246ebd5e194",
    },
    "diet": {
        "pmid": "36061897",
        "panel": "1a",
        "units": "px",
        "origin": 793.8,
        "scale": 31.99,
        "margin": 3 * MMOL / 31.99,
        "file": "PMC9437620.1/PMC9437620.1.pdf",
        "sha256": "30491396ce84d0cc40fc9d22d46d208ca44a3fd1c536893cc61576a46676547b",
        "image_sha256": "eea6905cb905e02ac7ddd17828c5cb97977c070640cef4e6fd08a93bb2b0381e",
    },
}
Y = {
    "japan": {
        "imeg0": [105.3515, 93.683, 85.101, 82.352, 82.111],
        "imeg12": [107.424, 96.769, 90.308, 88.476, 89.006],
        "imeg24": [107.858, 98.842, 92.526, 90.405, 91.369],
        "met0": [104.628, 92.815, 83.654, 81.918, 82.0155],
        "met12": [107.858, 96.817, 92.188, 91.224, 91.706],
        "met24": [108.195, 96.431, 91.031, 88.717, 89.729],
    },
    "dundee": {
        # Solid oral paths only. At 30 min in particular the dashed blue
        # intravenous path is lower on the page than the target.
        "control": [344.5, 246.5, 177.5, 173.0, 192.0],
        "glic": [356.0, 267.5, 207.0, 195.5, 215.5],
    },
    "diet": {
        # Open circles and filled squares. The baseline markers at 90 and
        # 120 min overlap. Each retains visible corners or arcs and whiskers.
        "cd0": [511.5, 375.0, 271.5, 234.5, 262.5],
        "cd6": [571.5, 456.0, 367.0, 349.5, 367.5],
        "crhp0": [516.5, 372.5, 262.0, 234.0, 262.0],
        "crhp6": [577.5, 451.5, 347.0, 311.0, 344.5],
    },
}


def verify_sources(directory):
    """Optional offline provenance check. Source graphics are not vendored."""
    for record in SOURCES.values():
        p = directory / record["file"]
        if hashlib.sha256(p.read_bytes()).hexdigest() != record["sha256"]:
            raise ValueError(f"Check panel version in {p.name}")


def values(study, centers):
    axis = SOURCES[study]
    return [(axis["origin"] - v) * MMOL / axis["scale"] for v in centers]


def solve(early, omega, zeta, eta):
    """Exact constant-coefficient propagator. Rows must end at minute 120."""
    from scipy.linalg import expm

    y = np.asarray(early, dtype=float)
    if y.ndim != 2 or y.shape[1] != 5 or not len(y) or not np.isfinite(y).all():
        raise ValueError("Expected five finite levels per row")
    if not (0.25 <= omega <= 3 and 0.03 <= zeta <= 2 and 0 <= eta <= 1):
        raise ValueError("Outside return fit bounds")
    x = y[:, 4] - y[:, 0]
    v = 2 * (y[:, 4] - y[:, 3]) + eta * (y[:, 4] - 2 * y[:, 3] + y[:, 2])
    state = np.column_stack([x, v])
    mat = np.array([[0.0, 1.0], [-omega * omega, -2 * zeta * omega]])
    transfer = np.column_stack([expm(mat * t)[0] for t in HOURS])
    return y[:, 0, None] + state @ transfer


def learn(train, eta):
    from scipy.optimize import least_squares

    def residual(z):
        return (solve(train[:, :5], *z, eta) - train[:, 5:]).ravel()

    fits = [
        least_squares(
            residual,
            [w, 0.5],
            bounds=([0.25, 0.03], [3.0, 2.0]),
            xtol=1e-12,
            ftol=1e-12,
            gtol=1e-12,
        )
        for w in (0.5, 1.0, 2.5)
    ]
    if not all(v.success for v in fits):
        raise ArithmeticError("Check development fit")
    best = min(fits, key=lambda a: a.cost)
    return {"omega": float(best.x[0]), "zeta": float(best.x[1]), "eta": eta}


def development():
    source = {"liu": ext.dev.OBS, "chen": ext.evaluate()["observed"]}
    banks = {name: np.array(list(curves.values())) for name, curves in source.items()}
    joint = np.concatenate(list(banks.values()))

    def trial(a, b, eta):
        params = learn(a, eta)
        errors = solve(b[:, :5], **params) - b[:, 5:]
        return {
            "params": params,
            "errors": errors,
            "mae": np.mean(abs(errors)),
            "bias": np.mean(errors),
        }

    return {
        "order": {k: list(data) for k, data in source.items()},
        "joint": {k: trial(joint, joint, eta) for k, eta in ETAS.items()},
        "transfer": {
            held: {k: trial(banks[train], banks[held], eta) for k, eta in ETAS.items()}
            for train, held in (("liu", "chen"), ("chen", "liu"))
        },
    }


def forecast(early, params, weight):
    if (
        len(early) != 5
        or not all(math.isfinite(t) and 0 <= t < 900 for t in early)
        or not 70 <= early[0] <= 220
    ):
        raise ValueError("Expected observed OGTT through 120 min")
    calibrated = ext.fit.fit(early, weight)
    paths = {name: z["samples"][5:] for name, z in calibrated.items()}
    paths.update({name: solve([early], **p)[0].tolist() for name, p in params.items()})
    end = early[-1]
    paths.update(
        {
            "hold": [end] * 3,
            "straight": [end + t * (early[0] - end) / 2 for t in HOURS],
            "slope": [end + 2 * t * (end - early[-2]) for t in HOURS],
        }
    )
    return paths, {k: calibrated[k] for k in f.METHODS}


def evaluate():
    weight = ext.fit.learn()
    if abs(weight - 0.6022417895) > 1e-9:
        raise ValueError("Expected the archived mixture")
    dev = development()
    params = {k: d["params"] for k, d in dev["joint"].items()}
    fits = {}
    for study, groups in Y.items():
        margin = SOURCES[study]["margin"]
        for group, centers in groups.items():
            early = values(study, centers)
            paths, details = forecast(early, params, weight)
            shifts = []
            for j, t in enumerate(f.TIMES[:5]):
                for shift in (-margin, margin):
                    changed = early.copy()
                    changed[j] += shift
                    shifted, _ = forecast(changed, params, weight)
                    shifts.append({"minute": t, "offset": shift, "late": shifted})
            fits[group] = {
                "study": study,
                "centers": centers,
                "early": early,
                "late": paths,
                "mechanisms": details,
                "shifted": shifts,
            }
            print(study, group, paths[KEY], flush=True)
    return {
        "plan": PLAN,
        "times": f.TIMES,
        "sources": SOURCES,
        "weight": weight,
        "development": dev,
        "fits": fits,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--source-dir", type=Path)
    args = parser.parse_args()
    if args.source_dir:
        verify_sources(args.source_dir)
    args.out.write_text(
        json.dumps(simplify(evaluate(), n=11), indent=2, allow_nan=False) + "\n"
    )
