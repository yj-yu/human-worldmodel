"""Reconstruct the plain-water arm of Berry 2020 and estimate a single clearance time.

Only summary values go in git. See WATER.md for input checksums, diagram
coordinates, handling of missing intervals and eligibility for each protocol.
"""

from __future__ import annotations

import argparse
import math
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "src/human_worldmodel/studio3d/assets"
SOURCE_HASHES = {
    "P_UCFLOW": "77cb8809dbaf4a3982fd273cdd91963ca444fc7204eaaa7894aa6e2da7dacaa4",
    "P_DEMO": "2e46c6c26bf77cd8989f64011ace12cbf42c0f3e03414eb59acc5328c8f87913",
}


def volume_rate(volumes, times):
    """mL/min from collection one through the final positive timed collection."""
    if len(volumes) != len(times):
        raise ValueError("unpaired collection")
    last = 0
    for i, (v, t) in enumerate(zip(volumes, times, strict=True), 1):
        if math.isfinite(v) and v > 0 and math.isfinite(t) and t > 0:
            last = i
    if not last or any(
        not math.isfinite(v) or v < 0 or not math.isfinite(t) or t <= 0
        for v, t in zip(volumes[:last], times[:last], strict=True)
    ):
        return math.nan
    return sum(volumes[:last]) / sum(times[:last])


def summary(rows):
    rows = sorted(
        (value, w)
        for value, w in rows
        if math.isfinite(value) and math.isfinite(w) and w > 0
    )
    total = sum(w for _, w in rows)
    if not rows:
        raise ValueError("no usable observations")

    def quantile(q):
        cum = 0
        for val, w in rows:
            cum += w
            if cum >= q * total:
                return round(val, 3)
        raise ArithmeticError

    return {
        "n": len(rows),
        "mean": round(sum(v * w for v, w in rows) / total, 3),
        "quartiles": [quantile(q) for q in (0.25, 0.5, 0.75)],
    }


def distribution(raw):
    import pandas as pd

    def read(name):
        file = raw / f"{name}.xpt"
        if sha256(file.read_bytes()).hexdigest() != SOURCE_HASHES[name]:
            raise ValueError(f"source changed: {name}")
        frame = pd.read_sas(file)
        # Some XPORT readers decode a SAS zero as 5.397605e-79.
        return frame.mask(frame.abs() < 1e-65, 0)

    demo = read("P_DEMO")
    examined = demo.query("RIDSTATR == 2 and RIDAGEYR >= 18 and WTMECPRP > 0")
    all_rows = examined.merge(
        read("P_UCFLOW"), on="SEQN", how="left", validate="one_to_one"
    )
    all_rows["rate"] = [
        volume_rate(
            (r.URXVOL1, r.URXVOL2, r.URXVOL3), (r.URDTIME1, r.URDTIME2, r.URDTIME3)
        )
        for r in all_rows.itertuples()
    ]
    out = []
    for lo, hi in [(18, 80), (18, 29), (30, 44), (45, 59), (60, 74), (75, 80)]:
        group = all_rows.loc[all_rows.RIDAGEYR.between(lo, hi)]
        stats = summary(zip(group.rate, group.WTMECPRP, strict=True))
        out.append(dict(age=lo, upper=hi, examined=len(group), **stats))
    return out


@dataclass(frozen=True)
class Trial:
    label: str
    n: int
    # Relative to the first aliquot. Values before zero refer to prior water.
    drinks: tuple[tuple[int, float], ...]
    start: int
    times: tuple[int, ...]
    observed: tuple[float, ...]


def berry(pre=15):
    return Trial(
        "Berry",
        12,
        ((-60 - pre, 500), (0, 250), (8, 250), (15, 250), (23, 250)),
        -pre,
        (30, 90, 150, 210, 270),
        (255, 720, 1120, 1300, 1423),
    )


def simulate(trial: Trial, tau: float, background: float = 1.0, cap: float = 14.0):
    """Independent one-minute implementation, mL at each sampling time."""
    if not (tau > 0 and background >= 0 and cap >= 0):
        raise ValueError("clearance settings")
    begin = min(trial.start, min(t for t, _ in trial.drinks))
    doses = {}
    for at, ml in trial.drinks:
        doses[at] = doses.get(at, 0) + ml
    accumulated = absorbed = extra = 0.0
    values = {begin: 0.0}
    for t in range(begin, trial.times[-1]):
        accumulated += doses.get(t, 0)
        old = absorbed
        absorbed += (accumulated - absorbed) * (-math.expm1(-1 / 18))
        # Release only the excess already present, never future intake.
        midpoint = (old + absorbed) * 0.5 - extra
        extra += min(cap, max(0, midpoint) * (-math.expm1(-1 / tau)))
        values[t + 1] = extra
    return [
        values[t] - values[trial.start] + (t - trial.start) * background
        for t in trial.times
    ]


def fit(trial, background=1.0):
    def objective(tau):
        y = simulate(trial, tau, background)
        return sum((v - z) ** 2 for v, z in zip(y, trial.observed, strict=True))

    return min(range(20, 241), key=objective)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("raw", type=Path)
    args = parser.parse_args()
    print(distribution(args.raw))
    for period in (10, 15, 25):
        scenario = berry(period)
        fitted = fit(scenario)
        print(period, fitted, [round(x, 1) for x in simulate(scenario, fitted)])
    for offset in (0.46, 0.75, 1.265):
        print(offset, fit(berry(), offset))
