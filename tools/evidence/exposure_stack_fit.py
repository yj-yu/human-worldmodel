"""Learn fed regression weights with publication-level nested splits."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import exposure_fed_inputs as f
from . import exposure_stack as a
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
EXTRA = ("tablet", "seman", "fixed", "macha")


def inputs(curated, external):
    base = a.d.dev(curated)
    checking = f.study(external)
    # Keep the second formulation of Chen's crossover out of training.
    return base | {k: checking[k] for k in EXTRA}


def run(curated, external):
    data = inputs(curated, external)
    row = a.training(data)
    return {
        "names": a.NAMES,
        "multipliers": a.SCALES,
        "order": 3,
        "curation": f.c.COMMIT,
        **row,
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("curated", type=Path)
    p.add_argument("external", type=Path)
    p.add_argument("--out", type=Path, required=True)
    v = p.parse_args()
    results = simplify(run(v.curated, v.external), n=13)
    v.out.write_text(json.dumps(results, indent=2, allow_nan=False) + "\n")
    print(results["settings"])
    print(
        {
            c: {k: round(z["normalized"] * 100, 3) for k, z in r.items()}
            for c, r in results["pooled"].items()
        }
    )
