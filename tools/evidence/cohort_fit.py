"""Fit small conditional normal-score models. No validation data are opened."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.special import ndtri

from human_worldmodel.trials import generator as gen

from . import cohort_sources as src
from . import cohort_survey as survey

PLAN = "feea37abe2116a11ab678f1ef78705fb641ca94f"
MAIN = ["height", "bmi", "egfr", "a1c", "fraction"]
K = 25
PERCENTILES = (np.arange(K) + 0.5) / K
GRID = np.r_[-3.7, ndtri(PERCENTILES), 3.7]


def scores(x, w, limits):
    """Weighted, tie-aware normal scores and a smooth pooled inverse map.

    Each interior knot averages exactly 4 percent of the total weight. Limit
    points are protocol bounds. No extremes or conditional records are stored.
    """
    values, reverse = np.unique(np.asarray(x), return_inverse=True)
    mass = np.bincount(reverse, weights=w)
    hi = np.cumsum(mass)
    lo = hi - mass
    if len(values) < 5 or np.any(mass <= 0) or not np.isclose(hi[-1], 1):
        raise ValueError("Insufficient variation or invalid weight")
    z = ndtri((lo + hi) * 0.5)[reverse]
    grid = np.arange(K + 1) / K
    parts = np.maximum(
        0, np.minimum(grid[1:, None], hi) - np.maximum(grid[:-1, None], lo)
    )
    means = (parts @ values) * K
    return (z - w @ z) / np.sqrt(w @ ((z - w @ z) ** 2)), np.clip(
        np.r_[limits[0], means, limits[1]], *limits
    )


def fit_block(x, y, w, pooled):
    # Degrees of shrinkage are fixed in effective-observation units.
    x = x.copy()
    if pooled:
        x[:, 4:9] = 0
    penalty = np.array([0.0, 1.0, 2.0, 1.0, *([18.0] * 5), *([3.0] * (x.shape[1] - 9))])
    lhs = x.T * w
    beta = np.linalg.solve(lhs @ x + np.diag(penalty) / survey.effective(w), lhs @ y)
    residual = y - x @ beta
    cov = (residual.T * w) @ residual
    return beta.T, np.linalg.cholesky(cov)


def parameters(x, z, w, mask, glucose, v, pooled):
    a, l = fit_block(x, z, w, pooled)
    b, d = fit_block(np.column_stack((x[mask], z[mask])), glucose[:, None], v, pooled)
    # Substitute the first-block latent scores in the fasting regression.
    direct, conditional = np.split(b, [x.shape[1]], axis=1)
    mean = np.vstack((a, direct + conditional @ a))
    noise = np.block([[l, np.zeros((len(l), 1))], [conditional @ l, d]])
    return {"mean": mean.round(10).tolist(), "scale": noise.round(10).tolist()}


def age_mass(frame, w):
    """Smooth age within each survey stratum and partially pool sparse cells."""
    mass = np.zeros((5, 2, 60))
    keys = (
        frame.group.to_numpy(),
        frame.female.to_numpy(int),
        frame.age.to_numpy() - 20,
    )
    np.add.at(mass, keys, w * survey.effective(w))
    smooth = gaussian_filter1d(mass, 3.0, axis=2, mode="reflect")
    total = smooth.sum(axis=0)
    by_sex = total / total.sum(axis=-1, keepdims=True)
    if np.any(by_sex <= 0):
        raise ValueError("Insufficient age support")
    prior = (
        smooth.sum(axis=(1, 2), keepdims=True)
        * total.sum(axis=-1, keepdims=True)
        / smooth.sum()
    )
    counts = smooth.sum(axis=-1, keepdims=True)
    strata = counts + 8 * prior / smooth.sum()
    fitted = (smooth + 10 * by_sex) / (counts + 10) * strata
    return (fitted / fitted.sum()).round(12).tolist()


def fit(frame):
    if not set(frame.cycle.unique()) == set(src.TRAIN):
        raise ValueError("Only the four training periods are permitted")
    frame = frame.reset_index(drop=True)
    fast = survey.fasting(frame)
    if len(frame) < 500 or len(fast) < 300:
        raise ValueError("Too few observations")
    w = survey.weights(frame)
    v = survey.weights(fast, True)
    vals = [scores(frame[key], w, gen.BOUNDS[j]) for j, key in enumerate(MAIN)]
    glucose, gcurve = scores(fast.fpg, v, gen.BOUNDS[5])
    z = np.column_stack([c[0] for c in vals])
    curves = np.stack([c[1] for c in vals] + [gcurve])
    x = gen.design(
        frame.age.to_numpy(), frame.female.to_numpy(), frame.group.to_numpy()
    )
    spread = []
    for key in gen.TRAITS:
        y = fast[key].to_numpy() if key == "fpg" else frame[key].to_numpy()
        ww = v if key == "fpg" else w
        spread.append(round(float(np.sqrt(ww @ (y - ww @ y) ** 2)), 6))
    return {
        "version": 1,
        "plan": PLAN,
        "groups": list(gen.GROUPS),
        "traits": list(gen.TRAITS),
        "bounds": [list(ab) for ab in gen.BOUNDS],
        "training": {
            "survey": "NHANES 2011–March 2020",
            "n": len(frame),
            "fasting": len(fast),
            "effective": [round(survey.effective(ww), 1) for ww in (w, v)],
            "group_n": frame.groupby("group").size().tolist(),
            "sd": spread,
        },
        "grid": GRID.round(10).tolist(),
        "curves": curves.round(6).tolist(),
        "age_mass": age_mass(frame, w),
        **{
            label: parameters(
                x, z, w, fast.index.to_numpy(), glucose, v, label == "pooled"
            )
            for label in ["joint", "pooled"]
        },
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    obj = fit(survey.train(args.folder))
    print(obj["training"])
    if args.write:
        gen.FILE.write_text(
            json.dumps(obj, allow_nan=False, ensure_ascii=False, separators=(",", ":"))
            + "\n"
        )
    if json.loads(gen.FILE.read_bytes()) != obj:
        raise ValueError("Generator changed")


if __name__ == "__main__":
    main()
