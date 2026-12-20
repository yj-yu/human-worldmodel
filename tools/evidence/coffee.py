"""Oral caffeine, Teekachunhatean et al. 2013, CC BY, DOI 10.1155/2013/147238.

Digitize Figure 2 and compare the group curve with the actual JS solver.
No individual records are available. Table 1 contains means of individual
maxima, which can differ from the maximum of the pointwise mean.
"""

from __future__ import annotations

import hashlib
import json
import subprocess
import sys
from pathlib import Path
from statistics import fmean

PDF = "25aca149878f9002581971de562a35e626a9551a8d4b2b5a61a873cedfd28fce"
MINUTES = (0, 10, 20, 30, 40, 60, 90, 120, 240, 480, 720)
SOLVER = Path(__file__).parents[2] / "src/human_worldmodel/studio3d/assets/hwm_dynamics.js"
STUDY = {
    "n": 11,
    "dose": 96.34,
    "mass": 58.86,
    "sip": 1,
    "auc": 13.05,
    "peak": 2.47,
    "time": 26.4,
}


def auc(values: list[float]) -> float:
    """Trapezoids on the study's irregular grid, in mg h/L."""
    if len(values) != len(MINUTES):
        raise ValueError("Unexpected number of samples")
    return sum(
        (values[j] + values[j - 1]) * (MINUTES[j] - MINUTES[j - 1]) / 120 for j in range(1, len(values))
    )


def digitize(path: Path) -> list[float]:
    """Use original PDF coordinates at the ten oral CC curve nodes only."""
    if hashlib.sha256(path.read_bytes()).hexdigest() != PDF:
        raise ValueError("Expected the original PMC3603218.1 PDF")
    from pypdf import PdfReader

    operators = PdfReader(path).pages[3].get_contents().operations
    axis = [(float(a[0]), float(a[1])) for a, op in operators if op in (b"m", b"l")]
    (left, bottom), (_, top) = axis[:2]
    right = axis[15][0]  # 14 h, top right corner of frame
    if (left, bottom, top, right) != (345.782, 627.546, 714.555, 542.668):
        raise ValueError("Check Figure 2 axes")
    # The CC arm (triangles) is the second path. The other arm is excluded.
    xy = [(float(a[-2]), float(a[-1])) for a, op in operators if op == b"c"]
    if len(xy) != 20:
        raise ValueError("Check Figure 2 curves")
    result = [0.0]
    for minute, (x, y) in zip(MINUTES[1:], xy[10:], strict=True):
        estimated = (x - left) * 14 * 60 / (right - left)
        if abs(estimated - minute) > 0.5:
            raise ValueError("Check oral CC sampling times")
        result.append((y - bottom) * 3 / (top - bottom))  # µg/mL = mg/L
    if abs(auc(result) - STUDY["auc"]) > 0.03:
        raise ValueError("Curve disagrees with published 0–12 hour AUC")
    return result


def simulate(mass: float, dose: float, sip: int) -> list[list[float]]:
    script = """
    require(process.argv[1]);
    const D=globalThis.HWMStudio.Dynamics;
    const [mass,amount,duration]=JSON.parse(process.argv[2]);
    const traces=[2.2,6].map(caffeineRate=>Array.from(
      D.plan({mass,caffeineRate},[D.makeEvent("coffee",0,{amount,duration})],720).data.caffeine
    ));
    console.log(JSON.stringify(traces));
    """
    run = subprocess.run(
        ["node", "-e", script, str(SOLVER), json.dumps([mass, dose, sip])],
        check=True,
        capture_output=True,
        text=True,
        timeout=30,
    )
    return json.loads(run.stdout)


def evaluate(path: Path) -> dict:
    observed = digitize(path)

    def rounded(values: list[float]) -> list[float]:
        return [round(x, 4) for x in values]

    result = {
        **STUDY,
        "minutes": MINUTES,
        "observed": rounded(observed),
        "digitized": round(auc(observed), 4),
    }
    traces = simulate(STUDY["mass"], STUDY["dose"], STUDY["sip"])
    for key, trace in zip(("standard", "fast"), traces, strict=True):
        points = [trace[t] for t in MINUTES]
        errors = [a - b for a, b in zip(points[1:], observed[1:], strict=True)]
        result[key] = {
            "points": rounded(points),
            "mae": round(fmean(map(abs, errors)), 4),
            "bias": round(fmean(errors), 4),
            "auc": round(auc(points), 4),
            "peak": round(max(trace), 4),
            "time": trace.index(max(trace)),
        }
    return result


if __name__ == "__main__":
    print(json.dumps(evaluate(Path(sys.argv[1])), indent=2))
