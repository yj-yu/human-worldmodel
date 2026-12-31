"""Evaluate the frozen Brno calibration on two exercise workbooks."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

if __package__:
    from . import cycle_breath_data as data
    from . import cycle_breath_score as score
else:
    import cycle_breath_data as data
    import cycle_breath_score as score

m = score.m
FIT = "b969cf308a4e1796e93e8f1077f82ece43c8e60143bd2fe03bc671a75ab7e0b0"
DEV = "9340cc1b37690aa5bf490f07844c8eec891d64dfc84e72fb8e1aca835689cac4"


def frozen():
    if m.checksum(m.FIT) != FIT or m.checksum(m.INTERNAL) != DEV:
        raise ValueError("Expected frozen Brno model and evaluation")
    return m.Model.restore(json.loads(m.FIT.read_bytes()))


def transfer(knoxville, toronto):
    model = frozen()
    comparisons = {
        "plan": m.PLAN,
        "fit": FIT,
        "development": DEV,
        "seed": m.SEED,
        "bootstrap": m.BOOT,
        "sources": {"knoxville": data.ergometry.KNOXVILLE, "toronto": data.upright.SHA},
    }
    for key, (people, flow) in data.knoxville(knoxville).items():
        comparisons[key] = score.study(people, flow, 6, model, coherent=key != "bag")
    people, flow = data.toronto(toronto)
    comparisons["toronto"] = score.study(people, flow, 5, model)
    return score.rounded(comparisons)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("knoxville", type=Path)
    parser.add_argument("toronto", type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    args = parser.parse_args()
    report = transfer(args.knoxville, args.toronto)
    m.publish(m.EXTERNAL, report, args.check)
    for key in (*data.PANELS, "toronto"):
        stats = report[key]["all"]
        print(key, stats["people"], "participants at", stats["stages"], "higher stages")
