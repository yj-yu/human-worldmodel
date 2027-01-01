"""Four reserved group curves following a historical 50 mg experiment."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import exposure_curated as src
from . import exposure_revision as rev

LOCK = "74d9f109e26f22b68ca9db772365116c4b6a9478"
OUT = Path(__file__).with_suffix(".json")
HASH = {
    "normal": "c262355e5dbd69ddb7c46e779dc85ccd0034704e73cd0c0469f645e0ade86c6c",
    "mild": "ce9d42a506d62b7cd9d2315e7c52325083f7fd0c8f882b885d2bb55ab449063a",
    "moderate": "14f80b1cf05bb4fa8be6a33130c7c18a92c27f0cbfa463b79b8c67ecd1a72331",
    "severe": "0c22f9c43e46285c3dd44f5af6552b2ba8dd983275cb4a9e424643353c4312ff",
}


def name(k):
    return "Macha2014f_empagliflozin_" + k


def requests():
    for k, h in HASH.items():
        fn = name(k) + ".tsv"
        yield fn, src.BASE + "Macha2014f/datasets/" + fn, h


def run(folder):
    d = src.study(folder)
    groups = {k: src.read_profile(folder, name(k), v) for k, v in HASH.items()}
    return {
        "plan": rev.PLAN,
        "lock": LOCK,
        "source": src.COMMIT,
        "development": rev.evaluate_groups(d, "Sarashina2014"),
        "test": rev.evaluate_groups(groups, "Macha2014f"),
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--fetch", action="store_true")
    p.add_argument("--out", type=Path, required=True)
    a = p.parse_args()
    if a.fetch:
        src.fetch(a.folder)
        src.fetch(a.folder, requests())
    data = run(a.folder)
    a.out.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")
    for k, v in data["test"].items():
        print(
            k,
            v["passed"],
            {
                m: round(q["normalized"] * 100.0, 2)
                for m, q in v["summary"]["2"]["score"].items()
            },
        )
