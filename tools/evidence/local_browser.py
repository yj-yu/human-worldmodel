"""Check the JS readout on every issue, given the frozen observer outputs.

Pipe private batches to a local Node process. Return only counts and maximum
discrepancies. The sensor transition itself is checked by arrival_browser.py.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import local_replay as sim
else:
    import local_replay as sim

NODE = Path(__file__).with_suffix(".cjs")


def tests(stream):
    for c in range(2):
        mean = np.nanmean(stream.readings[:, :, c], axis=1)
        last = stream.readings[:, -1, c]
        for j, lead in enumerate(sim.LEADS):
            fields = sim.panels(stream, lead, c)
            rows = np.column_stack(
                [
                    stream.step,
                    5 * stream.clock,
                    mean,
                    last,
                    stream.exposure,
                    stream.point[:, j, c],
                    stream.radius[:, j, c],
                    np.nan_to_num(stream.target[:, j, c], nan=-1),
                    fields["previous"],
                    fields["estimate"],
                    fields["updated"],
                ]
            )
            yield {"c": c, "lead": lead, "rows": rows.tolist()}


def check(directory, root, external):
    jobs = []
    count = 0
    report = {"count": 0, "point": 0.0, "radius": 0.0}

    def compare():
        if not jobs:
            return
        proc = subprocess.run(
            ["node", str(NODE)],
            text=True,
            input=json.dumps(jobs, separators=(",", ":"), allow_nan=False),
            stdout=subprocess.PIPE,
            check=True,
            timeout=180,
        )
        r = json.loads(proc.stdout)
        report["count"] += r["count"]
        for k in ("point", "radius"):
            report[k] = max(r[k], report[k])
        jobs.clear()

    for z in sim.dataset(directory, root, external):
        count += len(z.step)
        jobs.extend(tests(z))
        if len(jobs) >= 48:
            compare()
    compare()
    if count != (4256 if external else 24083) or report["count"] != count * 24:
        raise ValueError("Incomplete cross-check")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for folder in ("brno", "duke", "fits"):
        parser.add_argument(folder, type=Path)
    arg = parser.parse_args()
    for name in ("brno", "duke"):
        print(name, check(getattr(arg, name), arg.fits, name == "duke"), flush=True)
