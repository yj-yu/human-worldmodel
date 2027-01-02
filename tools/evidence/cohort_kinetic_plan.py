"""Freeze a virtual trajectory library before retrieving six published curves.

The historical public figures are not training inputs. No individual
age, weight, sex or renal measurement accompanies these curves.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import fields, replace
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import dapa_disposition as pk
from human_worldmodel.trials import kinetic_update as update

from . import cohort_disposition_numeric as numeric

NAME = "vanderAartvanderBeek2020"
DOI = "10.1016/j.jchromb.2020.122257"
BACKGROUND = "10.1007/s40262-020-00956-1"
REF = "3ecbb902b09fee2b3b0990d430bc82bd50d26b8a"
BLOBS = {
    "simulations/vanderAartvanderBeek2020/datasets/vanderAartvanderBeek2020_dapagliflozin_DAP_S1.tsv": "fb51a9881c4af6724af91590fe5d031468b67b64",
    "simulations/vanderAartvanderBeek2020/datasets/vanderAartvanderBeek2020_dapagliflozin_DAP_S2.tsv": "95665e0e66cd31ba86b1d744c460ff56c006bef9",
    "simulations/vanderAartvanderBeek2020/datasets/vanderAartvanderBeek2020_dapagliflozin_DAP_S3.tsv": "c4cf671468e6cb9aa0dd389a9ca7701660e5671a",
    "simulations/vanderAartvanderBeek2020/datasets/vanderAartvanderBeek2020_dapagliflozin_DAP_S4.tsv": "b34f989fe920311f7fe0f3fa0107048ce8c74c00",
    "simulations/vanderAartvanderBeek2020/datasets/vanderAartvanderBeek2020_dapagliflozin_DAP_S5.tsv": "ed02cc4770eac20f35c8f52ba4e85f3313ddc73d",
    "simulations/vanderAartvanderBeek2020/datasets/vanderAartvanderBeek2020_dapagliflozin_DAP_S6.tsv": "7d78c1fe7b06a4fa3d79b513b703bd87fcdeceac",
}
FIGURE = (
    f"src/pkdb_models/models/dapagliflozin/data/dapagliflozin/{NAME}/.{NAME}_Fig3.tsv"
)
FIG_HASH = "a4eac369044abb0e46a2bb5062bb60965698f7f5"
META_HASH = "88406124ac8ebbd28a0537abd3eeeb8cde131531"
CREDIT = "Van der Aart-van der Beek et al., Fig. 3 (2020), via Nemitz, Elias & König (2026), doi:10.5281/zenodo.13987865. New aggregates CC BY-SA 4.0."
FILE = Path(__file__).with_name("cohort_kinetic_plan.json")
N = 65536
SEED = 5487230
TIMES = np.arange(9) / 2
LAST = 4
OBSERVED = TIMES[: LAST + 1]
HELD = TIMES[LAST + 1 :]
REGIMEN = tuple(range(-41 * 24, 1, 24))
RULES = {
    "all_five": [0, 1, 2, 3, 4],
    "trough": [0],
    "early": [1],
    "latest": [4],
    "pair": [1, 4],
    "rise": [0, 1, 2],
}


def characteristics(n, seed):
    """Independent design assumptions. No personal attributes inferred."""
    r = np.random.Generator(np.random.PCG64(seed))

    def draw(mu, sd, lo, hi):
        q = r.normal(mu, sd, n)
        bad = (q < lo) | (q > hi)
        while bad.any():
            q[bad] = r.normal(mu, sd, bad.sum())
            bad = (q < lo) | (q > hi)
        return q

    return {
        "age": draw(50.8, 13.8, 18, 85),
        "kg": draw(81.0, 20.2, 40, 160),
        "female": r.random(n) < 15 / 48,
        "crcl_ibw": r.choice([30.0, 60.0, 90.0], p=[0.25, 0.5, 0.25], size=n),
    }


def apply(p, effects):
    """Apply the fixed random-effect factors to each person's coefficients."""
    ref = pk.cohort(age=53.5, kg=70.0, female=False, crcl_ibw=80.14)
    draw = numeric.population(ref, effects)
    scale = {v.name: getattr(draw, v.name) / getattr(ref, v.name) for v in fields(ref)}
    return replace(p, **{k: v * getattr(p, k) for k, v in scale.items()})


def bank(n=N, seed=SEED, *, fixed=None, history=REGIMEN, batch=256):
    """Return concentrations only. Each dose is fixed at 10 mg."""
    z = numeric.normals(n, seed)
    pop = characteristics(n, seed + 1)
    collected = []
    for i in range(0, n, batch):
        sl = slice(i, i + batch)
        p = pk.cohort(**(fixed or {k: x[sl] for k, x in pop.items()}))
        q = apply(p, z[sl])
        curve = pk.profile(q, TIMES, history=history, convolution=numeric.general)
        if abs(curve.balance_mg - len(history) * 10).max() > 1e-8:
            raise ArithmeticError("Check mass ledger")
        collected.append(curve.plasma_ng_ml)
    return np.vstack(collected)


def summary(y):
    if y.shape != (N, len(TIMES)) or not np.all(np.isfinite(y) & (y > 0)):
        raise ValueError("Check reference distribution")
    return {
        "n": len(y),
        "mean": np.round(y.mean(axis=0), 7).tolist(),
        "sd": np.round(y.std(axis=0), 7).tolist(),
        "quantiles": np.round(
            np.quantile(y, [0.1, 0.5, 0.9], axis=0, method="inverted_cdf"), 7
        ).tolist(),
        "fingerprint": sha256(np.rint(y * 1e4).astype("<i8").tobytes()).hexdigest(),
    }


def design(y):
    files = [
        Path(t) for t in (__file__, pk.__file__, numeric.__file__, update.__file__)
    ]
    return {
        "status": "pre-score",
        "training": "no study curves",
        "article": DOI,
        "background_only": BACKGROUND,
        "version": REF,
        "credit": CREDIT,
        "git_blobs": BLOBS,
        "source_figure": FIG_HASH,
        "source_description": META_HASH,
        "seed": SEED,
        "regimen_hours": list(REGIMEN),
        "early_hours": OBSERVED.tolist(),
        "target_hours": HELD.tolist(),
        "rules": RULES,
        "primary": "mean person MAE, all_five posterior medians minus prior medians",
        "population": summary(y),
        "sha256": {f.name: sha256(f.read_bytes()).hexdigest() for f in files},
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    opts = cli.add_mutually_exclusive_group(required=True)
    opts.add_argument("--write", action="store_true")
    opts.add_argument("--check", action="store_true")
    cli.add_argument(
        "--save-bank",
        type=Path,
        help="Optional synthetic .npy cache outside the checkout",
    )
    args = cli.parse_args()
    series = bank()
    data = design(series)
    if args.write:
        FILE.write_text(
            json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
            encoding="utf-8",
        )
    if json.loads(FILE.read_bytes()) != data:
        raise ValueError("Check simulation library")
    if args.save_bank:
        np.save(args.save_bank, series, allow_pickle=False)
    print(data["population"])
