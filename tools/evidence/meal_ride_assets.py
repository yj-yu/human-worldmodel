"""Minimal static copy for the browser. Only aggregate results and coefficients."""

from __future__ import annotations

import argparse
import json

if __package__:
    from . import meal_ride_precision as p
else:
    import meal_ride_precision as p

t, m = p.t, p.m
DEST = m.HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_meal_ride_data.js"
PREFIX = "// Dublin, Frankfurt, Dunedin. CC BY 4.0. See tools/evidence/MEAL_RIDE.md.\n"
PREFIX += "globalThis.HWMStudio.MealRideData = "


def values():
    t.locked()
    result = json.loads(m.TRANSFER.read_text())
    if m.digest(m.TRANSFER) != p.HASH:
        raise ValueError("Unexpected trial results")
    report = json.loads(m.FIT.read_text())
    return {
        "plan": m.PLAN,
        "freeze": t.FREEZE,
        "source": p.HASH,
        "weights": report["weights"],
        "cost": report["drive_cost"],
        "trials": {
            k: {name: result[k][name] for name in ["gain", "summary", "schedules"]}
            for k in m.SIGNALS
        },
        "bounds": p.run()["capillary"]["zero"],
    }


def script():
    return (
        PREFIX
        + json.dumps(
            values(), separators=(",", ":"), ensure_ascii=False, allow_nan=False
        )
        + ";\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    if cli.parse_args().check:
        if script() != DEST.read_text():
            raise SystemExit("Stale post-meal data")
    else:
        DEST.write_text(script(), encoding="utf-8")
    print("Verified the two external comparisons and readouts")
