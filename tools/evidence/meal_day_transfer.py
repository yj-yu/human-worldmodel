"""Duke replay with locked Brno estimates. No training routines are called."""

from __future__ import annotations

import argparse
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path

if __package__:
    from . import meal_day_data as data
    from . import meal_day_model as model
    from . import meal_day_score as score
    from . import meal_hour_transfer as hour
    from .meal_hour_score import dump
else:
    import meal_day_data as data
    import meal_day_model as model
    import meal_day_score as score
    import meal_hour_transfer as hour
    from meal_hour_score import dump

LOCK = "8d24885d5dbfee1909a4da454e3ec70071b67e43"
FIT = "501a331b8fc7bcc0e0f1bdd3d603e5f8b9973eb16dca4f87cc3631dda7012788"
DEV = "bdd1bae7b6ed1dcc284c5f626e741e3c66699a583c75530b088402f8c536b62f"


def frozen():
    raw = model.FIT.read_bytes()
    if (
        sha256(raw).hexdigest() != FIT
        or sha256(model.DEV.read_bytes()).hexdigest() != DEV
    ):
        raise ValueError("Changed Brno estimates or internal results")
    saved = json.loads(raw)
    if (
        any(saved[k] != v for k, v in model.SPEC.items())
        or saved["manifest"] != hour.data.source.MANIFEST
        or saved["files"] != hour.data.sim.FILES
        or set(saved["weights"]) != set(model.LEARNED)
        or set(saved["radius"]) != set(model.RULES)
    ):
        raise ValueError("Changed history design")
    return saved


def evaluate(panel, saved, baseline):
    cases = panel.matched
    values = panel.values
    weights = saved["weights"]
    current = (
        model.predict(weights, cases.received, cases.reference, values),
        model.intervals(saved["radius"], values),
        model.predict(
            weights,
            cases.delayed[cases.available],
            cases.reference[cases.available],
            values[cases.available],
        ),
    )
    whole = panel.all_meals
    old = (
        hour.m.both(baseline["weights"], whole.received, whole.reference),
        baseline["radius"],
        hour.m.both(
            baseline["weights"],
            whole.delayed[whole.available],
            whole.reference[whole.available],
        ),
    )
    return score.reports(panel, old, current)


def run(directory, download=False):
    saved = frozen()
    baseline = hour.frozen()
    records = hour.records
    if download:
        records.study.duke.release(directory, True)
    counts = Counter()
    windows = []
    episodes = list(
        records.duke(
            directory, counts, on_history=lambda p: windows.append(model.history(p))
        )
    )
    if counts["included"] != 150:
        raise ValueError("Changed Duke eligibility")
    panel = data.panel(episodes, windows, dict(counts), (150, 14))
    return {
        **model.SPEC,
        "commit": LOCK,
        "fit": FIT,
        "internal": DEV,
        "prior": hour.FIT,
        "source": records.study.duke.SUMS,
        **evaluate(panel, saved, baseline),
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("duke", type=Path)
    p.add_argument("--download", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    report = run(args.duke, args.download)
    dump(model.EXT, report, args.check)
    print(
        "Duke",
        report["all"]["people"],
        report["all"]["meals"],
        report["all"]["paired"]["history_vs_residual_60"]["mae"],
    )


if __name__ == "__main__":
    main()
