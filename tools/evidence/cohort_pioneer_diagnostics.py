"""Post hoc PIONEER 2 error decomposition. No revision of the locked forecasts.

Break down the difference in threshold predictions into mean and shape,
the change in the linear correction into model terms, and the effect of
published precision on absolute and centered errors.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from itertools import combinations
from pathlib import Path

import numpy as np

from human_worldmodel.trials import followup, levels

from . import cohort_pioneer as p
from . import cohort_pioneer_outcomes as observed
from . import cohort_pioneer_score as score
from . import cohort_pioneer_sources as src
from .exposure_train import simplify

FILE = Path(__file__).with_suffix(".json")
CHECKS = (("simulated", "adjusted"), ("common", "simulated"), ("common", "adjusted"))


def sd(v, w):
    return np.sqrt(w @ np.square(v - w @ v))


def moments(q, w, d):
    y = q["a1c"]
    change_sd = sd(d, w)
    covariance = w @ ((y - w @ y) * (d - w @ d))
    fitted = sd(y + d, w)
    start = sd(y, w)
    if abs(fitted**2 - (start**2 + change_sd**2 + 2 * covariance)) > 1e-8:
        raise ValueError("Variance decomposition failed")
    return {
        "baseline_sd": start,
        "delta_sd": change_sd,
        "covariance": covariance,
        "fitted_sd": fitted,
        "with_residual_sd": np.hypot(fitted, p.SD),
        "change_with_residual_sd": np.hypot(change_sd, p.SD),
        "slope_on_baseline": 1 + covariance / start**2,
    }


def two_paths(base, candidate, w, cutoff):
    def rate(v):
        return 100 * (w @ levels.normal((cutoff - v) / p.SD))

    step = w @ (candidate - base)
    a = rate(base)
    b = rate(base + step)
    c = rate(candidate - step)
    d = rate(candidate)
    # Average each effect over both orders of changing the components.
    location = ((b - a) + (d - c)) / 2
    shape = ((c - a) + (d - b)) / 2
    if abs(location + shape - (d - a)) > 1e-9:
        raise ValueError("Rate decomposition failed")
    return {
        "scheduled": a,
        "only_mean": b,
        "only_shape": c,
        "adjusted": d,
        "location_contribution": location,
        "shape_contribution": shape,
        "net": d - a,
    }


def slopes():
    prior = followup._model()
    return {
        k: v / u - float(k == "a1c")
        for k, u, v in zip(
            prior["features"], prior["units"], prior["all"]["offset"][1:-1], strict=True
        )
        if k in p.FIELDS
    }


def attribution(left, right):
    parts = {
        "simulation": left["predicted"]["simulated"] - right["predicted"]["simulated"]
    }
    x, y = (r["balance"]["means"] for r in (left, right))
    for k, beta in slopes().items():
        parts[k] = beta * (x[k] - y[k])
    expected = left["predicted"]["adjusted"] - right["predicted"]["adjusted"]
    if abs(sum(parts.values()) - expected) > 1e-7:
        raise ValueError("Correction decomposition failed")
    return {"adjusted_difference": expected, "components": parts}


def rounded_shape_bounds(observed_values, reference, proposed, half=0.05):
    """Extrema of centered MAE differences under figure rounding.

    At most four cells in these partitions. Within any fixed pattern of
    residual signs the difference is affine, so the extremizers include
    vertices defined by interval faces and/or centered residual zeros.
    """
    g = np.asarray([observed_values, reference, proposed], dtype=float)
    if (
        g.ndim != 2
        or not 2 <= g.shape[1] <= 4
        or not np.isfinite(g).all()
        or not np.isfinite(half)
        or half <= 0
    ):
        raise ValueError("Require two to four finite cells and positive precision")
    y, a, b = g
    n = len(y)
    one = np.eye(n)
    center = one - 1 / n
    m = np.vstack((one, one, center, center))
    v = np.r_[y - half, y + half, center @ a, center @ b]
    choices = np.asarray(list(combinations(range(4 * n), n)))
    choices = choices[np.abs(np.linalg.det(m[choices])) > 1e-9]
    points = np.linalg.solve(m[choices], v[choices, None])[..., 0]
    valid = points[np.max(np.abs(points - y), axis=1) <= half + 1e-10]

    def loss(z):
        return np.mean(abs((valid - z) @ center), axis=1)

    gap = loss(b) - loss(a)
    return {"lo": gap.min(), "hi": gap.max()}


def precision(data, lock, computed):
    values = {}
    for key, block in data["week52_on_treatment"].items():
        y = np.array([u["change"] for u in block["rows"]])
        rows = lock["groups"][key]
        archive = computed["groups"]["raw"]["cells"][key]

        def vector(name, items=rows):
            return np.array([u["predicted"][name] for u in items])

        metrics = {}
        for first, second in CHECKS:
            a, b = vector(first), vector(second)
            ranges = [
                score.gap_bounds(v, w, x - 0.05, x + 0.05)
                for v, w, x in zip(a, b, y, strict=True)
            ]
            gap = {k: np.mean([r[k] for r in ranges]) for k in ("lo", "hi")}
            centered = rounded_shape_bounds(y, a, b)
            for loss, limits in (("mae", gap), ("centered_mae", centered)):
                d = archive[second][loss] - archive[first][loss]
                if not limits["lo"] - 1e-7 <= d <= limits["hi"] + 1e-7:
                    raise ValueError("Printed difference outside bounds")
                limits["point"] = d
            metrics[second + "_minus_" + first] = {"mae": gap, "centered_mae": centered}
        values[key] = metrics
    overall = {
        pair: {
            k: {
                f: np.mean([v[pair][k][f] for v in values.values()])
                for f in ("point", "lo", "hi")
            }
            for k in ("mae", "centered_mae")
        }
        for pair in values["age"]
    }
    return {"groups": values, "overall": overall}


def analyze():
    data = observed.read()
    frozen = p.read()
    scores = score.read()
    if scores != score.score():
        raise ValueError("Run the prespecified evaluation first")
    q = p.draws()
    w, _ = p.arm_balance(q, src.read())
    estimated = p.predictions(q)
    outcomes = {}
    for week, v in estimated.items():
        target = frozen["main"]["visits"][str(week)]
        y = q["a1c"]
        rates = {}
        for level in p.LEVELS:
            calc = two_paths(y + v["simulated"], y + v["adjusted"], w, level)
            for key, method in (("scheduled", "simulated"), ("adjusted", "adjusted")):
                if abs(calc[key] - 100 * target["target"][str(level)][method]) > 1e-6:
                    raise ValueError("Target rate changed")
            rates[str(level)] = calc
        outcomes[str(week)] = {
            "rates": rates,
            "moments": {k: moments(q, w, v[k]) for k in score.MAIN},
        }

    def overall(arm):
        return {"predicted": arm["visits"]["26"], "balance": arm["balance"]}

    sensitivity = frozen["sensitivity"]["registry"]
    return simplify(
        {
            "post_hoc": True,
            "forecast": observed.DIGEST,
            "scores": sha256(score.FILE.read_bytes()).hexdigest(),
            "arm": outcomes,
            "first_minus_last": {
                k: attribution(frozen["groups"][k][0], frozen["groups"][k][-1])
                for k in p.CUTS
            },
            "registry_only_minus_primary": attribution(
                overall(sensitivity), overall(frozen["main"])
            ),
            "rounding": precision(data, frozen, scores),
        },
        8,
    )


def read():
    return json.loads(FILE.read_bytes())


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    data = analyze()
    if args.write:
        FILE.write_text(
            json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2) + "\n"
        )
    if not p.same(data, read()):
        raise ValueError("Rerun the post hoc diagnostics")
    print(data["rounding"]["overall"]["adjusted_minus_simulated"])
