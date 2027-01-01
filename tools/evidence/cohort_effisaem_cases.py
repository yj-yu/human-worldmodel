"""Post hoc diagnostics of the EFFISAEM discrepancy. No recalibration.

Check published dispersions, transition selection, and what distributions
could reproduce the two gaps on the original support. All reports contain
aggregates. No original or synthetic row-level data are written to disk.
"""

from __future__ import annotations

import argparse
import json
import math
from hashlib import sha256
from pathlib import Path

import numpy as np

from . import cohort_effisaem as e
from . import cohort_effisaem_outcomes as obs
from . import cohort_effisaem_score as score
from . import cohort_effisaem_source as src
from .cohort_korea import same
from .exposure_train import simplify

FILE = Path(__file__).with_suffix(".json")


def spread(b, d, k, *, end=True):
    """Conservative pooled SD bounds over rounded means and SDs.

    The within-cell contribution uses reported SDs ±0.05. Bound
    between-cell sums with the identity sum n_i*(u_i-u)^2 =
    sum_{i<j} n_i*n_j*(u_i-u_j)^2 / n. For three groups the pairwise
    extrema need not be simultaneously attained.
    """
    n = b["n"]
    groups = b["partitions"][k]
    rows = [d["a1c"][key]["end"] if end else z["baseline"] for key, z in groups.items()]
    counts = np.array([z["n"] for z in groups.values()])
    mu = np.array([v["mean"] for v in rows])
    sd = np.array([v["sd"] for v in rows])
    overall = d["a1c"]["all"]["end"] if end else b["baseline"]["a1c"]

    def bound(direction):
        dist = np.maximum(abs(mu[:, None] - mu[None, :]) + 0.1 * direction, 0.0)
        cross = np.triu(dist**2 * counts[:, None] * counts[None, :], k=1).sum() / n
        within = (counts - 1) @ (sd + 0.05 * direction) ** 2
        return math.sqrt((within + cross) / (n - 1))

    lo, hi = bound(-1), bound(1)
    total = overall["sd"]
    mean = mu @ counts / n
    return {
        "pooled_mean": mean,
        "displayed_mean": overall["mean"],
        "means_overlap": bool(abs(mean - overall["mean"]) <= 0.1 + 1e-10),
        "pooled_sd": bound(0),
        "pooled_lo": lo,
        "pooled_hi": hi,
        "displayed_sd": total,
        "total_lo": total - 0.05,
        "total_hi": total + 0.05,
        "possible": bool(lo <= total + 0.05 and hi >= total - 0.05),
    }


def sorted_bound(w, delta, portion):
    """Exact lower and upper increments over fractional allocations of given mass."""
    if (
        not 0 <= portion <= 1
        or w.ndim != 1
        or w.shape != delta.shape
        or np.min(w) < 0
        or abs(w.sum() - 1) > 1e-9
        or not np.isfinite(w).all()
        or not np.isfinite(delta).all()
    ):
        raise ValueError("Check mass budget")

    def choose(sign):
        order = np.argsort(sign * delta)
        c = np.cumsum(w[order])
        alloc = np.minimum(w[order], np.maximum(0.0, portion - (c - w[order])))
        if abs(alloc.sum() - portion) > 1e-10:
            raise ValueError("Incomplete allocation")
        return float(alloc @ delta[order])

    return choose(1), choose(-1)


def selection(q, w, y, alt, fraction):
    """Worst and best cases if any 102/1340 of the synthetic weight switches."""
    masks = e.strata(q)
    scales = {"all": np.ones(len(w))}
    for name, (i, j) in e.CONTRASTS.items():
        scales[name] = masks[i] / (w @ masks[i]) - masks[j] / (w @ masks[j])
    out = {}
    for name, z in scales.items():
        base = w @ (z * y)
        change = z * (alt - y)
        lo, hi = sorted_bound(w, change, fraction)
        out[name] = {
            "base": base,
            "lo": base + lo,
            "hi": base + hi,
            "independent": base + fraction * (w @ change),
        }
    return out


def witness(q, w, cols, y, name, target):
    """Nearest population that hits just this contrast. Hold every margin."""
    mask = e.strata(q)[e.CONTRASTS[name][0]]
    p = w @ mask
    d = (mask - p) / (p * (1 - p)) * y["a1c"]
    x = {**cols, "target": d - target}
    u = e.margins.fit(e.matrix(x), prior=w).weights
    return {
        **e.diagnostic(u, x),
        "kl": u @ (np.log(u) - np.log(w)),
        "contrast": e.contrasts(q, u, y)[name],
        "overall": u @ y["a1c"],
    }


def transfer(d, res):
    """Arithmetic substitution of measured glucose. A diagnostic with future data."""
    f = d["fpg_mmol"]
    h = d["a1c"]["all"]
    glucose = res["glucose_mg_dl"]
    ratio = res["cells"]["all"]["predicted"] / glucose["predicted"]
    term = glucose["error"] * ratio
    plateau = e.r.RATIO
    return {
        "glucose_term": term,
        "remaining": res["cells"]["all"]["error"] - term,
        "scaled": ratio * glucose["observed"],
        "ratio": ratio * e.r.MM,
        "turnover_cap": -plateau * f["change"],
        "excess": -h["change"] + plateau * f["change"],
        "rounding_excess": -h["change"]
        - score.half(h)
        + plateau * (f["change"] - score.half(f)),
        "threshold_gain": h["change"] / f["change"],
        "two_hours_mmol": d["post_hoc_two_hours_mmol"]["change"],
    }


def build():
    res = score.build()
    if res != score.read():
        raise ValueError("Check planned scores first")
    b = src.read()
    d = obs.read()
    q = e.transported(b)
    cols = e.constraints(q, b)
    w = e.margins.fit(e.matrix(cols)).weights
    y = e.scenario(q, b)
    alt = e.scenario(q, b, switch=True)
    if not same(simplify(e.group_results(q, w, y)), e.read()["main"]["groups"]):
        raise ValueError("Cannot reproduce locked forecasts")
    portion = d["flow"]["switched_by_end"] / d["flow"]["finished"]
    return simplify(
        {
            "scores": sha256(score.FILE.read_bytes()).hexdigest(),
            "spread": {
                t: {k: spread(b, d, k, end=t == "end") for k in src.FAMILIES}
                for t in ("start", "end")
            },
            "nearest": {
                name: witness(q, w, cols, y, name, res["contrasts"][name]["observed"])
                for name in e.CONTRASTS
            },
            "selection": {
                k: selection(q, w, y[k], alt[k], portion) for k in ("a1c", "fpg")
            },
            "transfer": transfer(d, res),
        }
    )


def read():
    return json.loads(FILE.read_bytes())


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    d = build()
    if cli.parse_args().write:
        FILE.write_text(json.dumps(d, indent=2, allow_nan=False) + "\n")
    if not same(d, read()):
        raise ValueError("Review case checks")
    for k, t in d["spread"].items():
        print(
            k,
            [
                (key, v["pooled_lo"], v["pooled_hi"])
                for key, v in t.items()
                if not v["possible"]
            ],
        )
    print(d["nearest"], d["selection"]["a1c"], d["transfer"])


if __name__ == "__main__":
    main()
