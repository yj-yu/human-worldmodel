"""Evaluate the locked fed arrival rule on two further profiles and transfers."""

from __future__ import annotations

import argparse
import itertools
import json
from pathlib import Path

import numpy as np

from . import exposure_duration as d
from . import exposure_fed_inputs as src
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
LOCK = "bffccc4c638e684599f965ea2cfc49f6355f4089"
PRIMARY = ("tablet", "seman")
SPEED = 4


def judge(scores, n):
    if n < 2:
        return "inconclusive"
    test = scores["4"]
    z = test["release"]
    better = all(
        z["normalized"] < test[k]["normalized"]
        for k in ("regional", "last", "prior", "release_prior")
    )
    return "passed" if better and z["log"] < test["regional"]["log"] else "failed"


def scan(key, mg):
    nda, size = ("204629", 2) if key == "tablet" else ("206111", 3)
    rows = []
    for shift in itertools.product((-size, 0, size), repeat=4):
        sample = src.read_figure(nda, shift)
        output = d.compare({key: (sample, mg, 1)}, SPEED)
        result = d.combine(output)["4"]
        rows.append(
            {
                "regional": result["regional"]["normalized"],
                "release": result["release"]["normalized"],
                "last": result["last"]["normalized"],
                "difference": result["release"]["normalized"]
                - result["regional"]["normalized"],
                "log_difference": result["release"]["log"] - result["regional"]["log"],
            }
        )
    return {
        "pixels": size,
        "n": len(rows),
        "bounds": {
            k: [min(v[k] for v in rows), max(v[k] for v in rows)] for k in rows[0]
        },
        "wins": sum(int(row["difference"] < 0) for row in rows),
    }


def fasted(observed, mg, events):
    t = np.array(sorted(observed))
    y = np.array([observed[h] for h in t])
    support = d.W.design("fast", mg, events, tuple(t))
    output = {}
    for cut in (1, 2, 4):
        result = support.condition(d.inputs(observed, cut))
        output[str(cut)] = d.evaluate(
            y, t, result["plasma"], result["low"], result["high"], 4
        )
    return output


def run(folder):
    info = json.loads(d.OUT.read_text())
    if info["speed"] != SPEED or info["origin"] != src.c.COMMIT:
        raise ValueError("Release comparison changed")
    data = src.study(folder)
    tests = d.compare(data, SPEED)
    scores = d.combine(tests, PRIMARY)
    scans = {k: scan(k, data[k][1]) for k in ("tablet", "fixed")}
    for k in ("difference", "log_difference"):
        metric = "log" if k == "log_difference" else "normalized"
        ref = tests["seman"]["rows"]["4"]
        delta = ref["release"]["matched"][metric] - ref["regional"]["matched"][metric]
        scans["tablet"]["pooled_" + k] = [
            (x + delta) * 0.5 for x in scans["tablet"]["bounds"][k]
        ]
    return {
        "source": src.c.COMMIT,
        "lock": LOCK,
        "speed": SPEED,
        "profiles": tests,
        "matched": scores,
        "remaining": d.combine(tests, PRIMARY, "remaining"),
        "verdict": judge(scores, len(PRIMARY)),
        "reading": scans,
        "fasted_macha": fasted(*data["macha"]),
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--out", required=True, type=Path)
    a = p.parse_args()
    output = simplify(run(a.folder))
    a.out.write_text(json.dumps(output, indent=2, allow_nan=False) + "\n")
    print(output["verdict"])
    for cut, v in output["matched"].items():
        print(cut, {m: round(x["normalized"] * 100, 2) for m, x in v.items()})
    for k, v in output["profiles"].items():
        print(
            k,
            [
                [
                    round(q[z]["matched"]["normalized"] * 100, 2)
                    for z in ("regional", "release")
                ]
                for q in v["rows"].values()
            ],
        )
