"""Reproduce history-length, matched-path and constant-path comparisons."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

if __package__:
    from . import history_plot as plot
    from . import history_score as score
else:
    import history_plot as plot
    import history_score as score

train = score.train
OUTPUT = train.HERE / "history_results.json"


def run(brno, duke, baseline, root):
    doc = {
        "protocol": train.PLAN,
        "manifest": train.control.digest(train.MANIFEST),
        "original": train.BASE,
        "seed": score.SEED,
        "minutes": [30, 60, 120],
        "axis": ["glucose_mg_dL", "pulse_bpm"],
        "recent": train.LAST,
        "full": train.FULL,
    }
    for name, path in [("brno", brno), ("duke", duke)]:
        g, _ = score.protocol.load(path, external=name == "duke")
        if name == "brno" and json.loads(train.MANIFEST.read_text()) != train.describe(
            root, baseline, g.w
        ):
            raise ValueError("Different checkpoints")
        table = score.run(g, root, baseline, external=name == "duke")
        print(
            name,
            table["H_all"]["origins"],
            table["H_all"]["differences"][train.LAST]["glucose"][1],
            flush=True,
        )
        doc[name] = table
    return score.scores.clean(doc)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("brno", "duke", "baseline", "root"):
        p.add_argument(name, type=Path)
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    args = p.parse_args()
    result = run(args.brno, args.duke, args.baseline, args.root)
    raw = json.dumps(result, indent=2, allow_nan=False) + "\n"
    fig = plot.render(result)
    if args.write:
        OUTPUT.write_text(raw)
        plot.PLOT.write_text(fig)
    elif args.check:
        if OUTPUT.read_text() != raw or plot.PLOT.read_text() != fig:
            raise ValueError("Stale history study")
    else:
        print(raw)
    print(len(raw), "characters", flush=True)


if __name__ == "__main__":
    main()
