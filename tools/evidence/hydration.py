"""Reconstruct the plain-water arm of Berry 2020 and estimate a single clearance time.

Only summary values go in git. See WATER.md for input checksums, diagram
coordinates, handling of missing intervals and eligibility for each protocol.
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
from dataclasses import dataclass, replace
from hashlib import sha256
from itertools import accumulate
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


def transfers():
    young = Trial(
        "young",
        12,
        ((-75, 500), (0, 250), (15, 250), (30, 250), (45, 250)),
        60,
        (120, 180, 240),
        (825, 1082, 1177),
    )
    first = Trial(
        "repeat1",
        15,
        ((-60, 500), (0, 250), (8, 250), (15, 250), (23, 250)),
        -60,
        (90, 150, 210, 270),
        (670, 1015, 1170, 1260),
    )
    return [
        Trial(
            "Pence",
            18,
            ((-70, 473), (0, 250), (8, 250), (15, 250), (23, 250)),
            -5,
            (30, 90, 150, 210, 270),
            (170, 755, 1180, 1365, 1440),
        ),
        young,
        replace(young, label="older", n=11, observed=(544, 791, 987)),
        Trial(
            "metered",
            30,
            tuple((i * 15, 62.5) for i in range(16)),
            0,
            (60, 120, 240, 360),
            tuple(accumulate((156, 270, 365, 262))),
        ),
        first,
        replace(first, label="repeat2", observed=(725, 1090, 1210, 1290)),
    ]


def errors(calc, truth):
    delta = [a - b for a, b in zip(calc, truth, strict=True)]
    return [
        round(sum(abs(v) for v in delta) / len(delta), 2),
        round(sum(delta) / len(delta), 2),
    ]


def evaluate(trial):
    pred = simulate(trial, 113)
    baseline = simulate(trial, 113, cap=0)
    return {
        "id": trial.label,
        "n": trial.n,
        "start": trial.start,
        "drinks": trial.drinks,
        "times": trial.times,
        "observed": trial.observed,
        "estimated": [round(v, 2) for v in pred],
        "base": baseline,
        "score": errors(pred, trial.observed),
        "baseline": errors(baseline, trial.observed),
    }


def certify(studies):
    """Replay precisely the above protocols via the shipped JS simulator."""
    engine = r"""
const fs=require("node:fs");
require("./hwm_dynamics.js");
const D=globalThis.HWMStudio.Dynamics;
const out=JSON.parse(fs.readFileSync(0,"utf8")).map(t=>{
 const zero=Math.min(t.start,...t.drinks.map(([min])=>min));
 const events=t.drinks.map(([min,ml])=>D.makeEvent("water",min-zero,{amount:ml}));
 const {diuresis}=D.plan({},events,t.times.at(-1)-zero).data;
 return t.times.map(min=>diuresis[min-zero]-diuresis[t.start-zero]+min-t.start)
});
console.log(JSON.stringify(out));
"""
    predictions = json.loads(
        subprocess.check_output(
            ["node", "-e", engine], input=json.dumps(studies), cwd=ASSETS, text=True
        )
    )
    for trial, calc in zip(studies, predictions, strict=True):
        for x, y in zip(trial["estimated"], calc, strict=True):
            if abs(x - y) > 0.00501:
                raise ValueError(f"{trial['id']} replay mismatch {x} vs {y}")


def build(raw):
    population = distribution(raw)
    if fit(berry()) != 113 or round(population[0]["mean"]) != 1:
        raise ValueError("Reconcile training summary with reference version")
    trials = [berry(), *transfers()]
    studies = [evaluate(t) for t in trials]
    for t, out in zip(trials, studies, strict=True):
        if t.label in ("young", "older", "repeat1", "repeat2"):
            start = -15 if t.label in ("young", "older") else 0
            out["alternative"] = {
                "start": start,
                "score": evaluate(replace(t, start=start))["score"],
            }
        if t.label in ("Pence", "repeat1", "repeat2"):
            direct = [berry().observed[berry().times.index(x)] for x in t.times]
            out["lookup"] = errors(direct, t.observed)
    certify(studies)
    return {"survey": population, "trials": studies}


def render(data):
    payload = json.dumps(data, separators=(",", ":"), allow_nan=False)
    return (
        "// Summary data only. Generated by tools/evidence/hydration.py.\n"
        "// Survey design, CC BY attributions and limitations in tools/evidence/WATER.md.\n"
        "(function (S) {\n  'use strict';\n  S.WaterData = Object.freeze("
        + payload
        + ");\n})(globalThis.HWMStudio);\n"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("raw", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    result = build(args.raw)
    print(result["survey"][0])
    for trial in result["trials"]:
        print(
            trial["id"],
            trial["score"],
            trial.get("alternative", ""),
            trial.get("lookup", ""),
        )
    output = ASSETS / "hwm_water_data.js"
    js = render(result)
    if args.check:
        if output.read_text(encoding="utf-8") != js:
            raise SystemExit("Stale water summary")
    else:
        output.write_text(js, encoding="utf-8")
