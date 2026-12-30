"""Evaluate fixed Brno parameters in Duke and on independent Shanghai clocks."""

from __future__ import annotations

import argparse
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_next_data as data
    from . import meal_next_devices as devices
    from . import meal_next_model as m
    from . import meal_next_score as score
    from . import sensor_train as records
else:
    import meal_next_data as data
    import meal_next_devices as devices
    import meal_next_model as m
    import meal_next_score as score
    import sensor_train as records

LOCK = "edf73778e45f2060f881cbb6cc327fc8abec429f"
FIT = "93013dec4558fbca7704b55c1f871a5e825f5235324d0323e6b79c0d1549fc22"
DEV = "6f84074ba58d131730c81cf840cd7f793935f3060acadfb18484be227b3c3726"


def frozen():
    raw = m.FIT.read_bytes()
    if sha256(raw).hexdigest() != FIT or sha256(m.DEV.read_bytes()).hexdigest() != DEV:
        raise ValueError("Training results changed")
    saved = json.loads(raw)
    if (
        not all(saved[k] == v for k, v in m.SPEC.items())
        or saved["manifest"] != data.clock.source.MANIFEST
    ):
        raise ValueError("Mismatched protocol or source")
    return saved


def duke(directory, download=False):
    if download:
        records.study.duke.release(directory, True)
    counts = Counter()
    histories = []
    cases = list(
        records.duke(
            directory, counts, on_history=lambda p: histories.append(data.profile(p))
        )
    )
    return data.select(cases, histories, dict(counts), (150, 150, 131))


def run(directory, shanghai, download=False):
    saved = frozen()
    panel, flow = duke(directory, download)
    out = score.Outputs.empty(len(panel.ids))
    out.assign(np.arange(len(panel.ids)), panel, saved["pooled"], saved["factor"])
    main = score.summarize(panel, out, external=saved["pooled"])
    archive = devices.source.archive(shanghai, download)
    return {
        **m.SPEC,
        "lock": LOCK,
        "fit": FIT,
        "internal": DEV,
        "duke": {"source": records.study.duke.SUMS, "flow": flow, **main},
        "shanghai": {
            "source": devices.source.ARCHIVE,
            **{
                group: devices.evaluate(archive, group, saved)
                for group in devices.source.EXPECTED
            },
        },
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("duke", type=Path)
    cli.add_argument("shanghai", type=Path)
    cli.add_argument("--download", action="store_true")
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    report = run(args.duke, args.shanghai, args.download)
    score.common.dump(m.EXT, report, args.check)
    for name, site in [
        ("Duke", report["duke"]),
        *((k, report["shanghai"][k]) for k in devices.source.EXPECTED),
    ]:
        result = site["all"]
        print(name, result["people"], result["forecasts"])
        for contrast in ("local_vs_hold", "local_vs_pooled", "pooled_vs_hold"):
            print(contrast, result["paired"][contrast]["mae"])


if __name__ == "__main__":
    main()
