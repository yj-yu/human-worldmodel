"""Check both shipped JavaScript model paths against the 93-person reanalysis."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

from human_worldmodel.learning.blood_partial import PartialResponse

if __package__:
    from . import blood_response as study
else:
    import blood_response as study

ASSETS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets"
SCRIPT = """
for (const name of ['blood_data', 'blood', 'blood_train']) require('./hwm_' + name)
const {BloodResponse: B, BloodTrain: T} = HWMStudio
const fitted = T.train(require('node:fs').readFileSync(0, 'utf-8'))
const result = [B.reference(), fitted].map((pack) => {
  const forecasts = pack.subsets.map((_,mask) => {
    const x = [1.5, 6, 2.5, 0.88].map((v,j)=>mask & (1<<j)? Math.log(v): null)
    return B.observe(pack,x).context
  })
  return {model:pack.model,subsets:pack.subsets,forecasts}
})
console.log(JSON.stringify([result, fitted]))
"""


def verify(folder: Path) -> dict[str, float]:
    panel, _, _ = study.cohort(folder)
    header = [f"{k}_{t}" for t in study.TIMES for k in study.MARKERS]
    # Anonymous row indices exist only in the pipe, never on disk.
    rows = [f"r{i}," + ",".join(map(str, row.flat)) for i, row in enumerate(panel)]
    pipe = subprocess.run(
        ["node", "-e", SCRIPT],
        cwd=ASSETS,
        input="person," + ",".join(header) + "\n" + "\n".join(rows),
        text=True,
        capture_output=True,
        check=True,
    )
    runs, fitted = json.loads(pipe.stdout)
    report = json.loads(study.OUTPUT.read_bytes())
    target = report["training"]["model"]
    metrics = report["primary"]
    checks = {}

    def compare(name, actual, expected):
        a, b = np.asarray(actual), np.asarray(expected)
        if a.shape != b.shape:
            raise ValueError(f"{name} dimensions differ")
        error = float(np.max(np.abs(a - b)))
        if not error < 1e-8:
            raise ValueError(f"{name} max error {error:g}")
        checks[name] = max(checks.get(name, 0.0), error)

    masks = json.loads(
        study.OUTPUT.with_name("blood_missing_results.json").read_bytes()
    )
    query = np.log([1.5, 6, 2.5, 0.88])
    for name, run in zip(("reference", "csv"), runs, strict=True):
        for key in ("n", "center", "scale", "common", "own", "weights"):
            compare(name, run["model"][key], target[key])
        for mask, (actual, spec) in enumerate(
            zip(run["subsets"], masks["primary"]["subsets"], strict=True)
        ):
            for field in ("mae", "errors"):
                compare(f"{name} subsets {field}", actual[field], spec[field])
            fit = PartialResponse.fit(panel, mask)
            compare(
                f"{name} partial log ratios",
                run["forecasts"][mask],
                fit.predict_log(query[list(fit.inputs)]),
            )
    compare("input cuts", fitted["cuts"], report["training"]["early_log_percentiles"])
    markers = [metrics["markers"][k] for k in study.MARKERS]
    compare("error bands", fitted["errors"], [m["error_band"] for m in markers])
    score = fitted["scores"]["primary"]
    for observed, expected in zip(
        score["mae"], [metrics["joint"], *markers], strict=True
    ):
        for method in study.METHODS:
            compare("MAE", observed[method], expected["mae"][method])
    for method in ("common", "carry", "own"):
        for key in ("better", "change"):
            compare(
                "comparisons",
                score["vs"][method][key],
                metrics["joint"]["vs"][method][key],
            )
    return checks


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    for label, error in verify(cli.parse_args().folder).items():
        print(f"{label} max absolute difference {error:.3g}")
