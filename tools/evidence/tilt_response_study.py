"""Alignment, transfer and group-level replay of a marked posture change."""

from __future__ import annotations

import argparse
from pathlib import Path

from .ejection_clock_fit import serial
from .tilt_response_labels import analysis
from .tilt_response_model import evaluate, fit, local_updates
from .tilt_response_source import (
    CHANNELS,
    DIRECTIONS,
    DOI,
    PLAN,
    UPDATE,
    panel,
    records,
    require,
    support,
)

ROOT = Path(__file__).parent
FIT = ROOT / "tilt_response_fit.json"
RESULT = ROOT / "tilt_response_results.json"
HASH = "869e427b8bb521aba1401d40f691b1aad3d0d5d567ec0a9d2b79b4fc2901e49c"


def test_phase(data, key):
    d, flow = panel(data, key)
    log = {
        "included": flow,
        "main": evaluate(d, extra=True),
        "exploratory": local_updates(d),
        "scale": d.initial.std(0),
        "observationScale": d.targets[:, UPDATE - 1, :2].std(0),
    }
    for name, opts in (
        ("early", {"shift": -3}),
        ("late", {"shift": 3}),
        ("release", {"release": True}),
        ("pair", {"channels": 2}),
    ):
        y, counts = panel(data, key, **opts)
        log[name] = {
            "included": counts,
            "metrics": evaluate(y) if len(y) >= 3 else None,
        }
    return log, fit(d)


def study(folder, annotations):
    data, sha = records(folder)
    require(sha == HASH, "Expected Guardian release v2")
    results = {
        "format": "hwm.tilt.evaluate.v1",
        "plan": PLAN,
        "source": DOI,
        "digest": sha,
        "coverage": support(data),
        "timing": analysis(annotations),
    }
    params = {
        "format": "hwm.tilt.fit.v1",
        "plan": PLAN,
        "source": DOI,
        "digest": sha,
        "channels": list(CHANNELS),
    }
    for key in DIRECTIONS:
        results[key], params[key] = test_phase(data, key)
    return results, params


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("annotations", type=Path)
    args = p.add_mutually_exclusive_group(required=True)
    args.add_argument("--check", action="store_true")
    args.add_argument("--write", action="store_true")
    a = p.parse_args()
    results, params = study(a.folder, a.annotations)
    for path, obj in ((FIT, params), (RESULT, results)):
        if a.write:
            path.write_text(serial(obj), encoding="utf-8")
        elif serial(obj) != path.read_text(encoding="utf-8"):
            raise SystemExit(f"{path.name} differs")
    for d in DIRECTIONS:
        z = results[d]["main"]
        print(
            d,
            z["n"],
            "people, SV prior and HR update",
            z["late"]["prior"][1],
            z["late"]["pulse"][1],
        )


if __name__ == "__main__":
    main()
