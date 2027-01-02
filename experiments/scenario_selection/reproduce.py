"""Replay synthetic examples, audit summaries, or rebuild from external study files."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
REPORT = HERE / "report"
for package in (ROOT, ROOT / "src"):
    if package.is_dir():
        sys.path.insert(0, str(package))
for name in (
    "OPENBLAS_NUM_THREADS",
    "MKL_NUM_THREADS",
    "OMP_NUM_THREADS",
    "NUMEXPR_NUM_THREADS",
):
    os.environ[name] = "1"


def checked(name, observed):
    expected = json.loads((REPORT / name).read_bytes())
    if observed != expected:
        raise ValueError(f"Reproduction mismatch in {name}")
    print(f"  verified {name}", flush=True)


def digest():
    for manifest in ("plan.sha256", "source-fingerprints.txt"):
        for line in (HERE / "proofs" / manifest).read_text().splitlines():
            value, filename = line.split(maxsplit=1)
            if hashlib.sha256((HERE / filename).read_bytes()).hexdigest() != value:
                raise ValueError(f"Mismatch in {filename}")


def quick():
    import example
    import test_frontier
    import test_pairs
    import test_reassignment
    import test_representation
    import test_weighted

    example.main()
    test_pairs.test_contracts()
    test_pairs.test_mask_and_budget()
    test_representation.test_visible()
    test_representation.test_reference()
    test_representation.test_regeneration()
    test_reassignment.test_reassignment()
    test_reassignment.test_intervals()
    test_reassignment.test_report()
    print("  checked exact reassignments, bootstrap units and aggregate reconstruction")
    print("  verified slot scores, Hamming medoids and independent draws")
    test_weighted.test_marginals()
    checks = test_weighted.lower_envelope()
    print(f"  matched {checks} display objectives to independent LPs")
    test_frontier.test_frontier()
    test_frontier.test_invalid()
    test_frontier.test_independent_program()
    test_frontier.test_moments()
    print("  matched 150 independent linear programs and verified moment bounds")
    digest()
    if (ROOT / "tools/evidence/cohort_stroke_score.py").is_file():
        import test_completion
        from trace_example import trace

        test_completion.test_masking()
        test_completion.test_loss()
        q = trace()
        checked("trace.json", q)
        print("  synthetic example", ", ".join(f"{r:.1%}" for r in q["risk"]))
    else:
        print("  Standalone mode. Use the full checkout for the stroke model trace.")
    print("  finite pairs and proof files verified", flush=True)


def full_ist(directory):
    from tools.evidence import cohort_stroke_fit as fit
    from tools.evidence import cohort_stroke_score as original

    import cohort_stroke_completion as cc
    import ist_pairs
    import sensitivity

    print("Fitting with reserved outcomes masked", flush=True)
    params, lock = fit.fit(directory)
    fit.put(fit.PARAMETERS, params, False)
    fit.put(fit.FILE, lock, False)
    fit.put(fit.SCORE, original.score(directory), False)
    checked(cc.FILE.name, cc.score(directory))
    for seed in (cc.SEED, 4753802):
        checked(f"ist-pairs-{seed}.json", ist_pairs.compress(directory, seed))
        checked(f"ist-sensitivity-{seed}.json", sensitivity.compute(directory, seed))

    import stroke_moments

    print("Solving 18,153 optimization problems on fixed banks", flush=True)
    checked("moments.json", stroke_moments.compute(directory))


def full_support(path):
    import score
    import support

    if not support.FILE.exists() or not (REPORT / "support.json").exists():
        raise FileNotFoundError("Missing SUPPORT references")
    score.main(path)
    print(
        "  verified SUPPORT baseline, ordered forecasts and paired results", flush=True
    )


def external(path):
    p = Path(path).resolve(strict=True)
    if p.is_relative_to(ROOT):
        raise argparse.ArgumentTypeError(
            "Keep public study inputs outside the repository"
        )
    return p


def main():
    if not __debug__:
        raise SystemExit("Run without Python optimization for all validation checks")
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--ist",
        type=external,
        metavar="DIRECTORY",
        help="external directory with IST_corrected.csv",
    )
    p.add_argument(
        "--support",
        type=external,
        metavar="CSV",
        help="original UCI 880 data.csv outside the checkout",
    )
    p.add_argument(
        "--plots",
        type=Path,
        metavar="OUTPUT",
        help="render plots from the checked-in aggregate reports",
    )
    a = p.parse_args()
    quick()
    if a.support:
        full_support(a.support)
    if a.ist:
        full_ist(a.ist)
    if a.ist and a.support:
        from tools.evidence import cohort_stroke_fit as fit

        import budgets
        import exposure
        import fidelity
        import heldout

        checked("fidelity.json", fidelity.compute(a.ist, a.support))
        checked("exposure.json", exposure.compute(a.ist, a.support))
        checked("heldout.json", heldout.compute(a.ist, a.support))

        checked(
            "budgets.json",
            fit.simplify(
                {"stroke": budgets.study1(a.ist), "support": budgets.study2(a.support)},
                11,
            ),
        )
    if a.plots:
        os.environ["PAPER_OUT"] = str(a.plots.resolve())
        import plots

        plots.lead()
        plots.budgets()
        plots.comparisons()
        plots.constraint_plot()
        plots.exposure_plot()
        print("  figures rendered", flush=True)
    print("Checks complete", flush=True)


if __name__ == "__main__":
    main()
