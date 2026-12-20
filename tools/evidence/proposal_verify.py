"""Check all action proposal forecasts against the production JS learner.

Use private pipes. No traces or keys are persisted by either process.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import rollout_proposals as p
    from .replay_verify import number_or_null
else:
    import rollout_proposals as p
    from replay_verify import number_or_null


def payload(tr, net):
    runs = {}
    for policy, path in p.paths(tr, net).items():
        first = np.where(path.affected.any(1), path.affected.argmax(1), -1)
        values = np.stack(
            [path.history, path.literal, path.weight, path.weighted], axis=-1
        )
        runs[policy] = list(
            zip(
                ((path.origins - tr.end) * 5).tolist(),
                first.tolist(),
                values.tolist(),
                strict=True,
            )
        )
    return json.dumps(
        {
            "series": number_or_null(tr.series).tolist(),
            "diary": tr.diary.tolist(),
            "net": [{k: v.tolist() for k, v in w.items()} for w in net],
            "now": int(tr.end % 288) * 5,
            "runs": runs,
        },
        allow_nan=False,
        separators=(",", ":"),
    )


def verify(directory, folds=None):
    records, models, _ = p.samples(directory, folds)
    name = "brno" if folds else "duke"
    study = json.loads(p.OUTPUT.read_text(encoding="utf8"))[name]
    expected = sum(v["issued"] for v in study["policies"].values()) * p.data.STEPS * 2
    count = largest = 0
    with subprocess.Popen(
        ["node", str(p.replay.HERE / "proposal_verify.cjs")],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
    ) as child:
        try:
            for tr in records:
                child.stdin.write(payload(tr, models[tr.person]) + "\n")
                child.stdin.flush()
                row = child.stdout.readline()
                if not row:
                    raise ValueError("invalid comparison")
                result = json.loads(row)
                count += result["count"]
                largest = max(largest, result["largest"])
        finally:
            child.stdin.close()
        if child.wait() or count != expected:
            raise ValueError("incomplete comparisons")
    print(name, count, "checks per method, max difference", largest, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("folds", type=Path)
    parser.add_argument("duke", type=Path)
    args = parser.parse_args()
    verify(args.brno, args.folds)
    verify(args.duke)
