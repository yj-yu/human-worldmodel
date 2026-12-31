"""Export fitted pulse models and study-level checks for local use."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TARGET = (
    ROOT.parents[1]
    / "src"
    / "human_worldmodel"
    / "studio3d"
    / "assets"
    / "hwm_meal_heart_data.js"
)
RECIPES = [
    [268, 24, 22, 10.5],
    [448, 66, 22, 10.5],
    [608, 66, 66, 10.5],
    [712, 66, 22, 42],
]
# Central 90% by eligible breakfast. Round outwards to integers for a warning only.
CENTRAL = [[399, 621], [69, 104], [71, 107], [71, 108], [70, 111], [67, 111]]


def verify(archive):
    import numpy as np

    from .meal_heart_data import ENERGY, panel, read
    from .meal_heart_data import RECIPES as MACROS

    assert sorted([k, *m[:3]] for k, m in zip(ENERGY, MACROS, strict=True)) == RECIPES
    d = panel(read(archive)[0])
    values = np.column_stack([d.start % 1440, d.baseline, d.y + d.baseline[:, None]])
    lo, hi = np.percentile(values, [5, 95], axis=0)
    np.testing.assert_array_equal(np.column_stack([np.floor(lo), np.ceil(hi)]), CENTRAL)


def study(r):
    def timepoint(v):
        return {
            "mae": {k: item["mae"] for k, item in v["models"].items()},
            "error": {k: item["errorByTime"] for k, item in v["models"].items()},
            "comparison": {
                k: [item["delta"], *item["interval"]]
                for k, item in v["primary"].items()
            },
            "passed": v["passed"],
        }

    return {
        "people": r["participants"],
        "meals": r["meals"],
        "scores": [timepoint(r[k]) for k in ["30", "60", "90"]],
        "bands": r["30"]["bands"],
        "substitution": [r["matching"][k] for k in ["people", "delta", "interval"]],
    }


def render():
    fit = json.loads((ROOT / "meal_innovation_fit.json").read_text())
    report = json.loads((ROOT / "meal_innovation_results.json").read_text())
    if fit["plan"] != report["plan"] or fit["source"] != report["sources"]["cgmacros"]:
        raise ValueError("Check outcome provenance")
    license_info = {
        "title": "Morning shake pulse forecasts ∙ HWM research prototype",
        "attribution": "Adapted from Gutierrez-Osuna, Kerr, Mortazavi and Das, CGMacros v1.0.0 (2025), PhysioNet. Trained regressions and neural networks. No individual records. No endorsement.",
        "licenseURL": "creativecommons.org/licenses/by-nc-sa/4.0/",
        "documentation": "tools/evidence/MEAL_INNOVATION.md",
        "warning": "Noncommercial research only. Uncertain wrist forecasts. Not for clinical use.",
    }
    data = {
        "model": {
            **license_info,
            "fit": fit,
            "recipes": RECIPES,
            "central": CENTRAL,
            "features": "Clock angle = 2π * local minutes / 1440. Recipes = kcal, carbohydrate, protein and fat (g).",
            "observation": "Use median pulse (bpm) in [-15,0), [20,30), [50,60), [80,90), [110,120) min relative to food. Supply only the first one to four windows. All learned targets after baseline are changes in bpm.",
        },
        "sources": report["sources"],
        "studies": [
            study(report["cgmacros"]),
            study(report["brno"]["main"]),
            study(report["duke"]["main"]),
        ],
    }
    header = """/* CGMacros v1.0.0 derivatives (CC BY-NC-SA 4.0), BUT CGM (CC BY 4.0)
 * and BIG IDEAs (ODC-By). Attribution, processing and limitations in
 * tools/evidence/MEAL_INNOVATION.md. Built by meal_innovation_assets.py.
 */
"""
    return (
        header
        + "globalThis.HWMStudio.MealHeartData = Object.freeze("
        + json.dumps(
            data, ensure_ascii=False, indent=2, allow_nan=False, sort_keys=True
        )
        + ");\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--archive", type=Path)
    args = parser.parse_args()
    if args.archive:
        verify(args.archive)
    if args.check:
        if TARGET.read_text(encoding="utf-8") != render():
            raise SystemExit("Run python -m tools.evidence.meal_innovation_assets")
    else:
        TARGET.write_text(render(), encoding="utf-8")
