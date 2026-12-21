"""Train on baseline visits alone and write a portable population fit."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import challenge_data as d
    from . import challenge_model as m
else:
    import challenge_data as d
    import challenge_model as m

OUTPUT = Path(__file__).with_name("challenge_fit.json")


def process(panel, checked):
    return {
        "plan": d.PLAN,
        "source": d.TRAIN,
        "n": len(panel),
        "checked_n": int(checked.sum()),
        "penalties": m.PENALTIES,
        "mean_120": panel[:, 4].mean(0).round(10).tolist(),
        "main": {k: m.train(panel, k) for k in m.METHODS},
        "consistent": m.train(panel[checked], "full"),
    }


def models(record):
    if (
        record["plan"] != d.PLAN
        or record["n"] != 57
        or record["checked_n"] != 52
        or tuple(record["penalties"]) != m.PENALTIES
        or set(record["main"]) != set(m.METHODS)
    ):
        raise ValueError("Incompatible fit")
    return {
        k: m.Model(
            "full" if k == "consistent" else k, x["penalty"], np.array(x["weights"])
        )
        for k, x in {**record["main"], "consistent": record["consistent"]}.items()
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    record = process(*d.development(args.folder))
    text = json.dumps(record, indent=2, allow_nan=False) + "\n"
    if args.check:
        if text != OUTPUT.read_text():
            raise SystemExit("Challenge training changed")
    else:
        OUTPUT.write_text(text)
    models(record)
    for k, v in record["main"].items():
        print(k, v["penalty"], v["development_mae"])


if __name__ == "__main__":
    main()
