"""Replay the frozen second-hour predictors on Duke and paired CGMacros sensors."""

from __future__ import annotations

import argparse
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_path_data as data
    from . import meal_path_model as m
    from . import meal_path_pairs as pairs
    from . import meal_path_score as score
    from . import sensor_train as records
else:
    import meal_path_data as data
    import meal_path_model as m
    import meal_path_pairs as pairs
    import meal_path_score as score
    import sensor_train as records

LOCK = "717a43426e86f8a89a41414efcfc4941ea3f508f"
FIT = "6d17e3f558163109e904e91f618d06434625d87c3bfc7275e8d484a0a1a01c7e"
DEV = "3fbaa70d201054924a31504691e02a9b6f654c0b7dd8e3a711cb0034a04c718f"


def frozen():
    raw = m.FIT.read_bytes()
    if sha256(raw).hexdigest() != FIT or sha256(m.DEV.read_bytes()).hexdigest() != DEV:
        raise ValueError("The Brno parameters or cross-validation report changed")
    saved = json.loads(raw)
    if (
        any(saved[k] != v for k, v in m.SPEC.items())
        or saved["files"] != data.day.data.sim.FILES
        or saved["manifest"] != data.day.data.source.MANIFEST
    ):
        raise ValueError("The simulation or schedule differs from training")
    return saved


def duke(directory, download=False):
    if download:
        records.study.duke.release(directory, True)
    counts = Counter()
    windows = []
    episodes = list(
        records.duke(
            directory, counts, on_history=lambda p: windows.append(m.day.history(p))
        )
    )
    if counts["included"] != 150:
        raise ValueError("Changed Duke cohort")
    return data.aligned(episodes, windows, dict(counts), 131, (150, 14))


def evaluate(panel, saved, *, paired=False, devices=1):
    forecasts = score.Forecasts.empty(len(panel.ids))
    forecasts.assign(
        np.arange(len(panel.ids)), panel, saved["parameters"], saved["radius"]
    )
    result = score.report(panel, forecasts, skip=int(paired), devices=devices)
    if not paired:
        result["delay"] = score.delayed(panel, forecasts)
    return result


def run(directory, archive, download=False):
    saved = frozen()
    panel, flow = duke(directory, download)
    primary = evaluate(panel, saved)
    counts, d, l = pairs.read(archive)
    both = pairs.combine(d, l)
    return {
        **m.SPEC,
        "lock": LOCK,
        "fit": FIT,
        "internal": DEV,
        "duke": {"source": records.study.duke.SUMS, "flow": flow, "all": primary},
        "paired": {
            "source": pairs.paired.SHA,
            "flow": counts,
            "availability": 75,
            "notice": "Gutierrez-Osuna, Kerr, Mortazavi and Das. CGMacros 1.0.0, PhysioNet. https://doi.org/10.13026/3z8q-x658. "
            "Noncommercial research. Paired breakfast selection, history summaries and forecast error aggregation. "
            "CGMacros and adapted material are under https://creativecommons.org/licenses/by-nc-sa/4.0/.",
            "dexcom": evaluate(d, saved, paired=True),
            "libre": evaluate(l, saved, paired=True),
            "both": evaluate(both, saved, paired=True, devices=2),
        },
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("duke", type=Path)
    p.add_argument("archive", type=Path)
    p.add_argument("--download", action="store_true", help="Fetch Duke if missing")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    report = run(args.duke, args.archive, args.download)
    score.common.dump(m.EXT, report, args.check)
    for key, block in [("duke", "all"), ("paired", "both")]:
        section = report[key][block]
        print(
            key,
            section["people"],
            section["meals"],
            section["paired"]["gru_vs_linear"]["mae"],
        )


if __name__ == "__main__":
    main()
