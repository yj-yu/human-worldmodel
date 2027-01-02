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
    for manifest in (
        "plan.sha256",
        "source-fingerprints.txt",
        "wording.sha256",
        "linked.sha256",
    ):
        for line in (HERE / "proofs" / manifest).read_text().splitlines():
            value, filename = line.split(maxsplit=1)
            if hashlib.sha256((HERE / filename).read_bytes()).hexdigest() != value:
                raise ValueError(f"Mismatch in {filename}")


def quick():
    import example
    import test_counts
    import test_frontier
    import test_geometry
    import test_identification
    import test_order
    import test_pairs
    import test_positions
    import test_precedent
    import test_probability
    import test_profiles
    import test_reassignment
    import test_representation
    import test_sampling
    import test_shared
    import test_sources
    import test_target_source
    import test_visibility
    import test_weighted
    import test_wording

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
    test_profiles.test_examples()
    test_profiles.test_reports()
    comparisons, valid = test_profiles.test_profiles()
    print(
        f"  checked {comparisons} profile laws against full pair programs, {valid} feasible"
    )
    test_order.test_between()
    test_order.test_same_inputs()
    test_order.test_reports()
    test_positions.test_order_invariance()
    test_positions.test_average_before_selecting()
    test_positions.test_reports()
    test_precedent.test_sites()
    test_precedent.test_precedent_report()
    count = test_precedent.test_bottleneck()
    print(f"  checked {count} synthetic matches restricted to recorded examinations")
    test_probability.test_groups()
    test_probability.test_integration()
    draws = test_probability.test_probability()
    print(
        f"  verified balanced orders, bank contrasts and {draws} occupancy probabilities"
    )
    test_sampling.test_inputs()
    trials = test_sampling.test_candidates()
    print(f"  checked direct candidate searches on {trials} synthetic banks")
    test_sampling.test_report()
    test_target_source.test_pairing()
    test_target_source.test_blocks()
    test_target_source.test_candidates()
    test_target_source.test_report()
    test_counts.test_filters()
    test_counts.test_count_report()
    sequences = test_counts.test_enumeration()
    subsets = test_counts.test_occupied_subsets()
    print(f"  checked {sequences} sequence sums and {subsets} occupied subset laws")
    test_sources.test_source_bounds()
    test_sources.test_language_reports()
    test_sources.test_matching()
    test_sources.test_reports()
    banks = test_sources.test_explicit()
    print(f"  compared explicit and matched reversals on {banks} synthetic banks")
    test_shared.test_bad_inputs()
    test_shared.test_thresholds()
    test_shared.test_reports()
    test_shared.test_slack()
    examples, found, separated = test_shared.test_direct()
    print(
        f"  compared {examples} full pair programs, {found} feasible, {separated} separated"
    )
    test_identification.test_vector_reports()
    test_identification.test_balance_reports()
    test_identification.test_control()
    exact = test_identification.test_bounds()
    nearby = test_identification.test_bounded()
    print(
        f"  enumerated {exact} feature ranges and checked {nearby} bounded objectives"
    )
    test_geometry.test_factorial()
    test_geometry.test_dispersion()
    test_geometry.test_shuffle()
    test_geometry.test_reports()
    print("  checked score geometry, dispersion bounds and shuffled agreement")
    test_wording.test_profiles()
    test_wording.test_preserving()
    test_wording.test_reports()
    trials = test_wording.joint_checks()
    print(
        f"  checked {trials} full joint laws, 72 dual problems and five wording reports"
    )
    pairs_checked = test_visibility.test_limits()
    bands = test_visibility.test_tolerance()
    test_visibility.test_reports()
    print(
        f"  compared {pairs_checked} opposing pairs and {bands} independent band problems"
    )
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
    p.add_argument(
        "--notes",
        type=external,
        metavar="DIRECTORY",
        help="verify a balanced synthetic example, and the clinical selection study if --ist is given",
    )
    p.add_argument(
        "--encoder",
        action="append",
        choices=("e5", "mini", "ham", "char", "full"),
        help="repeat to check specific encoders. Default excludes the optional float check",
    )
    a = p.parse_args()
    if a.encoder and not a.notes:
        p.error("--encoder requires --notes")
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
    if a.notes:
        import test_wording
        import wording_study

        test_wording.check_controls(a.notes)
        for name in a.encoder or ("ham", "char", "e5", "mini"):
            test_wording.check_synthetic(name, a.notes)
            if a.ist:
                checked(f"wording-{name}.json", wording_study.run(a.ist, a.notes, name))
    if a.plots:
        os.environ["PAPER_OUT"] = str(a.plots.resolve())
        import plots

        plots.lead()
        plots.budgets()
        plots.comparisons()
        plots.constraint_plot()
        plots.exposure_plot()
        import agreement_plot
        import identification_plot
        import language_plots
        import order_plot
        import sampling_plot

        language_plots.wording()
        agreement_plot.agreement()
        identification_plot.identification()
        order_plot.position()
        sampling_plot.rare()
        print("  figures rendered", flush=True)
    print("Checks complete", flush=True)


if __name__ == "__main__":
    main()
