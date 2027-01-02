# SPDX-License-Identifier: MIT
"""Repeat one or more supplementary analyses on the frozen banks."""

from __future__ import annotations

import argparse
import json

import reproduce

NEURAL = {
    "tolerance",
    "geometry",
    "null",
    "balance",
    "source-language",
    *(
        f"{task}-{m}"
        for task in ("joint", "positions", "order")
        for m in ("e5", "mini", "full")
    ),
}
CHECKS = (
    "reversal",
    "enumerate",
    "vector",
    "slack",
    "sources",
    "explicit",
    "integrated",
    "counts",
    "sampling-check",
    "target-source",
    "precedent",
    "source-bounds",
    "profiles",
    *sorted(NEURAL),
)


def main():
    if not __debug__:
        raise SystemExit("Run these checks without Python optimization")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--ist", type=reproduce.external, required=True, metavar="DIRECTORY"
    )
    parser.add_argument("--support", type=reproduce.external, metavar="CSV")
    parser.add_argument("--notes", type=reproduce.external, metavar="DIRECTORY")
    parser.add_argument("--check", choices=CHECKS, action="append", required=True)
    args = parser.parse_args()
    todo = set(args.check)
    pairs = {"reversal", "enumerate"}
    if args.support is None and todo & pairs:
        parser.error("Provide --support for opposite pairs")
    if args.notes is None and todo & NEURAL:
        parser.error("Provide --notes with the required encoder outputs")
    reproduce.digest()
    if "reversal" in todo:
        import reversal

        reproduce.checked("reversal.json", reversal.run(args.ist, args.support))
    if "enumerate" in todo:
        import exhaustive

        expected = json.loads((reproduce.REPORT / "reversal.json").read_bytes())
        exhaustive.check(args.ist, args.support, expected)
    if "tolerance" in todo:
        import case_tolerance

        reproduce.checked(
            "tolerance.json", case_tolerance.tolerance_study(args.ist, args.notes)
        )
    if "geometry" in todo:
        import score_geometry

        reproduce.checked("geometry.json", score_geometry.run(args.ist, args.notes))
    if "null" in todo:
        import null_control

        reproduce.checked("null.json", null_control.run(args.ist, args.notes))
    if "vector" in todo:
        import forecast_bounds

        reproduce.checked("vector.json", forecast_bounds.run(args.ist))
    if "balance" in todo:
        import bounded_weights

        reproduce.checked("balance.json", bounded_weights.run(args.ist, args.notes))
    if "slack" in todo:
        import pair_slack

        reproduce.checked("slack.json", pair_slack.run(args.ist))
    if "sources" in todo:
        import source_study

        reproduce.checked("sources.json", source_study.run(args.ist))
    if "explicit" in todo:
        import explicit_codes

        reproduce.checked("explicit.json", explicit_codes.run(args.ist))
    if "source-bounds" in todo:
        import source_bounds

        reproduce.checked("source-bounds.json", source_bounds.run(args.ist))
    if "precedent" in todo:
        import precedent

        reproduce.checked("precedent.json", precedent.run(args.ist))
    if "target-source" in todo:
        import target_source

        reproduce.checked("target-source.json", target_source.run(args.ist))
    if "sampling-check" in todo:
        import sampling_check

        reproduce.checked("sampling-check.json", sampling_check.run(args.ist))
    if "counts" in todo:
        import count_study

        reproduce.checked("counts.json", count_study.run(args.ist))
    if "profiles" in todo:
        import profile_study

        reproduce.checked("profiles.json", profile_study.run(args.ist))
    if "integrated" in todo:
        import integrated

        reproduce.checked("integrated.json", integrated.run(args.ist))
    if "source-language" in todo:
        import source_language

        reproduce.checked(
            "source-language.json", source_language.run(args.ist, args.notes)
        )
    for item in sorted(todo):
        key, _, model = item.partition("-")
        if key == "joint":
            import joint_study as analysis
        elif key == "positions":
            import position_study as analysis
        elif key == "order":
            import order_control as analysis
        else:
            continue
        reproduce.checked(item + ".json", analysis.run(args.ist, args.notes, model))
    print("Checked", ", ".join(sorted(todo)), flush=True)


if __name__ == "__main__":
    main()
