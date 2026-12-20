"""Export only frozen weights, study summaries and training support for the 3D lab."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

if __package__:
    from .transfer import RECIPES
else:
    from transfer import RECIPES

HERE = Path(__file__).resolve().parent
JS = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_meal_model.js"


def data():
    fit = (HERE / "meal_fit.json").read_bytes()
    train = json.loads(fit)
    test = json.loads((HERE / "meal_external.json").read_bytes())
    if (
        sha256(fit).hexdigest() != test["model_sha256"]
        or train["protocol"] != test["protocol"]
    ):
        raise ValueError("Expected the fit used at external evaluation")
    keys = ("people", "meals", "scores")
    return {
        "protocol": train["protocol"],
        "sha256": test["model_sha256"],
        "training": train["credit"],
        "validation": test["credit"],
        "times": train["horizons"],
        "inputs": train["inputs"],
        "support": [[min(v), max(v)] for v in zip(*RECIPES.values(), strict=True)],
        "weights": train["weights"],
        "internal": {k: train["internal"][k] for k in keys},
        "external": {k: test[k] for k in (*keys, "in_box", "after_30")},
    }


def render():
    literal = json.dumps(
        data(), separators=(",", ":"), allow_nan=False, ensure_ascii=False
    )
    return f"""// Public aggregates and frozen weights for optional research comparisons.
// Rebuild with tools/evidence/meal_browser.py. Credits and protocol in MEAL_LEARNING.md.
(function (S) {{
  'use strict';
  S.MealModel = Object.freeze({literal});
}})(globalThis.HWMStudio);
"""


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    source = render()
    if args.check:
        if JS.read_text(encoding="utf-8") != source:
            raise ValueError("Stale research weights or evaluation summary")
    else:
        JS.write_text(source, encoding="utf-8")
