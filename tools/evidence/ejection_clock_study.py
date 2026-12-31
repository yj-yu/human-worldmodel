"""EmpkinS held-person comparison and transfer to a separate tilt study."""

from __future__ import annotations

import argparse
from hashlib import sha256
from pathlib import Path

import numpy as np

from . import ejection_clock_source as s
from .ejection_clock_fit import FIT, build, frozen, serial
from .ejection_clock_model import compare, complete, paired

RESULT = Path(__file__).with_name("ejection_clock_results.json")
LOCK = "b7bbb7c72f11896d0216dd6d0c5b394a52e1a3cf"


def transfer(data, slope):
    out = {}
    for key in ("tiltup", "tiltlevel"):
        x = []
        for (person, visit, phase), early in data.items():
            if phase != "pause" or visit != "tilt":
                continue
            later = data.get((person, visit, key))
            if later is not None:
                x.append((later.rate - early.rate, later.interval - early.interval))
        if not x:
            continue
        dx, y = np.asarray(x).T
        hat = dx * slope
        out[key] = {
            "n": len(y),
            "meanRateChange": dx.mean(),
            "meanChange": y.mean(),
            "meanEstimate": hat.mean(),
            "carry": abs(y).mean(),
            "transferred": abs(hat - y).mean(),
            "difference": paired(abs(y - hat) - abs(y)),
        }
    return out


def analyze(emp, gua):
    source = s.read(emp, s.EMP)
    model = frozen()
    if serial(build(source)) != serial(model):
        raise ValueError("Expected frozen model")
    test = s.read(gua, s.GUA)
    result = {
        "format": "hwm.ejection.score.v1",
        "plan": s.PLAN,
        "modelRevision": LOCK,
        "modelHash": sha256(FIT.read_bytes()).hexdigest(),
        "externalSource": s.GUA.doi,
        "externalHash": s.GUA.checksum,
        "windows": {"empkins": s.phases(source), "guardian": s.phases(test)},
        "clocks": {},
    }
    for k in ("qb", "rb"):
        slope = model["clocks"][k]["models"]["change"]["diffRate"]

        def score(raters, primary=False, k=k, slope=slope):
            d = complete(s.windows(source, k, raters))
            return {
                "empkins": compare(d, primary),
                "guardian": transfer(s.windows(test, k, raters), slope),
            }

        result["clocks"][k] = {
            "pooled": score((1, 2), True),
            "rater1": score((1,)),
            "rater2": score((2,)),
        }
    return result


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("empkins", type=Path)
    ap.add_argument("guardian", type=Path)
    group = ap.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = ap.parse_args()
    result = analyze(args.empkins, args.guardian)
    text = serial(result)
    if args.write:
        RESULT.write_text(text, encoding="utf-8")
    elif text != RESULT.read_text(encoding="utf-8"):
        raise SystemExit("Ejection timing scores differ")
    for k, r in result["clocks"].items():
        v = r["pooled"]
        print(
            k,
            "EmpkinS",
            v["empkins"]["n"],
            "people, MAE",
            round(v["empkins"]["scores"]["early"]["mae"], 3),
        )
        for t, scores in v["guardian"].items():
            print(
                k,
                "Guardian",
                t,
                scores["n"],
                round(scores["carry"], 3),
                round(scores["transferred"], 3),
            )


if __name__ == "__main__":
    main()
