"""Check the frozen trajectory model, then evaluate pulse-dependent widths."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import condition_study as prior
    from . import pulse_width_check as audit
    from . import pulse_width_fit as study
    from . import pulse_width_score as score
else:
    import condition_study as prior
    import pulse_width_check as audit
    import pulse_width_fit as study
    import pulse_width_score as score

PLAN = "436d6b1bd57ce2198e654300a583542ca008fae6"
HERE = prior.HERE
REPORT = HERE / "pulse_width_results.json"
FITS = HERE / "pulse_width_fits.json"


def reproduce(index, folder, site, signature, policy, reference, fit, curve):
    if site == "brno":
        old = prior.study.brno(index, folder, signature, policy)
    else:
        old = prior.study.duke(index, folder, signature, policy, curve)
    current = prior.score.group(index, old, np.ones(len(index.dose), bool))
    for key in ("mean", "cov"):
        np.testing.assert_allclose(getattr(old.fit, key), fit[key], rtol=0, atol=1e-9)
    for name in ("width", "coverage", "score"):
        np.testing.assert_allclose(
            current["intervals"]["both"][name],
            reference["intervals"]["both"][name],
            atol=1e-8,
            rtol=0,
        )
    np.testing.assert_allclose(
        current["mae"]["both"], reference["mae"]["both"], atol=1e-8, rtol=0
    )
    return old


def run(brno, duke, folder):
    before = json.loads(prior.REPORT.read_bytes())
    meta = json.loads(prior.FITS.read_bytes())
    original = json.loads(prior.BASE.read_bytes())
    if before["previous"] != prior.digest(prior.BASE) or meta["protocol"] != prior.PLAN:
        raise ValueError("Previous pipeline changed")
    for name, checksum in original["files"].items():
        if prior.digest(HERE / name) != checksum:
            raise ValueError("Frozen pipeline changed")
    out = {
        "protocol": PLAN,
        "baseline": prior.digest(prior.REPORT),
        "bootstrap": 10000,
        "seed": score.dose.SEED,
        "rows": [60, 120],
        "columns": ["glucose_mg_dl", "pulse_bpm"],
        "sites": {},
    }
    stored = {
        "protocol": PLAN,
        "prior_fit": prior.digest(prior.FITS),
        "ridge": study.model.RIDGE,
        "limit": study.model.BOUND,
        "features": [
            c + "_" + name for c in study.model.CHANNELS for name in study.model.SCALARS
        ]
        + ["planned_fraction"],
        "fits": {},
    }
    previous = {}
    transfer = {}
    for site, directory in [("brno", brno), ("duke", duke)]:
        sessions, signature, _ = score.dose.meals.read(directory, site)
        index, stats = score.dose.meals.evaluate(sessions)
        prior.source(index, stats, signature, original["sites"][site])
        target = out["sites"][site] = {}
        raw = {}
        for policy in prior.study.POLICIES:
            ref = before["sites"][site][policy]["groups"]["all"]
            old = reproduce(
                index,
                folder,
                site,
                signature,
                policy,
                ref,
                meta["fits"][policy],
                previous.get(policy),
            )
            if site == "brno":
                previous[policy] = old
                est, pool, checks = study.brno(
                    index, folder, signature, policy, audit.verify
                )
                transfer[policy] = pool
                stored["fits"][policy] = {
                    "columns": study.model.columns(policy),
                    "weights": pool.params,
                }
            else:
                est = study.duke(index, folder, signature, policy, transfer[policy])
                checks = []
            np.testing.assert_allclose(
                est["original"].center, old.paths["both"], rtol=0, atol=1e-10
            )
            np.testing.assert_allclose(
                est["original"].half,
                old.spreads["both"] * study.m.Z,
                rtol=0,
                atol=1e-10,
            )
            table, raw[policy] = score.report(index.windows, est, site)
            target[policy] = {"audit": checks, "groups": table, "reproduced": True}
            result = table["all"]["paired"]["pulse_minus_constant"]["score"]
            print(
                site,
                policy,
                len(index.dose),
                [round(float(result[k][0, 1]), 6) for k in ("mean", "lower", "upper")],
                flush=True,
            )
        target["recorded_minus_index"] = score.cross(raw)
    return prior.clean(out), prior.clean(stored)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("brno", "duke", "checkpoints"):
        p.add_argument(name, type=Path)
    group = p.add_mutually_exclusive_group()
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = p.parse_args()
    report, weights = run(args.brno, args.duke, args.checkpoints)
    for path, obj in ((FITS, weights), (REPORT, report)):
        if args.write:
            path.write_text(
                json.dumps(
                    obj,
                    allow_nan=False,
                    sort_keys=True,
                    indent=2 if path == FITS else None,
                )
                + "\n"
            )
        if args.check and json.loads(path.read_text()) != obj:
            raise ValueError(f"Recheck {path.name}")


if __name__ == "__main__":
    main()
