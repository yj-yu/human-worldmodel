"""Cross-check every issued 5–120 minute prediction with the JS implementation.

Only the cohort summaries leave the process pair. Do not log their pipes.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import rollout_replay as r
else:
    import rollout_replay as r


def number_or_null(values):
    return np.where(np.isfinite(values), values.astype(object), None)


def payload(record, path, net, delayed):
    final = number_or_null(path.final)
    all_values = np.stack(
        [
            final,
            path.learned.astype(object),
            *(
                path.values[k].astype(object)
                for k in ("hold", "fixed", "offset", "linear")
            ),
        ],
        axis=-1,
    )
    return json.dumps(
        {
            "series": number_or_null(record.series).tolist(),
            "net": [{k: v.tolist() for k, v in w.items()} for w in net],
            "now": int(record.end % 288) * 5,
            "delayed": delayed,
            "updates": np.isfinite(path.final).sum(axis=(0, 1)).tolist(),
            "rows": list(
                zip(
                    ((path.origins - record.end) * 5).tolist(),
                    all_values.tolist(),
                    strict=True,
                )
            ),
        },
        allow_nan=False,
        separators=(",", ":"),
    )


def verify(directory, folds=None):
    traces, models, hashes = r.sources(directory, folds)
    saved = json.loads(r.OUTPUT.read_text())["duke" if folds is None else "brno"]
    if hashes != saved["weights"]:
        raise ValueError("unexpected checkpoint")
    largest = values = 0
    with subprocess.Popen(
        ["node", str(r.HERE / "replay_verify.cjs")],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
    ) as proc:
        try:
            for delayed in (False, True):
                count = 0
                for record in traces:
                    net = models[record.person]
                    path, _ = r.replay(record, net, delayed)
                    if path is None:
                        raise ValueError("expected retained recordings")
                    proc.stdin.write(payload(record, path, net, delayed) + "\n")
                    proc.stdin.flush()
                    result = proc.stdout.readline()
                    if not result:
                        raise ValueError("browser verification failed")
                    outcome = json.loads(result)
                    count += outcome["origins"]
                    largest = max(largest, outcome["max"])
                    values += outcome["pairs"]
                group = "delayed" if delayed else "immediate"
                if count != saved[group]["counts"]["issued"]:
                    raise ValueError("different number of forecasts")
                print(group, count, "origins agree", flush=True)
        finally:
            proc.stdin.close()
        if proc.wait() != 0:
            raise ValueError("browser verification failed")
    print(values, "channel-horizon comparisons per method, max difference", largest)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("folds", type=Path)
    parser.add_argument("duke", type=Path)
    args = parser.parse_args()
    verify(args.brno, args.folds)
    verify(args.duke)
