"""Replay the six reference treadmill protocols as separate cuff-complete groups.

Individual outcomes, movements and intervals are never shipped to Studio.
A neural group forecast is the mean of forecasts made for each group member,
not a forecast for a fictitious participant with the group-average profile.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import cooldown_model as m
    from . import cooldown_score as s
else:
    import cooldown_model as m
    import cooldown_score as s

MPH = 1.609344
# Cardiovascular Fitness Procedures Manual, Appendix H.
# Warm-up and two graded stages. Reported recovery is always at level 2 mph.
# mph warm, mph both stages, percent warm-up, stage one, stage two
PROTOCOLS = (
    (1.7, 2.1, 0, 0.5, 4.5),
    (2.0, 2.3, 1, 2, 6.5),
    (2.2, 2.7, 2, 3, 7.5),
    (2.7, 3.1, 2, 4, 8.5),
    (3.0, 3.7, 3, 4, 8.0),
    (3.1, 3.7, 3.5, 5.5, 10.0),
    (3.2, 3.7, 5, 7, 12.5),
    (3.6, 3.7, 5, 8.5, 14.5),
)
PATH = m.HERE / "cooldown_replay.json"
FORECASTS = (
    "early",
    "initial",
    "update",
    "netInitial",
    "netUpdate",
    "context",
    "pressureEarly",
    "pressureInitial",
    "pressureUpdate",
    "pressurePulse",
    "pressureBoth",
)


def summary(x, models):
    if len(x) < 50:
        raise ValueError("Small replay group")
    groups = {
        k: s.r(m.column(x, k).mean())
        for k in (*"REFYPQZ", "CVDWHR", "CVDS1HR", "RIDAGEYR", "CVDVOMAX")
    }
    out = {}
    for key in FORECASTS:
        spec = models[key]
        # Pass only variables already available at issue.
        values = m.predict(spec, x[spec["inputs"]])
        truth = m.column(x, spec["target"])
        out[key] = {
            "mean": s.r(values.mean()),
            "mae": s.r(np.mean(np.abs(values - truth))),
        }
    return {"n": len(x), "means": groups, "predictions": out}


def calculate(folder):
    test = m.load(folder, "2003")
    models = s.locked()["models"]
    signals = m.source(test, m.CONTEXT[2:8])
    used = np.zeros(len(test), int)
    output = {}
    for number, (u, v, a, b, c) in enumerate(PROTOCOLS, 1):
        reference = np.array([u * MPH, v * MPH, v * MPH, a, b, c])
        mask = np.max(np.abs(signals - reference), 1) < 1e-9
        eligible = m.subset(test.loc[mask])
        if len(eligible) < 50:
            continue
        output[str(number)] = summary(eligible, models)
        used += mask
    if set(output) != set("234567") or np.max(used) > 1:
        raise ValueError("Changed workload groups")
    return {
        "cycle": "2003",
        "models": s.DIGEST,
        "n": sum(v["n"] for v in output.values()),
        "groups": output,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--write", action="store_true")
    args = p.parse_args()
    expected = calculate(args.folder)
    if args.write:
        PATH.write_text(m.encode(expected), encoding="utf-8")
    elif m.encode(expected) != PATH.read_text(encoding="utf-8"):
        raise SystemExit("Group replay changed")
    print(
        "Verified",
        expected["n"],
        "paired tests in",
        len(expected["groups"]),
        "protocol groups",
    )


if __name__ == "__main__":
    main()
