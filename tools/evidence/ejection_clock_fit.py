"""Fit only on EmpkinS. Guardian is reserved for a subsequent test."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from .ejection_clock_model import LAMBDA, complete, fit
from .ejection_clock_source import EMP, PLAN, read, windows

FIT = Path(__file__).with_name("ejection_clock_fit.json")


def plain(x):
    if isinstance(x, dict):
        return {k: plain(v) for k, v in x.items()}
    if isinstance(x, (list, tuple, np.ndarray)):
        return [plain(v) for v in x]
    if isinstance(x, (float, np.floating)):
        return round(float(x), 10)
    if isinstance(x, np.integer):
        return int(x)
    if isinstance(x, np.bool_):
        return bool(x)
    return x


def serial(x):
    return (
        json.dumps(
            plain(x), indent=2, sort_keys=True, ensure_ascii=False, allow_nan=False
        )
        + "\n"
    )


def build(data):
    result = {}
    for key in ("qb", "rb"):
        d = complete(windows(data, key))
        result[key] = {
            "people": len(d),
            "targets": int(d.y.size),
            "models": fit(d),
        }
    return {
        "format": "hwm.ejection.clock.v1",
        "plan": PLAN,
        "training": EMP.doi,
        "annotationHash": EMP.checksum,
        "unit": "ms",
        "penalty": LAMBDA,
        "clocks": result,
    }


def frozen():
    obj = json.loads(FIT.read_bytes())
    if (
        obj["format"] != "hwm.ejection.clock.v1"
        or obj["plan"] != PLAN
        or obj["training"] != EMP.doi
        or obj["annotationHash"] != EMP.checksum
        or obj["penalty"] != LAMBDA
        or set(obj["clocks"]) != {"qb", "rb"}
    ):
        raise ValueError("Incompatible model")
    return obj


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("empkins", type=Path)
    group = ap.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = ap.parse_args()
    text = serial(build(read(args.empkins, EMP)))
    if args.write:
        FIT.write_text(text, encoding="utf-8")
    elif text != FIT.read_text(encoding="utf-8"):
        raise SystemExit("EmpkinS model differs")
    for k, res in frozen()["clocks"].items():
        print(k, res["people"], res["targets"], res["models"]["change"]["diffRate"])


if __name__ == "__main__":
    main()
