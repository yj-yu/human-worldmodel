"""Compare an apartment-specific shoe pitch with the transferred lab fit.

See HOME_PEDAL_PROTOCOL.md. Only aggregate parameters and errors leave the fit.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import pedal as P
else:
    import pedal as P

PROTOCOL = "cd6710a06c30001701626fee260cb2d2ddf00c1c"
RESULT = Path(__file__).with_name("home_pedal_results.json")
THIGH, SHANK = 0.441, 0.433
SEED = 20261223
BOOTSTRAPS = 20_000
STEPS = 36_000


def apartment(params, phase=P.PHASE):
    """Return sagittal hip/ankle, 3D knee, shoe pitch (deg) and reach (m).

    Input phase follows the source. The final parameter shifts the crank,
    not the shoe series. Axes below are outward, up and forward.
    """
    theta = phase + np.deg2rad(params[-1])
    pitch = params[:-1] @ P.basis(phase, 3)
    beta = np.deg2rad(pitch)
    x = 0.150 - 0.088
    u = -0.759 + 0.166 * np.cos(theta) + 0.111 * np.cos(beta) - 0.106 * np.sin(beta)
    v = 0.175 + 0.166 * np.sin(theta) - 0.111 * np.sin(beta) - 0.106 * np.cos(beta)
    r2 = x * x + u * u + v * v
    # The knee lies on the intersection of the two spheres about hip and
    # ankle. Match the forward and outward bias used by HomeGait.articulate.
    c = (THIGH**2 - SHANK**2 + r2) / (2 * r2)
    dot = (0.118 * x + v) / r2
    nx, ny, nz = 0.118 - x * dot, -u * dot, 1 - v * dot
    mag = np.sqrt(np.maximum(0, THIGH**2 - c * c * r2) / (nx * nx + ny * ny + nz * nz))
    ky, kz = c * u + mag * ny, c * v + mag * nz
    hip, shin = np.arctan2(kz, -ky), np.arctan2(v - kz, ky - u)
    knee = np.arccos(np.clip((r2 - THIGH**2 - SHANK**2) / (2 * THIGH * SHANK), -1, 1))
    return np.rad2deg(np.stack([hip, knee, beta - shin])), pitch, np.sqrt(r2)


def solve(target, fixed=None):
    """Fit seven pitch coefficients and a phase, or just the phase."""
    from scipy.optimize import least_squares

    def outside(v, lo, hi):
        return v - np.clip(v, lo, hi)

    def unpack(x):
        return x if fixed is None else np.r_[fixed[:-1], x]

    def residual(x):
        q, pitch, r = apartment(unpack(x))
        return np.concatenate(
            [
                *list(P.relative(q) - target),
                0.18 * (pitch + 8),
                2 * outside(pitch, -35, 15),
                2 * outside(q[1], 18, 125),
                2000 * outside(r, abs(THIGH - SHANK), THIGH + SHANK),
            ]
        )

    start = np.array([-8.0] + [0.0] * 7) if fixed is None else fixed[-1:]
    upper = np.r_[np.full(len(start) - 1, np.inf), 30.0]
    result = least_squares(
        residual, start, bounds=(-upper, upper), ftol=1e-11, xtol=1e-11
    )
    if not result.success:
        raise ValueError("Apartment fit failed")
    return unpack(result.x)


def fit(target):
    transfer = P.solve(target, display=True)[2:]
    return {
        "transfer": transfer,
        "apartment": solve(target),
        "phase_only": solve(target, transfer),
        "flat": solve(target, np.zeros(8)),
    }


def predictions(sample, omit):
    """Every component, including the transferred linkage, is refitted."""
    target = np.delete(sample, omit, axis=0).mean(axis=0)
    return {
        **{k: P.relative(apartment(params)[0]) for k, params in fit(target).items()},
        "free": target @ P.ANALYZE @ P.BASIS,
    }


def evaluate(sample):
    folds = []
    for i, test in enumerate(sample):
        pred = predictions(sample, i)
        folds.append({k: np.abs(q - test).mean(axis=1) for k, q in pred.items()})
    return {k: np.stack([row[k] for row in folds]) for k in folds[0]}


def summarize(errors):
    means = {}
    for k, e in errors.items():
        avg = e.mean(axis=0)
        means[k] = dict(
            zip(P.JOINTS, avg.tolist(), strict=True), combined=float(avg.mean())
        )
    n = len(errors["transfer"])
    draws = np.random.default_rng(SEED).integers(n, size=(BOOTSTRAPS, n))

    def compare(a, b):
        delta = errors[a][:, 1] - errors[b][:, 1]
        limits = np.quantile(delta[draws].mean(axis=1), [0.025, 0.975])
        return {
            "difference": float(delta.mean()),
            "smaller": int((delta < 0).sum()),
            "limits": limits.tolist(),
        }

    return {
        "mae_degrees": means,
        "paired_knee_degrees": {
            "apartment_minus_transfer": compare("apartment", "transfer"),
            "apartment_minus_phase_only": compare("apartment", "phase_only"),
            "phase_only_minus_transfer": compare("phase_only", "transfer"),
        },
    }


def screen(params):
    phase = np.linspace(0, 2 * np.pi, STEPS, endpoint=False)
    q, pitch, reach = apartment(params, phase)
    if not np.isfinite([*q, pitch, reach]).all():
        raise ValueError("Non-finite geometry")
    margin = min(THIGH + SHANK - reach.max(), reach.min() - abs(THIGH - SHANK))
    return {
        "steps": STEPS,
        "minimum_reach_margin_mm": float(1000 * margin),
        "ranges_degrees": {
            k: [float(v.min()), float(v.max())]
            for k, v in zip(
                ("thigh", "knee", "ankle", "pitch"), [*q, pitch], strict=True
            )
        },
    }


def eligible(mae, geometry):
    reference, candidate = mae["transfer"], mae["apartment"]
    span = geometry["ranges_degrees"]
    return (
        all(candidate[k] < reference[k] for k in ["knee", "combined"])
        and all(
            candidate[k] <= reference[k] + 1 for k in ["hipExcursion", "ankleExcursion"]
        )
        and geometry["minimum_reach_margin_mm"] >= 0
        and 10 <= span["knee"][0] <= span["knee"][1] <= 135
        and -40 <= span["pitch"][0] <= span["pitch"][1] <= 20
    )


def study(sample):
    results = summarize(evaluate(sample))
    params = fit(sample.mean(axis=0))
    geometry = {k: screen(params[k]) for k in ("apartment", "transfer")}
    model = (
        "apartment"
        if eligible(results["mae_degrees"], geometry["apartment"])
        else "transfer"
    )
    return P.rounded(
        {
            "protocol": PROTOCOL,
            "credit": P.CREDIT[1],
            "files": {"monark.zip": P.FILES["monark.zip"]},
            "participants": len(sample),
            "bootstrap": {"seed": SEED, "replicates": BOOTSTRAPS},
            **results,
            "geometry": geometry,
            "parameters": {
                k: {"pitch": p[:-1].tolist(), "offset": float(p[-1])}
                for k, p in params.items()
            },
            "selection": model,
        }
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = study(P.angles(args.archive))
    P.write(
        RESULT,
        json.dumps(result, indent=2, sort_keys=True, allow_nan=False) + "\n",
        args.check,
    )
    print("Held-out errors (degrees)", result["mae_degrees"])
    print("Paired differences (degrees)", result["paired_knee_degrees"])
    print("Chosen by the protocol", result["selection"])


if __name__ == "__main__":
    main()
