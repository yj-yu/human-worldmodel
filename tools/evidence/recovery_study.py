"""Analyze archived predictions, a restart, and continued updates in a gap.

Run on local licensed copies of the cited public data with the verified
original fits. Only aggregate comparisons and checks are retained.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import recovery_forecast as r
    from . import recovery_review as review
    from . import recovery_score as score
    from . import state_study
else:
    import recovery_forecast as r
    import recovery_review as review
    import recovery_score as score
    import state_study

s = r.s
OUTPUT = s.HERE / "recovery_results.json"


def compute(brno, cohort, external, root, folder):
    v, _, _ = r.visits(cohort)
    total = len(v.current)
    if total != (3754 if external else 21689):
        raise ValueError("Changed anchor eligibility")
    predictions = {
        key: {model: np.full((total, 2, 2), np.nan) for model in r.METHODS}
        for key in r.CONDITIONS
    }
    count = np.zeros(total, int)
    errors = {}
    independent = {}
    for k, sessions in state_study.folds(cohort, external):
        mask = np.ones(total, bool) if external else v.anchor.people % 7 == k
        count[mask] += 1
        local, idx, ok = r.visits(sessions)
        np.testing.assert_array_equal(local.anchor.people, v.anchor.people[mask])
        np.testing.assert_array_equal(local.anchor.step, v.anchor.step[mask])
        np.testing.assert_array_equal(local.recent, v.recent[mask])
        np.testing.assert_array_equal(local.targets, v.targets[mask])
        weights = {
            key: state_study.t.restore(brno, root, key, k)
            for key in (s.WINDOW, s.STREAM)
        }
        paths, checks = r.branches(sessions, local, weights)
        for key, error in checks.items():
            errors[key] = max(error, errors.get(key, 0.0))
        other = r.controls(sessions, idx, ok, folder, k)
        np.testing.assert_array_equal(other["hold"], paths["none"]["last_anchor"])
        for name, results in paths.items():
            for method in r.METHODS:
                y = other[method] if method in ("fixed", "linear") else results[method]
                predictions[name][method][mask] = y
        r.previous.compare_review(
            independent, review.compare(sessions, local, weights, paths)
        )
        print("Fold", k, len(local.anchor), errors, flush=True)
    if not (count == 1).all():
        raise ValueError("Issue scored more or less than once")
    return v, predictions, errors, independent


def analyze(visits, forecasts, checks, reference):
    groups = visits.groups()
    data = {}
    for name, mask in groups.items():
        if name == "complete":
            data[name] = {
                key: score.report(
                    visits.current.people,
                    visits.targets,
                    mask,
                    forecasts[key],
                    empty=key == "none",
                )
                for key in r.CONDITIONS
            }
        else:
            data[name] = score.report(
                visits.current.people, visits.targets, mask, forecasts["all"]
            )
    return {
        "anchors": len(visits.anchor),
        "checks": checks,
        "reference": reference,
        **data,
    }


def run(brno, duke, root, folder):
    people, _ = s.load(brno)
    if state_study.t.describe(people, root) != json.loads(s.MANIFEST.read_bytes()):
        raise ValueError("Different training fits")
    previous = json.loads(state_study.PREVIOUS.read_bytes())
    out = {
        "plan": r.PLAN,
        "fits": s.digest(s.MANIFEST),
        "seed": score.prior.SEED,
        "horizons": [30, 60],
        "signals": list(score.prior.SIGNALS),
        "methods": list(r.METHODS),
    }
    for name in ("brno", "duke"):
        external = name == "duke"
        cohort = s.load(duke, True)[0] if external else people
        if s.stamp(cohort) != previous[name]["recording_hash"]:
            raise ValueError("Different cohort")
        result = analyze(*compute(people, cohort, external, root, folder))
        if result["natural"]["issued"] != (190 if external else 776) or result[
            "silent"
        ]["issued"] != (0 if external else 8):
            raise ValueError("Natural support changed")
        out[name] = result
        print(
            name,
            result["complete"]["none"]["changes"]["stream_minus_archive"]["scaled"],
            flush=True,
        )
    return s.replay.score.clean(out)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for key in ("brno", "duke", "stream_fits", "original_folds"):
        p.add_argument(key, type=Path)
    flags = p.add_mutually_exclusive_group()
    flags.add_argument("--write", action="store_true")
    flags.add_argument("--check", action="store_true")
    args = p.parse_args()
    data = run(args.brno, args.duke, args.stream_fits, args.original_folds)
    raw = json.dumps(data, indent=2, allow_nan=False) + "\n"
    if args.write:
        OUTPUT.write_text(raw)
    if args.check and OUTPUT.read_text() != raw:
        raise ValueError("Recovery estimates changed")


if __name__ == "__main__":
    main()
