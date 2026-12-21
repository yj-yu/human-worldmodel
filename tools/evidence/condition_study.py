"""Reproduce the meal trajectory analysis without sending records to the app."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import condition_check as independent
    from . import condition_fit as study
    from . import condition_score as score
    from .dose_study import clean
else:
    import condition_check as independent
    import condition_fit as study
    import condition_score as score
    from dose_study import clean

PLAN = "765389d86ad5f5463ac6e4c25bb5e146c4a95f35"
HERE = Path(__file__).parent.resolve()
BASE = HERE / "dose_results.json"
REPORT = HERE / "condition_results.json"
FITS = HERE / "condition_fits.json"


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def replay(reference, current):
    for key, tag in [("first", "first"), ("new", "rerun"), ("hold_new", "hold")]:
        np.testing.assert_allclose(
            current["mae"][tag], reference["mae"][key], atol=1e-7, rtol=0
        )


def source(index, stats, signature, prior):
    if prior["original"]["signature"] != signature or stats["meals"] != prior["meals"]:
        raise ValueError("Release mismatch")
    if (
        not np.isfinite(index.targets).all()
        or not np.isfinite(index.windows.future[:, 5]).all()
    ):
        raise ValueError("Missing paired labels")


def run(brno, duke, folder):
    previous = json.loads(BASE.read_bytes())
    for name, checksum in previous["files"].items():
        if digest(HERE / name) != checksum:
            raise ValueError("Frozen meal pipeline changed")
    refs = {}
    fits = {}
    report = {
        "protocol": PLAN,
        "previous": digest(BASE),
        "rows": [60, 120],
        "columns": ["glucose_mg_dl", "pulse_bpm"],
        "seed": score.dose.SEED,
        "bootstrap": 10000,
        "z": study.m.Z,
        "sites": {},
    }
    for site, directory in [("brno", brno), ("duke", duke)]:
        sessions, signature, _ = score.dose.meals.read(directory, site)
        index, stats = score.dose.meals.evaluate(sessions)
        prior = previous["sites"][site]
        source(index, stats, signature, prior)
        results = {}
        for policy in study.POLICIES:
            if site == "brno":
                out = study.brno(index, folder, signature, policy)
                refs[policy] = out
                fits[policy] = {
                    "mean": out.fit.mean,
                    "cov": out.fit.cov,
                    "observed": out.weight_observed,
                }
            else:
                out = study.duke(index, folder, signature, policy, refs[policy])
            groups = score.summarize(index, out, site)
            results[policy] = {"checks": out.checks, "groups": groups}
            if policy == "recorded":
                for key, old in prior["evaluation"].items():
                    if key in groups and "mae" in old:
                        replay(old, groups[key])
                results[policy]["reproduced_previous_errors"] = True
            elif site == "brno":
                results[policy]["independent"] = independent.verify(
                    sessions, folder, out, groups["all"]
                )
            primary = groups["all"]["conditioned_minus"]["rerun"]
            print(
                site,
                policy,
                len(index.dose),
                [round(float(primary[k][0, 0]), 6) for k in ("mean", "lower", "upper")],
                flush=True,
            )
        report["sites"][site] = results
    return clean(report), clean(
        {
            "protocol": PLAN,
            "weights": digest(score.dose.train.FIT),
            "scale": study.m.SCALE,
            "diagonal": study.m.DIAGONAL,
            "ridge": study.m.RIDGE,
            "participants": 56,
            "bins": 3074,
            "fits": fits,
        }
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("brno", "duke", "checkpoints"):
        p.add_argument(name, type=Path)
    group = p.add_mutually_exclusive_group()
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = p.parse_args()
    report, fits = run(args.brno, args.duke, args.checkpoints)
    for path, obj in ((FITS, fits), (REPORT, report)):
        if args.write:
            path.write_text(
                json.dumps(obj, allow_nan=False, sort_keys=True, indent=2) + "\n"
            )
        if args.check and json.loads(path.read_text()) != obj:
            raise ValueError(f"Recheck {path.name}")


if __name__ == "__main__":
    main()
