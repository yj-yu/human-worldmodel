"""Mechanism diagnostics with a fixed parent mass and a matched exposure ratio.

This is an inverse analysis of previously observed human group means.
It neither discovers drug interactions nor estimates a dose. The peak
envelope assumes fixed absorption timing, volumes and exchange.
"""

from __future__ import annotations

import argparse
import json
import math
from dataclasses import replace
from functools import lru_cache
from pathlib import Path

import numpy as np

from human_worldmodel.biology.exposure import Blood

from . import exposure_model as m
from .exposure_train import simplify

HERE = Path(__file__).parent
OUT = HERE / "exposure_balance.json"

# NDA 204629 clinical pharmacology review (2014), printed pp. 98-99,
# study 1245.83. Each pair = alone, with probenecid. Publication and
# registry report the same experiment. Absolute availability not known.
FDA = {
    "mg": 10.0,
    "clearance_ml_min": [32.7, 15.2],
    "parent_oral": [0.197, 0.138],
    "uge_g24": [50.7, 49.7],
    "uge_cv_pct": [16.8, 18.0],
}
EXTENTS = (0.55, 0.75, 1.0)


@lru_cache(maxsize=32)
def peak(pk):
    return pk.peak()[1]


def relative_peak(pk, area, extent):
    """Match AUC ratio with relative input r and clearance ratio r/area."""
    if not math.isfinite(area) or not math.isfinite(extent) or min(area, extent) <= 0.0:
        raise ValueError("Positive exposure ratios required")
    paired = replace(pk, clearance=pk.clearance * extent / area)
    return extent * peak(paired) / peak(pk)


def limit(pk, area, availability):
    """Upper bound on ratio of maxima for a single event with given AUCR."""
    if not 0.1 <= availability <= 1.0:
        raise ValueError("Check availability range")
    return relative_peak(pk, area, 1.0 / availability)


def compatible(pk, area, observed):
    """Largest F in [0.1,1] attaining the specified peak without timing changes."""
    if not math.isfinite(observed) or observed <= 0.0:
        raise ValueError("Check peak")
    if limit(pk, area, 1.0) >= observed:
        return 1.0
    lo, hi = 0.1, 1.0
    if limit(pk, area, lo) < observed:
        return None
    for _ in range(42):
        mid = (lo + hi) / 2.0
        if limit(pk, area, mid) < observed:
            hi = mid
        else:
            lo = mid
    return lo


def envelope(pk, row):
    if row["doses"] != 1:
        raise ValueError("Only isolated events")
    area, _, upper = row["auc"]
    target, lower, _ = row["peak"]
    return {
        "max_F": compatible(pk, area, target),
        "optimistic_max_F": compatible(pk, upper, lower),
        "by_F": {
            str(F): {
                "ceiling": limit(pk, area, F),
                "optimistic": limit(pk, upper, F),
                "all_at_once": 1000.0 / (F * pk.central * peak(pk)),
            }
            for F in EXTENTS
        },
    }


def split(oral, cr, area, F):
    """A marginal balance decomposition. No assumption about organ of other loss."""
    if (
        not 0.0 <= oral < F <= 1.0
        or not math.isfinite(cr)
        or not math.isfinite(area)
        or cr < 0.0
        or area <= 0.0
    ):
        raise ValueError("Invalid balance")
    share = oral / F
    change = share * cr + 1.0 - share
    return {
        "renal_share": share,
        "renal_only": 1.0 / change,
        "renal_shutdown": 1.0 / (1.0 - share),
        "required_F_other_fixed": F * area * change,
        "required_other_ratio_F_fixed": (1.0 / area - share * cr) / (1.0 - share),
    }


def net_transport(clr, flow, fu):
    """A filtration reference, not a fitted transporter flux."""
    if (
        not all(math.isfinite(z) for z in (clr, flow, fu))
        or not 0.0 < flow <= 300.0
        or not 0.0 < fu <= 1.0
        or clr <= 0.0
    ):
        raise ValueError("Check filtration and binding")
    return clr - flow * fu


