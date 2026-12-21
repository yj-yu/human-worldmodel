"""Reproduce the held-out composition experiment and independent check."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

if __package__:
    from . import composition_review as review
    from . import composition_score as score
else:
    import composition_review as review
    import composition_score as score

train = score.train
OUTPUT = train.HERE / "composition_results.json"


def run(brno, baseline, root):
    w, _ = train.d.brno(brno)
    if train.describe(w, root, baseline) != json.loads(train.MANIFEST.read_bytes()):
        raise ValueError("Checkpoint fingerprint changed")
    doc = {
        "plan": train.PLAN,
        "manifest": train.digest(train.MANIFEST),
        "resampling_seed": score.SEED,
        "order": list(score.SIGNALS),
        "arms": {},
    }
    costs = {}
    for arm in train.ARMS:
        out = score.grouped(w, root, baseline, arm)
        result, primary = score.report(w, out)
        if arm == train.APART:
            doc["review"] = review.primary(w, root, baseline, primary, out)
            if doc["review"]["pairs"] != result["joint"]["pairs"]:
                raise ValueError("Paired-bin mismatch")
        print(arm, result["joint"]["joint_minus"]["D"]["normalized"], flush=True)
        doc["arms"][arm], costs[arm] = result, primary
    doc["apart_minus"] = score.compare(costs)
    return score.scores.clean(doc)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for k in ("brno", "baseline", "root"):
        parser.add_argument(k, type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = run(args.brno, args.baseline, args.root)
    raw = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.write:
        OUTPUT.write_text(raw)
    elif args.check and raw != OUTPUT.read_text():
        raise ValueError("Aggregate results changed")
    print("Independent check", result["review"])


if __name__ == "__main__":
    main()
