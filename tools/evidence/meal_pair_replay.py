"""Release additional Bath means for replay. No participant curves are saved."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_pair_fit as fit
    from . import meal_pair_transfer as transfer
else:
    import meal_pair_fit as fit
    import meal_pair_transfer as transfer

m = transfer.m
FILE = m.ROOT / "meal_pair_replay.json"


def run(directory):
    _, saved = transfer.frozen()
    blood, sensor = m.source.read(directory)
    inputs, y = fit.training_data(blood, sensor, m.reference())
    pred = fit.crossfit(inputs, y)
    out = {}
    for i, name in enumerate(m.source.FOODS):
        result = {}
        for k in ("paired", "history", "body", "hold"):
            v = pred[k][:, i]
            result[k] = {
                "point": v.mean(axis=0),
                "error": abs(v - y[:, i]).mean(axis=0),
            }
        ref = saved["menu"][name]
        for key, other in (("point", "forecast"), ("error", "error")):
            np.testing.assert_allclose(
                result["paired"][key], ref[other], atol=1e-9, rtol=0
            )
        out[name] = {
            "methods": result,
            "cgm": (sensor[:, i] - sensor[:, i, :1]).mean(axis=0),
            "capillary": (blood[:, i] - blood[:, i, :1]).mean(axis=0),
        }
    return {"dev": transfer.DEV, "size": len(blood), "menu": out}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("bath", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    fit.score.common.dump(FILE, run(args.bath), args.check)
    print("Verified seven mean trajectories and their held-out errors")
