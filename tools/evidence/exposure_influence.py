"""How sensitive is a forecast to one plasma mean?

Use the derivative of conditional log concentration with respect to one
log reading and check with symmetric perturbations. No fitting on
future endpoints or personal data. See EXPOSURE_INFLUENCE.md.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import replace
from pathlib import Path

import numpy as np

from . import exposure_paired as d

e, m = d.e, d.m
OUT = Path(__file__).with_suffix(".json")
CHECK = ("rif", "xr25")
SMALL = 0.0001


def upper(u):
    """phi(u)/Phi(u) for an upper truncation."""
    from scipy.special import log_ndtr

    return np.exp(-0.5 * u * u - 0.5 * np.log(2 * np.pi) - log_ndtr(u))


def derivative(bank, mg, panel, observed):
    """Exact local derivative on a fixed finite integration grid."""
    from scipy.special import log_ndtr

    adj = m.posterior(bank, mg, panel, observed, logcdf=log_ndtr)
    x = np.log(bank.plasma[:, np.searchsorted(bank.clock, panel)] * mg)
    s = adj.width
    u = adj.limit
    prob = adj.prob
    # Conditional mean log entry, then the same expectation tilted by
    # exp(entry). Truncation at physical portal probability 1 remains.
    a = adj.location - s * upper(u)
    b = adj.location + s * s - s * upper(u - s)
    scaled = prob * adj.mean
    curve = scaled @ bank.plasma
    widths = {**m.p.e.SIGMA, 6: m.p.SIX[1], 12: 0.08, 23: 0.1, 24: 0.1}
    elasticity = []
    for j, h in enumerate(panel):
        cross = scaled * (x[:, j] + b - (prob @ (x[:, j] + a)))
        p = (cross @ bank.plasma)[1:] / curve[1:] / widths[h] ** 2
        elasticity.append(p)
    result = np.stack(elasticity, axis=1)
    if not np.isfinite(result).all():
        raise ArithmeticError("Check positive clocks")
    return mg * curve[1:], result, prob


def differences(bank, mg, panel, observed, step):
    from scipy.special import log_ndtr

    if not 0 < step <= 0.05:
        raise ValueError("Small log displacement")
    readings = np.log(observed)

    def forecast(u):
        y, _ = m.observe(bank, mg, panel, np.exp(u).tolist(), logcdf=log_ndtr)
        return np.log(y[1:])

    return np.stack(
        [
            (forecast(readings + v) - forecast(readings - v)) / (2 * step)
            for v in step * np.eye(len(panel))
        ],
        axis=1,
    )


def interior(meal, seeds):
    # The order is discrete cell, scramble, template, then continuous point.
    profiles = sum(v["meal"] == meal for v in e.r.LOCK["profiles"].values())
    keep = np.concatenate(
        [np.tile(np.max(abs(e.nodes(seed)), axis=1) <= 3.0, profiles) for seed in seeds]
    )
    return np.tile(keep, len(m.TRIPLES))


def inspect(bank, v, mode, mask, check=False):
    from scipy.special import log_ndtr

    if (
        mode not in d.MODES
        or mask.shape != bank.weights.shape
        or mask.dtype != bool
        or not np.any(mask)
    ):
        raise ValueError("Check cell mask")
    prior = bank
    if mode == m.BASE:
        prior = bank.central()
        mask = mask[: len(prior.weights)]
    mg = v["mg"]
    panel = m.panel(mode.split("_")[1], max(v["early"]))
    x = [v["early"][h] for h in panel]
    curve, el, p = derivative(prior, mg, panel, x)
    late = sorted(v["later"])
    hours = [m.CLOCK[1:].index(t) for t in late]
    # The conditional mass outside ±3 and the difference on deleting it
    # test sensitivity to a narrower support. No new paths are introduced.
    w = prior.weights * mask
    if not w.sum() > 0:
        raise ValueError("No interior support")
    slim = replace(prior, weights=w / w.sum())
    inner = m.observe(slim, mg, panel, x, logcdf=log_ndtr)[0][1:]
    stats = {
        "panel": panel,
        "late": late,
        "estimates": curve[hours],
        "derivative": el[hours, :],
        "at12": float(curve[m.CLOCK[1:].index(12)]),
        "effective": 1 / (p @ p),
        "outlying_prob": p[~mask].sum(),
        "trimmed": inner[hours],
    }
    if check:
        for step in (SMALL, 0.01):
            delta = differences(prior, mg, panel, x, step)
            if step == SMALL:
                stats["max_difference"] = abs(delta - el).max()
                if not np.allclose(delta, el, rtol=1e-5, atol=1e-5):
                    raise ArithmeticError("Local derivative")
            else:
                stats["finite"] = delta[hours, :]
    return stats


def run():
    ref = json.loads(e.OUT.read_text())["pooled"]["groups"]
    paired = set(d.PAIRS) | {k + "0" for k in d.PAIRS}
    results = {}
    for meal in ("fed", "fast"):
        bank = e.pool([e.net(meal, seed) for seed in e.SEEDS])
        mask = interior(meal, e.SEEDS)
        for k, v in e.cases().items():
            if v["meal"] != meal:
                continue
            results[k] = {}
            for mode in d.MODES if k in paired else (m.MAIN,):
                row = inspect(bank, v, mode, mask, k in CHECK and mode == m.MAIN)
                previous = {
                    float(h): x for h, x in ref[k]["fit"][mode]["later"].items()
                }
                np.testing.assert_allclose(
                    row["estimates"], [previous[h] for h in row["late"]], rtol=1e-8
                )
                results[k][mode] = row
            print(k, results[k][m.MAIN]["effective"], flush=True)
    return results


def save(data, dest):
    dest.write_text(
        json.dumps(d.w.simplify(data, n=10), indent=2, allow_nan=False) + "\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    dest = parser.parse_args().out
    save(run(), dest)
