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
    "joint-e5",
    "joint-full",
    "joint-mini",
}
CHECKS = (
    "reversal",
    "enumerate",
    "vector",
    "slack",
    "sources",
    "explicit",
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
    for item in sorted(todo):
        if item.startswith("joint-"):
            import joint_study

            reproduce.checked(
                item + ".json",
                joint_study.run(args.ist, args.notes, item.removeprefix("joint-")),
            )
    print("Checked", ", ".join(sorted(todo)), flush=True)


if __name__ == "__main__":
    main()
