"""Read three mean curves from Neubauer et al. 2026, CC BY 4.0.

The two arms are paired observations from the same 12 adults. Endpoints
from the article text supersede pixel estimates. No SD is digitised.
The acquisition clock is relative to capsule ingestion. See README.md.
"""

from __future__ import annotations

import argparse
import json
from io import BytesIO
from pathlib import Path

import numpy as np
from ergometry import DYNAMICS, verify
from gastric import motility

HASHES = {
    5: "90887848944a5f02960dd6fcaef0dcd46c48674d84f07387313765f9256a5f82",
    6: "531e6bac3c5ec85e50c4ef1be2959fafbd831ae05f5b350f6a17de339c0d95b1",
    7: "d316f8854ffdc66e131727c1596b20cf8f74d3465a75f733f3c286677c830503",
}
TARGET = DYNAMICS.with_name("hwm_gastric_cycle_data.js")
ENDS = (7, 25, 45, 65, 85)
LINES = (98, 224, 364, 503, 643)
GROUPS = (95, 221, 362, 502, 643)
# Fig. 7 orders the bars from slice 3 to 1. Store slice 1 first.
BARS = ((13, -6, -25), (22, 2, -17))


def image(directory: Path, number: int) -> np.ndarray:
    from PIL import Image

    data = verify(directory / "motility" / f"gr{number}.jpg", HASHES[number])
    with Image.open(BytesIO(data)) as photo:
        if photo.size != (679, 331) or photo.mode != "RGB":
            raise ValueError("Unexpected MRI axes")
        return np.asarray(photo, dtype=float)


def line_y(a: np.ndarray, x: int, arm: int) -> float:
    # Sample either side of the vertical error bar. At the first and
    # last observation only one side contains a coloured line.
    columns = [x + sign * j for sign in (-1, 1) for j in range(5, 11)]
    window = a[113:175, columns]
    # Subtract green to separate the red and blue arms, even where
    # antialiasing and JPEG chroma subsampling blend the two traces.
    weights = np.maximum(window[:, :, arm * 2] - window[:, :, 1] - 8, 0).sum(axis=1)
    peak = int(weights.argmax())
    if weights[peak] < 300 or not 4 <= peak < len(weights) - 4:
        raise ValueError("Missing line on the gastric motion graph")
    weights[abs(np.arange(len(weights)) - peak) > 4] = 0
    return float(np.average(np.arange(113, 175), weights=weights))


def bar_y(a: np.ndarray, x: int) -> float:
    # Estimate ink colour near the base of the bar, then follow it up.
    # The second lightest of five pixels excludes the thin SD whisker
    # above the bar as well as a single pale compression artefact.
    strip = 255 - a[289:48:-1, x - 2 : x + 3]
    ink = strip[:22].mean(axis=(0, 1))
    if ink @ ink < 5000:
        raise ValueError("Missing bar on the gastric motion graph")
    coverage = np.sort((strip @ ink) / (ink @ ink), axis=1)[:, 1]
    j = int(np.argmax(coverage < 0.5))
    if j < 22 or max(coverage[j : j + 4]) >= 0.5:
        raise ValueError("Ambiguous bar on the gastric motion graph")
    return float(289 - j + (0.5 - coverage[j]) / (coverage[j - 1] - coverage[j]))


def read(directory: Path) -> list[dict]:
    freq, speed, bars = (image(directory, i) for i in (5, 6, 7))
    text = {(r["arm"], r["minute"]): r for r in motility(directory)}
    rows = []
    for arm in range(2):
        for minute, line, group in zip(ENDS, LINES, GROUPS, strict=True):
            cpm = 2 + (298.5 - line_y(freq, line, arm)) / 146.5
            velocity = 1 + (298.5 - line_y(speed, line, arm)) / 146.5
            rates = [(298.47 - bar_y(bars, group + dx)) / 2.93 for dx in BARS[arm]]
            # Slices 1 and 2 nearly coincide in the first liquid scan.
            # Keep their bar order independent of their measured values.
            if not all(0 < r < 100 for r in rates):
                raise ValueError("Invalid occlusion percentage")
            reported = text.get((arm, minute))
            if reported:
                # Two vertical pixels on any graph. Retain the published
                # values and SDs for endpoints when the checks agree.
                error = max(
                    abs(cpm - reported["cpm"][0]) * 146.5,
                    abs(velocity - reported["speed"][0]) * 146.5,
                    abs(rates[0] - reported["occlusion"][0]) * 2.93,
                )
                if error > 2:
                    raise ValueError("Text and figure disagree on motion endpoints")
                rates[0] = reported["occlusion"][0]
            rows.append(
                {
                    "arm": arm,
                    "start": minute - 3,
                    "minute": minute,
                    "cpm": reported["cpm"] if reported else [round(cpm, 2)],
                    "speed": reported["speed"] if reported else [round(velocity, 2)],
                    "occlusion": reported["occlusion"]
                    if reported
                    else [round(rates[0], 1)],
                    "slices": [round(r, 1) for r in rates],
                }
            )
    return rows


def js(rows: list[dict]) -> str:
    return (
        "// Neubauer et al. 2026, CC BY 4.0. Mean estimates from Figs. 5-7. See tools/evidence/gastric_wave.py.\n"
        "(globalThis.HWMStudio ||= {}).GastricCycles = "
        + json.dumps(rows, allow_nan=False, separators=(",", ":"))
        + ";\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = read(args.directory)
    if args.check:
        if TARGET.read_text() != js(result):
            raise SystemExit("Stale gastric motion data")
    else:
        TARGET.write_text(js(result))
    for row in result:
        print(row["arm"], row["minute"], row["cpm"][0], row["speed"][0], row["slices"])