def drive(pair, flow, fu, accessible):
    """Sensitivity to the fraction of *net excess* delivered at the site.

    Do not infer gross active secretion or tubular location from renal
    clearance. A negative excess cannot be assigned a secretion fraction.
    """
    if not 0.0 <= accessible <= 1.0:
        raise ValueError("Invalid site access")
    net = np.array([net_transport(clr, flow, fu) for clr in pair])
    if min(net) < 0.0 and accessible:
        return None
    delivery = fu * flow + accessible * net
    return delivery[1] / delivery[0]


def probenecid(row, ref, models):
    if row["agent"] != "probenecid" or row["mg"] != FDA["mg"]:
        raise ValueError("Link to study 1245.83")
    a = row["auc"][0]
    clr = FDA["clearance_ml_min"]
    fe = FDA["parent_oral"]
    observed = FDA["uge_g24"]
    cr = clr[1] / clr[0]
    result = {
        "report": FDA,
        "auc_ratio": a,
        "peak_ratio": row["peak"][0],
        "renal_ratio": cr,
        "parent_ratio": fe[1] / fe[0],
        "closure_ratio": cr * a,
        "closure_dose_pp": 100.0 * (fe[0] * cr * a - fe[1]),
        "excretion_ratio": observed[1] / observed[0],
        "scenarios": {str(F): split(fe[0], cr, a, F) for F in EXTENTS},
    }
    t = m.grid(24)
    response = models["exchange"].response
    rates = ref["glucose"]
    baseline = ref["background24"]
    effects = {}
    for key in ("exchange", "alternate"):
        pk = models[key].fast
        control = m.concentration(pk, t, row["mg"])
        treated = m.concentration(replace(pk, clearance=pk.clearance / a), t, row["mg"])
        modes = {}
        for flow in (80.0, 100.0, 120.0):
            for fu in (0.138, 0.168):

                def grams(z, gfr=flow):
                    return (
                        baseline + m.grams(response, z, rates, gfr, baseline / 24.0)[-1]
                    )

                base = grams(control)
                scenarios = {}
                for f in [0.0, 0.25, 0.5, 0.75, 1.0]:
                    ratio = drive(clr, flow, fu, f)
                    if ratio is not None:
                        y = grams(treated * ratio)
                        scenarios[str(f)] = {
                            "rate_factor": ratio,
                            "amount": y,
                            "delta": y - base,
                            "residual": (y - base) - (observed[1] - observed[0]),
                        }
                modes[f"{flow:g}/{fu}"] = {
                    "net_ml_min": [net_transport(k, flow, fu) for k in clr],
                    "control": base,
                    "scenarios": scenarios,
                }
        effects[key] = modes
    result["site"] = effects
    return result


def blood():
    out = {}
    for name, share in [
        ("mass", 0.368),
        ("whole_ratio", 1.0 - 0.55 / 0.66),
        ("concentration", 0.37 * 0.45 / (0.55 + 0.37 * 0.45)),
    ]:
        b = Blood(0.138, share)
        out[name] = {str(hct): b.sample(100.0, hct) for hct in [0.35, 0.45, 0.55]}
    return out


def analyze():
    d, models = m.load()
    r = json.loads((HERE / "exposure_transfer.json").read_text())
    rows = r["ddi"]["rows"]
    pairs = {z["agent"]: z for z in rows if z["doses"] == 1}
    bounds = {
        k: {
            n: envelope(models[n].fast, row)
            for n in ("exchange", "alternate", "single")
        }
        for k, row in pairs.items()
    }
    renal = r["renal"]["reported"]
    ratios = zip(renal["renal_clearance"], renal["auc"], strict=True)
    impairment = [
        {str(f): split(renal["parent"][0], cr, a, f) for f in EXTENTS}
        for cr, a in ratios
    ]
    return simplify(
        {
            "blood": blood(),
            "limits": bounds,
            "impairment": impairment,
            "probenecid": probenecid(pairs["probenecid"], d["reference"], models),
        },
        n=9,
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, default=OUT)
    args = p.parse_args()
    report = analyze()
    args.out.write_text(json.dumps(report, allow_nan=False, indent=2) + "\n")
    for k, record in report["limits"].items():
        print(k, [v["max_F"] for v in record.values()])
