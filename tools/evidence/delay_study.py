"""Evaluate the new models on Brno and Duke. Release only aggregate losses."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

if __package__:
    from . import delay_model as m
    from . import delay_plot as plot
    from . import delay_score as score
    from . import delay_train as train
else:
    import delay_model as m
    import delay_plot as plot
    import delay_score as score
    import delay_train as train

OUTPUT = Path(__file__).with_name("delay_results.json")


def run(brno, duke, baseline, folder):
    if train.digest(train.FIT) != train.digest(train.filename(folder, "delay", 7)):
        raise ValueError("Retrain before scoring")
    result = {
        "plan": m.PLAN,
        "original": m.BASE,
        "fit": train.digest(train.FIT),
        "control": train.digest(train.filename(folder, "instant", 7)),
        "minutes": [30, 60, 120],
        "seed": score.SEED,
        "axes": ["glucose_mg_dL", "pulse_bpm"],
    }
    for key, path in (("brno", brno), ("duke", duke)):
        group, _ = score.load(path, external=key == "duke")
        table = score.run(group, folder, baseline, external=key == "duke")
        print(
            key,
            table["all"]["windows"],
            table["meal"]["windows"],
            table["meal"]["people"],
            flush=True,
        )
        result[key] = table
    return score.scores.clean(result)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("brno", "duke", "baseline", "scratch"):
        parser.add_argument(name, type=Path)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = run(args.brno, args.duke, args.baseline, args.scratch)
    raw = json.dumps(result, indent=2, allow_nan=False) + "\n"
    chart = plot.render(result)
    if args.write:
        OUTPUT.write_text(raw)
        plot.PLOT.write_text(chart)
    elif args.check:
        if raw != OUTPUT.read_text() or plot.PLOT.read_text() != chart:
            raise ValueError("Stale summary")
    else:
        print(raw)
    print(
        "Primary comparison",
        result["duke"]["meal"]["glucose"]["changes"]["delay_F-original_F"],
    )


if __name__ == "__main__":
    main()
