"""Freeze the enrollment model and aggregate forecasts with held labels masked."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from human_worldmodel.trials import stroke, stroke_population

from . import cohort_stroke_case as case
from . import cohort_stroke_metrics as metrics
from . import cohort_stroke_source as src

HERE = Path(__file__).parent
PACKAGE = Path(stroke.__file__).parent
FILE = HERE / "cohort_stroke_lock.json"
PARAMETERS = PACKAGE / "stroke.json"
PLAN = HERE / "cohort_stroke_plan.json"
SCORE = HERE / "cohort_stroke_score.json"


def simplify(value, digits=9):
    if isinstance(value, dict):
        return {k: simplify(v, digits) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [simplify(v, digits) for v in value]
    if isinstance(value, np.ndarray):
        return simplify(value.tolist(), digits)
    if isinstance(value, np.generic):
        return simplify(value.item(), digits)
    if isinstance(value, float):
        r = round(value, digits)
        return r if r else 0.0
    return value


def packed(value):
    return (
        json.dumps(
            value,
            ensure_ascii=False,
            allow_nan=False,
            sort_keys=True,
            separators=(",", ":"),
        )
        + "\n"
    ).encode()


def digest(b):
    return hashlib.sha256(b).hexdigest()


def plan():
    code = [
        Path(v.__file__) for v in (src, stroke, stroke_population, case, metrics)
    ] + [Path(__file__)]
    return {
        "study": "International Stroke Trial",
        "credit": src.CREDIT,
        "release": src.DOI,
        "checksum": src.CHECKSUM,
        "size": src.SIZE,
        "n": src.N,
        "article": "10.1016/S0140-6736(97)04011-7",
        "status": "Retrospective. Published summaries known. Visit-conflict amendment before decoding held labels.",
        "original": "33fc6e420d3a4d45db201f5b10a8bbb6f4866b97",
        "original_plan": "adcf5822578ca83be563514af37f8f531bbcfdb6243b6ecd5303729785008d38",
        "visit_rule": "Keep each recorded endpoint on its own visit. Survivor updates require a recorded day-14 survivor.",
        "primary": "Brier on OCCODE 1 or 2 at 6 months, clinical tree minus demographic tree, complete cases at held hospitals",
        "split": "First four bytes (big endian) of SHA-256 of "
        + src.SALT.decode()
        + " plus canonical hospital number, modulo three equals zero",
        "input": list(stroke.COLUMNS),
        "data_fields": list(src.BASE),
        "masked_fields": list(src.FOLLOW),
        "seed": metrics.SEED,
        "resamples": metrics.B,
        "min_cell": metrics.MINIMUM,
        "penalty": stroke.RIDGE,
        "extra": stroke.MODERATION,
        "population_seed": stroke_population.SEED,
        "simulation_n": case.SIZE,
        "pairs": case.PAIRS,
        "code": {p.name: digest(p.read_bytes()) for p in code},
    }


def forecast_hash(out):
    # All scores, in original relative order. Retain a digest only.
    return digest(packed(simplify(out, 6)))


def fit(directory):
    if packed(plan()) != PLAN.read_bytes():
        raise ValueError("Review changes to the planned analysis")
    x, arms, hosp, test, labels = src.load(directory)
    if any((v[test] != -1).any() for v in labels.values()):
        raise ValueError("Held outcomes must stay masked")
    tx, ta = x[~test], arms[~test]
    ty = {key: v[~test] for key, v in labels.items()}
    conflicts = int(((ty["early"] == 1) & (ty["final"] > 1)).sum())
    if conflicts != 1:
        raise ValueError("Recheck the documented training visit conflict")
    model = simplify(stroke.learn(tx, *ta.T, ty, separate_endpoints=True), 10)
    gen = simplify(stroke_population.learn(tx), 10)
    first = stroke.outcomes(model, tx, *ta.T)
    pred = stroke.outcomes(model, x[test], *arms[test].T)
    constant = round(float(first["direct_difference"].mean()), 10)
    par = {
        "outcomes": model,
        "enrollment": gen,
        "credit": src.CREDIT,
        "license": src.LICENSE,
        "plan": digest(PLAN.read_bytes()),
        "constant_rd": constant,
    }
    lock = {
        "plan": par["plan"],
        "params": digest(packed(par)),
        "source": src.DOI,
        "license": src.LICENSE,
        "credit": src.CREDIT,
        "status": "Training labels only, evaluation labels masked. Reproduce every prediction before opening later outcomes.",
        "sizes": {
            name: {"participants": int(ix.sum()), "sites": len(np.unique(hosp[ix]))}
            for name, ix in [("train", ~test), ("held", test)]
        },
        "training_counts": {k: int((v >= 0).sum()) for k, v in ty.items()},
        "training_visit_conflicts": conflicts,
        "training_endpoint": int((ty["final"] > 0).sum()),
        "training_constant_rd": constant,
        "held_forecasts_sha256": forecast_hash(pred),
        "mean": simplify({k: np.mean(v, axis=0) for k, v in pred.items()}),
        "generator": simplify(case.simulated(model, gen)),
    }
    return par, lock


def put(path, x, write):
    raw = (
        packed(x)
        if path in (PLAN, PARAMETERS)
        else (
            json.dumps(x, indent=2, allow_nan=False, ensure_ascii=False) + "\n"
        ).encode()
    )
    if write:
        path.write_bytes(raw)
    if raw != path.read_bytes():
        raise ValueError(f"Change in {path.name}")
    print(path.name, len(raw), digest(raw))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path, nargs="?")
    p.add_argument("--plan", action="store_true")
    grp = p.add_mutually_exclusive_group(required=True)
    grp.add_argument("--write", action="store_true")
    grp.add_argument("--check", action="store_true")
    a = p.parse_args()
    if a.plan:
        put(PLAN, plan(), a.write)
    else:
        if not a.directory:
            p.error("Provide the working directory outside the repository.")
        par, lock = fit(a.directory)
        put(PARAMETERS, par, a.write)
        put(FILE, lock, a.write)
