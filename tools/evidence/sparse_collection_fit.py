"""Train four conditional plasma interpolators using the Norwegian release alone."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import challenge_data as d
    from . import sparse_collection as s
else:
    import challenge_data as d
    import sparse_collection as s

PLAN = "12bf81f8d23ffa2a5d838c9e520c40f217870657"
OUTPUT = Path(__file__).with_name("sparse_collection_fit.json")


def numerical(value):
    if isinstance(value, (float, np.floating)):
        return round(float(value), 10)
    if isinstance(value, dict):
        return {k: numerical(v) for k, v in value.items()}
    if isinstance(value, (list, tuple, np.ndarray)):
        return [numerical(v) for v in value]
    if isinstance(value, np.integer):
        return int(value)
    if isinstance(value, np.bool_):
        return bool(value)
    return value


def serial(obj):
    return (json.dumps(numerical(obj), allow_nan=False, indent=2) + "\n").encode()


def fit(folder):
    if folder.resolve().is_relative_to(OUTPUT.resolve().parents[2]):
        raise ValueError("Keep all individual files outside the repository")
    x = d.development(folder)[0][..., 0]
    return {
        "plan": PLAN,
        "source": d.TRAIN,
        "sha256": d.source.PINNED["dv47-4956.xlsx"][1],
        "participants": len(x),
        "minutes": s.CLOCK,
        "units": "mg/dL plasma",
        "ridge": s.LAMBDA,
        "models": {key: s.train(key, x).export() for key in s.VISIBLE},
    }


def read():
    obj = json.loads(OUTPUT.read_bytes())
    if (
        obj["plan"] != PLAN
        or obj["participants"] != 57
        or obj["minutes"] != list(s.CLOCK)
        or set(obj["models"]) != s.VISIBLE.keys()
        or any(v["key"] != k for k, v in obj["models"].items())
    ):
        raise ValueError("Incompatible collection fit")
    return {k: s.Model.restore(v) for k, v in obj["models"].items()}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    raw = serial(fit(args.folder))
    if args.write:
        OUTPUT.write_bytes(raw)
    elif raw != OUTPUT.read_bytes():
        raise RuntimeError("Fit mismatch")
    print(len(read()), "masks", hashlib.sha256(raw).hexdigest())
