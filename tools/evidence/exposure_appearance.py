"""Fixed two-hour oral interaction forecasts. See EXPOSURE_APPEARANCE_PLAN.md.

No later Day 10 values or endpoint comparisons are used in this module.
Requires SciPy to regenerate, NumPy only to read and evaluate the archive.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import exposure_circulation as c
from . import exposure_profiles as p
from .exposure_train import simplify

OUT = Path(__file__).with_name("exposure_appearance_fit.json")
PLAN = "40ff01cc762b1edad9bef2a896d3f811887c33a4"
PANEL = "fi13171293.pdf"
# Sheng et al. DOI 10.2147/DDDT.S588573 Fig 2a embedded object 74.
# Blue squares, centers from visible edges, width 31. The last three
# means also agree to 1 pixel with paired SD ticks in linear units.
EARLY_BLUE = [917, 690, 645, 615]
SHIFT = (-12, -6, 0, 6, 12)  # Day 10 minus Day 1 in pixels
PAIRS = ("rif", "prob", "gem", "vera", "sheng")
MODELS = {
    "reference": "",
    "entry": "f",
    "timing": "s",
    "distribution": "sq",
    "timing_entry": "sf",
}
STRENGTH = {"s": 0.35, "q": 0.35, "f": 0.18}
LIMIT = {"s": 2.0, "q": 2.0, "f": 1.5}
I = c.INDEX
V = I["vein"]
L = I["liver"]
G = I["liverEG"]
N = len(I)
PEAK_GRID = 0.005


def pixels(y):
    return 10 ** ((1709.0 - np.asarray(y, dtype=float)) / 513.9)


def input_only(pair, groups, dy=0):
    """Keep study clocks. Read observed concentrations only through two hours."""
    if pair not in PAIRS or dy not in SHIFT or (dy and pair != "sheng"):
        raise ValueError("Unsupported profile")
    if pair == "sheng":
        if p.CAL[1] != (74, 410.5, 32.13, 1709.0, 513.9, 6.0) or p.Y[1][:4] != [
            851,
            728,
            668,
            639,
        ]:
            raise ValueError("Changed Day 1 calibration")
        hours = list(p.CLOCK[1])
        early = pixels(np.array(EARLY_BLUE) + dy) / pixels(p.Y[1][:4])
        return "gem0", "gem0", 10.0, np.array(hours), early
    base = pair + "0"
    a, b = groups[base], groups[pair]
    if a["mg"] != b["mg"] or a["meal"] != b["meal"] or a["study"] != b["study"]:
        raise ValueError("Mismatched arms")
    clocks = [(set(v["early"]) | set(v["later"])) for v in (a, b)]
    hours = sorted(t for t in clocks[0] & clocks[1] if t > 0)
    ratio = [b["early"][h] / a["early"][h] for h in hours if h <= 2]
    return base, pair, a["mg"], np.array(hours), np.array(ratio)


def generator(a, key, params):
    """Row generator per hour. Lift every new outgoing rate from the diagonal."""
    if set(params) - set(LIMIT) or any(
        not 1 / LIMIT[k] - 1e-12 <= v <= LIMIT[k] + 1e-12 for k, v in params.items()
    ):
        raise ValueError("Factor outside protocol")
    s, q, f = (params.get(k, 1.0) for k in "sqf")
    m = c.matrix(a, key) * 60
    np.fill_diagonal(m, 0.0)
    i, j, k = (I[u] for u in ("lumen", "gut", "gut0"))
    m[I["input"], i] *= s
    total = m[i, j] + m[i, k]
    entry = m[i, j] * f
    if not 0 < entry < total:
        raise ValueError("Nonphysical split")
    m[i, j], m[i, k] = entry * s, (total - entry) * s
    m[I["rest"], I["other"]] *= q
    np.fill_diagonal(m, -m.sum(axis=1))
    return m


def _extra(m):
    # One auxiliary integral, excluded from mass, for venous AUC.
    mat = np.zeros((N + 1, N + 1))
    mat[:N, :N] = m
    mat[V, N] = 1.0
    return mat


def _dynamic(mat, activity):
    # Starting generator for the released 0.35 rifampicin system.
    r = mat[L, G] / c.t.FIXED["released"] * activity
    delta = r - mat[L, G]
    mat[L, L] -= delta
    mat[L, G] = r


def propagate(m, hours, dynamic, refine=1):
    """Exponentiate a 31-species system plus one reward. Midpoint driver."""
    from scipy.linalg import expm

    if (
        not len(hours)
        or not np.isfinite(hours).all()
        or min(hours) <= 0
        or np.any(np.diff(hours) <= 0)
    ):
        raise ValueError("Expected ascending positive hours")
    knots = set(hours)
    if dynamic:
        for start, end, per in (
            (0, 4, 200),
            (4, 12, 50),
            (12, 24, 20),
            (24, 60, 5),
            (60, 240, 1),
        ):
            if start < hours[-1]:
                h = per * refine
                knots.update(
                    np.arange(start * h + 1, int(min(end, hours[-1]) * h) + 1) / h
                )
    t = np.array(sorted(knots))
    dt = np.diff(t, prepend=0.0)
    act = c.t.activity("transient", t - dt / 2) if dynamic else np.ones_like(dt)
    # Reuse equal intervals for the peak grid and constant tail.
    unique, lookup = np.unique(
        np.stack((np.round(dt, 12), act), axis=1), axis=0, return_inverse=True
    )
    z = _extra(m)
    transitions = []
    for width, value in unique:
        mat = z.copy()
        if dynamic:
            _dynamic(mat, value)
        transitions.append(expm(mat * width))
    rows = np.zeros((len(t) + 1, N + 1))
    rows[0, I["input"]] = 1
    for i, index in enumerate(lookup):
        rows[i + 1] = rows[i] @ transitions[index]
    prob = rows[:, :N]
    if (
        not np.isfinite(rows).all()
        or np.min(prob) < -1e-12
        or np.max(abs(prob.sum(axis=1) - 1)) > 2e-8
    ):
        raise ArithmeticError("Mass discrepancy")
    return rows[1 + np.searchsorted(t, hours)]


def independent(m, hours, dynamic):
    """Adaptive implicit/stiff ODE cross-check, no transition caching."""
    from scipy.integrate import solve_ivp

    z = _extra(m)
    init = np.zeros(N + 1)
    init[0] = 1.0

    def rhs(t, y):
        d = y @ z
        if dynamic:
            increment = (
                y[L] * m[L, G] * (float(c.t.activity("transient", t)) / 0.35 - 1.0)
            )
            d[L] -= increment
            d[G] += increment
        return d

    sol = solve_ivp(
        rhs, (0, hours[-1]), init, t_eval=hours, method="LSODA", rtol=2e-10, atol=5e-14
    )
    if not sol.success:
        raise ArithmeticError(sol.message)
    return sol.y.T


def plasma(a, key, mg, y):
    return y[:, V] * mg * 1000 / a["systems"][key]["volumes"]["vein"]


def calibrate(a, key, mg, hours, observed, denominator, model):
    from scipy.optimize import least_squares

    if (
        not 3 <= len(hours) == len(observed) == len(denominator)
        or np.any(hours > 2)
        or min(hours) <= 0
        or np.any(np.diff(hours) <= 0)
        or not np.isfinite([hours, observed, denominator]).all()
        or np.min([observed, denominator]) <= 0
    ):
        raise ValueError("Use only matched first two hours")
    columns = MODELS[model]
    if not columns:
        return {}, []
    widths = np.array([STRENGTH[k] for k in columns])
    bounds = np.log([LIMIT[k] for k in columns])

    def factors(v):
        return dict(zip(columns, np.exp(v), strict=True))

    def residual(v):
        m = generator(a, key, factors(v))
        pred = plasma(a, key, mg, propagate(m, hours, key == "rif"))
        return np.r_[np.log(pred / denominator / observed) / 0.15, v / widths]

    def jac(v):
        # A fixed step avoids cancellation in the stiff matrix exponential.
        cols = []
        for d in np.eye(len(columns)) * 1e-4:
            upper, lower = np.minimum(bounds, v + d), np.maximum(-bounds, v - d)
            cols.append((residual(upper) - residual(lower)) / np.sum(upper - lower))
        return np.column_stack(cols)

    def solve(v):
        fit = least_squares(
            residual,
            v,
            jac=jac,
            bounds=(-bounds, bounds),
            ftol=1e-10,
            xtol=1e-9,
            gtol=1e-8,
        )
        if not fit.success:
            raise ArithmeticError(fit.message)
        return fit.x

    primary = solve(np.zeros(len(columns)))
    check = solve(bounds * 0.57 * np.array([-1, 1][: len(columns)]))
    if np.max(abs(check - primary)) > 3e-5:
        raise ArithmeticError((key, model, primary, check))
    return factors(primary), [
        k
        for k, u, b in zip(columns, primary, bounds, strict=True)
        if abs(abs(u) - b) < 1e-5
    ]


def profile(a, key, mg, hours, params, dynamic=False, check=True, legacy=None):
    grid = np.unique(np.r_[hours, np.arange(1, 2401) / 200, 240.0])
    m = generator(a, key, params)
    y = propagate(m, grid, dynamic)
    pc = plasma(a, key, mg, y)
    j = np.searchsorted(grid, hours)
    peak = int(pc.argmax())
    if grid[peak] >= 12:
        raise ArithmeticError("Check peak grid")
    if check:
        sample = np.r_[hours, 240.0]
        alt = independent(m, sample, dynamic)
        here = y[np.searchsorted(grid, sample)]
        np.testing.assert_allclose(here, alt, atol=3e-6, rtol=4e-5)
        np.testing.assert_allclose(
            plasma(a, key, mg, here), plasma(a, key, mg, alt), rtol=4e-5, atol=1e-6
        )
        if dynamic:
            tight = propagate(m, sample, True, refine=2)
            if (
                abs(tight - alt).max() > 1.0e-6
                or abs(tight - alt).max() > abs(here - alt).max() * 0.35
            ):
                raise ArithmeticError("Refinement")
    if legacy:
        ref = c.t.read_profiles()["profiles"][legacy]
        np.testing.assert_allclose(pc[peak], ref["continuous_peak"], atol=0.004)
        np.testing.assert_allclose(
            y[-1, N] * mg * 1000 / a["systems"][key]["volumes"]["vein"],
            ref["auc"],
            atol=0.02,
        )
    return {
        "plasma": pc[j],
        "parent_percent": 100 * y[j, I["urine"]],
        "peak": pc[peak],
        "hour": grid[peak],
        "auc": y[-1, N] * mg * 1000 / a["systems"][key]["volumes"]["vein"],
    }


def forecast(a, inputs, pair, check=True):
    base, key, mg, hours, early = inputs
    if key == "rif" and a["systems"][key]["activity"] != 0.35:
        raise ValueError("Changed reference activity")
    cut = hours <= 2
    control = profile(
        a, base, mg, hours, {}, check=check, legacy="control" if pair == "rif" else None
    )
    models = {}
    for name in [*MODELS, *(["released"] if pair == "rif" else [])]:
        dynamic = pair == "rif" and name != "released"
        params, hits = (
            calibrate(a, key, mg, hours[cut], early, control["plasma"][cut], name)
            if name != "released"
            else ({}, [])
        )
        legacy = (
            ("transient" if dynamic else "released")
            if pair == "rif" and not params
            else None
        )
        partner = profile(
            a, key, mg, hours, params, dynamic=dynamic, check=check, legacy=legacy
        )
        if name == "entry":
            for field in ("plasma", "parent_percent", "auc"):
                np.testing.assert_allclose(
                    partner[field], models["reference"][field] * params["f"], rtol=1e-8
                )
        models[name] = {
            "factors": params,
            "limits": hits,
            **partner,
            "ratio": partner["plasma"] / control["plasma"],
            "peak_ratio": partner["peak"] / control["peak"],
            "auc_ratio": partner["auc"] / control["auc"],
        }
    models["unit"] = {"ratio": np.ones_like(hours)}
    models["last"] = {"ratio": np.full(len(hours), early[-1])}
    return {
        "baseline": base,
        "network": key,
        "mg": mg,
        "hour": hours,
        "early": early,
        "control": control,
        "models": models,
    }


def generate():
    a = c.load()
    d = c.x.groups()
    all_pairs = {k: forecast(a, input_only(k, d), k) for k in PAIRS}
    shifts = {}
    for shift in SHIFT:
        if shift:
            f = forecast(a, input_only("sheng", {}, shift), "sheng", check=False)
            shifts[str(shift)] = {
                k: {
                    "ratio": v["ratio"],
                    "factors": v.get("factors", {}),
                    "limits": v.get("limits", []),
                }
                for k, v in f["models"].items()
            }
    return simplify(
        {
            "plan": PLAN,
            "release": a["release"],
            "attribution": a["source"],
            "source": {
                "doi": "10.2147/DDDT.S588573",
                "sha256": p.SHA[PANEL],
                "panel": "2a",
                "early_pixels": [p.Y[1][:4], EARLY_BLUE],
            },
            "cases": all_pairs,
            "shifted": shifts,
        },
        n=7,
    )


def same(new, saved):
    if isinstance(saved, dict):
        if set(saved) != set(new):
            raise ValueError("Changed keys")
        for k, v in saved.items():
            same(new[k], v)
    elif isinstance(saved, list) and saved and isinstance(saved[0], list):
        for u, v in zip(new, saved, strict=True):
            same(u, v)
    elif isinstance(saved, (float, int)) or (
        isinstance(saved, list) and saved and isinstance(saved[0], (float, int))
    ):
        np.testing.assert_allclose(new, saved, rtol=1e-5, atol=2e-6)
    elif new != saved:
        raise ValueError("Forecast labels changed")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    options = parser.add_mutually_exclusive_group(required=True)
    options.add_argument("--check", action="store_true")
    options.add_argument("--write", action="store_true")
    args = parser.parse_args()
    data = generate()
    if args.write:
        # This is a historical forecast. Never silently replace a saved file.
        with OUT.open("x") as stream:
            stream.write(
                json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
            )
    else:
        same(data, json.loads(OUT.read_text()))
    for k, v in data["cases"].items():
        print(k, v["early"], v["models"]["distribution"]["factors"])


if __name__ == "__main__":
    main()
