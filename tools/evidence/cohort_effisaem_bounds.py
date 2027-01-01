"""Check an upper bound on mean reductions over the continuous input ranges.

The post hoc purpose is to see if *any* joint distribution could remove
the EFFISAEM mean error just by changing recruitment. The reference model
uses population effects, modeled (not measured) FPG and no background
drift. This is an inequality about equations. It is not a clinical limit.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import response as r

from . import cohort_effisaem_source as src
from .exposure_train import simplify

FILE = Path(__file__).with_suffix(".json")
# Affine certificates found by a cutting-plane LP then rounded.
# Validity depends only on verifying the inequalities over every box.
# Slopes for age, BMI, eGFR and glucose in mmol/L, respectively.
SLOPES = {
    (10, False): (-0.0391, -0.0120, 0.0072, 0.1456),
    (10, True): (-0.0345, -0.0098, 0.0066, 0.1126),
    (25, False): (-0.0433, -0.0114, 0.0088, 0.1613),
    (25, True): (-0.0391, -0.0095, 0.0079, 0.1259),
}
BINS = (20, 28, 38)
FIELDS = ("age", "bmi", "egfr", "fpg_mmol")
ROUND = 0.05


def grid():
    """Shared boxes in the three continuous inputs. Age is discrete."""
    edges = [
        np.linspace(*r.LIMITS[k], m + 1)
        for k, m in zip(("bmi", "egfr", "fpg"), BINS, strict=True)
    ]

    def array(offset):
        return np.column_stack(
            [
                x.ravel()
                for x in np.meshgrid(
                    *(a[offset : offset + k] for a, k in zip(edges, BINS, strict=True)),
                    indexing="ij",
                )
            ]
        )

    return array(0), array(1)


def upper(age, lo, hi, mg):
    """Rowwise ceiling for -delta_fpg in mmol/L at either allowed exposure.

    Upper baseline uses high FPG, high BMI, low eGFR, largest duration factor.
    Upper Gmax uses that baseline, low BMI and high eGFR. Lower clearance
    uses low BMI, low eGFR and the lowest smoking multiplier. These corner
    choices can be incompatible, giving a conservative outer bound.
    """
    a = age / 50
    b = lo[:, 0] / 25
    k = lo[:, 1] / 100
    base = (
        14.2
        * np.exp(-0.497 * 8 / (hi[:, 2] / r.MM))
        * a ** (-0.1)
        * (hi[:, 0] / 25) ** 0.0248
        * k ** (-0.0364)
        * 1.5**0.0512
    )
    cl = 10.6 * a ** (-0.241) * b**0.320 * k**0.333
    gm = 0.217 * a ** (-0.401) * b ** (-0.288) * (hi[:, 1] / 100) ** 0.512 * 1.5**0.0117
    bg = np.array([1.0, 0.995, 0.995 * 1.01, 0.999])[:, None]
    gm_bg = np.array([1.0, 0.931, 0.931 * 1.27, 1.02])[:, None]

    def value(female):
        glucose = base * bg * (0.996 if female else 1.0)
        coef = gm * gm_bg * (glucose / 8) ** 1.76 * (0.890 if female else 1.0)
        stim = coef / (
            1 + r.AUC50 * r.NM * cl * (0.886 if female else 1.0) / (1000 * mg)
        )
        return glucose * stim / (1 + stim)

    return np.maximum(value(False), value(True))


def certify():
    b = src.read()
    reference = np.array([b["baseline"][k]["mean"] for k in FIELDS])
    lo, hi = grid()
    if (
        r.BACKGROUNDS != ("none", "metformin", "metformin+su", "pioglitazone")
        or r.LIMITS["age"][0] != 20
    ):
        raise ValueError("Review background and support")
    slopes = {k: np.array(v) for k, v in SLOPES.items()}
    result = {k: np.full(4, -np.inf) for k in slopes}
    # Lower value of beta*x in each cell, in reported units.
    ll = lo / [1, 1, r.MM] - reference[1:]
    hh = hi / [1, 1, r.MM] - reference[1:]
    linear = {
        k: np.minimum(ll * beta[1:], hh * beta[1:]).sum(axis=1)
        for k, beta in slopes.items()
    }
    for age in range(20, 71):
        for dose in (10, 25):
            caps = upper(age, lo, hi, dose)
            for fixed in (False, True):
                k = (dose, fixed)
                residual = caps - (age - reference[0]) * slopes[k][0] - linear[k]
                result[k] = np.maximum(result[k], residual.max(axis=1))
    met, su = b["metformin"] / b["n"], b["su"] / b["n"]
    weights = np.array([1 - met, met - su, su, 0.0])
    records = {}
    for (mg, fixed), v in result.items():
        beta = slopes[mg, fixed]
        # Add a safety margin and round the intercepts up. Floating point
        # numerical verification, not formal interval arithmetic.
        intercepts = np.ceil((v + 1e-8) * 1e6) / 1e6
        residue = weights @ intercepts if fixed else intercepts.max()
        allowed = ROUND * np.sum(abs(beta))
        cap = residue + allowed
        records[("fixed_" if fixed else "any_") + str(mg)] = {
            "slopes": beta,
            "intercepts": intercepts,
            "rounding": allowed,
            "mmol": cap,
            "mg_dl": cap * r.MM,
            "a1c": cap * r.RATIO,
        }
    return simplify(
        {
            "baseline": sha256(src.FILE.read_bytes()).hexdigest(),
            "boxes": 51 * len(lo),
            "reference": reference,
            "fields": FIELDS,
            "weights": weights,
            "bounds": records,
        }
    )


def read():
    return json.loads(FILE.read_bytes())


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    data = certify()
    if cli.parse_args().write:
        FILE.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")
    if data != read():
        raise ValueError("Review upper bounds")
    for k, v in data["bounds"].items():
        print(k, v["mmol"], v["mg_dl"], v["a1c"])


if __name__ == "__main__":
    main()
