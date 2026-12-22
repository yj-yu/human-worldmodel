"""Compare all guided bouts to the shipping CSV parser and 3D state.

This concerns the full-data illustration weights, not cross-validation.
Run locally, with the downloaded source archive. No files are written.
"""

from __future__ import annotations

import argparse
import gzip
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import rhythm_drift as d
else:
    import rhythm_drift as d


def match(folder):
    short, ds = d.load(folder)
    model = d.fit.deploy(short)["driven"]
    beta = d.learn(ds, ds.eligible)
    fitted, traces = d.simulate(ds, ds.eligible, model, beta)
    rows = [
        row
        for row in d.data.source.read_rows(folder / "trials.csv")
        if row["role"] == "guided"
    ]
    count, largest, sequences = 0, 0.0, 0
    valid = np.flatnonzero(ds.eligible)
    for i, row in enumerate(rows):
        cases = []
        for k in np.flatnonzero(ds.bout[valid] == i):
            j = valid[k]
            observed = ds.values[j]
            expected = {}
            for name, (_, ends, delta) in traces.items():
                ties = np.sign(delta[k]) * np.sign(np.diff(observed))
                expected[name] = [
                    ends[k].tolist(),
                    delta[k].tolist(),
                    0.5 + 0.5 * np.mean(ties),
                    np.mean(np.abs(ends[k] - observed[1:])),
                ]
            cases.append(
                {
                    "steps": ds.ratio[j] * 2,
                    "at": int(ds.issue[j]),
                    "free": ds.free[j] * 60,
                    "observed": observed.tolist(),
                    "expected": expected,
                    "rate": fitted[k] * 60,
                }
            )
        if not cases:
            continue
        path = d.data.archive.included(folder, row["respiration_file"], True)
        with gzip.open(path, "rt") as f:
            belt = f.read()
        payload = {
            "control": (folder / row["locomotion_file"]).read_text(),
            "belt": belt,
            "cases": cases,
        }
        run = subprocess.run(
            ["node", str(Path(__file__).with_suffix(".cjs"))],
            check=True,
            input=json.dumps(payload, allow_nan=False),
            text=True,
            stdout=subprocess.PIPE,
        )
        report = json.loads(run.stdout)
        count += report["checks"]
        sequences += len(cases)
        largest = max(largest, report["largest"])
    if sequences != 420 or sequences != len(valid):
        raise ValueError("Unexpected population")
    print(
        f"{sequences} forecasts, {count} scalar comparisons, max absolute difference {largest:.4g}"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    match(p.parse_args().folder)
