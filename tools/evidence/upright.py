"""Reanalyse the upright bouts in Bentley et al. 2025, doi:10.1113/EP092256.

The published columns starting with D are changes from seated baseline.
Use the upright bouts only, keep both stages paired by participant and
publish only aggregates. HR labels fail a cross-check against Table 2.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from io import BytesIO
from math import isfinite
from pathlib import Path
from statistics import fmean, stdev

DYNAMICS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets/hwm_dynamics.js"
SHA = "382cd529583d803442505493f1e9b4b41db320ac5ee260392a09a7a06e7250de"
POWER = (50, 100)
COLUMNS = {
    "oxygen": (9, "Rate of Oxygen Consumption (L/min)"),
    "breaths": (24, "Breathing Frequency (breaths/min)"),
    "muscle": (39, "Skeletal Muscle Saturation(%)"),
    "flow": (44, "Cardiac Output (L/min)"),
    "stroke": (49, "Stroke Volume (ml)"),
}


def read(path: Path) -> list[tuple]:
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != SHA:
        raise ValueError("Expected the Bentley et al. PMC11868019.1 supporting workbook")
    import openpyxl

    book = openpyxl.load_workbook(BytesIO(data), read_only=True, data_only=True)
    try:
        names, labels, *rows = book.active.values
    finally:
        book.close()
    if len(rows) != 20 or labels[3:6] != ("Age", "Height (cm)", "Weight (kg)"):
        raise ValueError("Unexpected participants")
    for column, label in COLUMNS.values():
        if names[column] != label or labels[column : column + 4] != (
            "Seated Baseline",
            "DUR50W",
            "DSUR50W",
            "DUR100W",
        ):
            raise ValueError("Expected change from seated baseline")
    # Use no HR cells in predictions, model evaluation or displays. The
    # purported resting mean is 43.2, inconsistent with 78 bpm in Table 2.
    if names[54] != "Heart Rate (bpm)" or fmean(r[54] for r in rows) != 43.2:
        raise ValueError("Recheck the HR exclusion against Table 2")
    for row in rows:
        for col, _ in COLUMNS.values():
            if not all(isfinite(row[i]) for i in (col, col + 1, col + 3)):
                raise ValueError("Incomplete measurement")
        if not all(0 <= row[39] + row[i] <= 100 for i in (40, 42)):
            raise ValueError("Invalid muscle oxygen saturation")
    # Section 3.2 and 3.3 upright marginal means (rounded independently).
    for col, target, tol in [(9, 1.154, 0.002), (39, -21, 0.5), (44, 6.4, 0.05), (49, 14, 0.5)]:
        value = fmean(row[i] for row in rows for i in (col + 1, col + 3))
        if abs(value - target) > tol:
            raise ValueError("Check which posture and units the column reports")
    return rows


def predict(inputs: list[dict]) -> list[list[dict]]:
    """No participant outcomes, cadence, power-stage responses or recovery as inputs."""
    program = """
    require(process.argv[1]);
    const D=globalThis.HWMStudio.Dynamics;
    const inputs=JSON.parse(require('fs').readFileSync(0,'utf8'));
    const results=inputs.map(person=>[50,100].map(amount=>{
      const e=D.makeEvent('ergometer',0,{amount,duration:5});
      const {data:d,flags}=D.plan(person,[e],5);
      if(flags.includes('capacity'))throw Error('Unsupported workload');
      const delta=k=>d[k][5]-d[k][0];
      return {oxygen:delta('oxygen')*person.mass/1000,flow:delta('flow'),
              breaths:delta('breaths'),stroke:delta('stroke')};
    }));
    console.log(JSON.stringify(results));
    """
    result = subprocess.run(
        ["node", "-e", program, str(DYNAMICS)],
        input=json.dumps(inputs, allow_nan=False),
        text=True,
        capture_output=True,
        check=True,
    )
    return json.loads(result.stdout)


def evaluate(path: Path) -> dict:
    rows = read(path)
    people = [{"age": r[3], "height": r[4], "mass": r[5]} for r in rows]
    outputs = predict(people)
    stages = []
    for j, power in enumerate(POWER):
        values = {}
        for key, (col, _) in COLUMNS.items():
            observed = [row[col + 1 + 2 * j] for row in rows]
            summary = {"mean": round(fmean(observed), 4), "sd": round(stdev(observed), 4)}
            if key != "muscle":
                model = [out[j][key] for out in outputs]
                errors = [m - o for m, o in zip(model, observed, strict=True)]
                summary.update(
                    predicted=round(fmean(model), 4),
                    mae=round(fmean(map(abs, errors)), 4),
                    bias=round(fmean(errors), 4),
                )
            values[key] = summary
        stages.append({"power": power, "values": values})
    return {
        "n": len(rows),
        "breathingRest": round(fmean(row[COLUMNS["breaths"][0]] for row in rows), 4),
        "stages": stages,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    print(json.dumps(evaluate(parser.parse_args().workbook), allow_nan=False, indent=2))
