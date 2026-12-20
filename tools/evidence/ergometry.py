"""Compare submaximal cycling with two published studies using production JS.

Aggregate derivatives of Crouter et al. (2019), S1 workbook, and Schantz et al.
(2019), tables 1 and 3, both CC BY 4.0. See README.md for sources and protocol.
Only aggregate comparisons leave the script. Inputs remain local.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from collections import Counter, defaultdict
from math import isfinite
from pathlib import Path
from statistics import fmean
from xml.etree import ElementTree

DYNAMICS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets/hwm_dynamics.js"
STOCKHOLM = "f92f449671e7130577d5795e1665aa8b880472348a6bb12dfc36ed985390a835"
KNOXVILLE = "ab65814806c557c1ebe8f8c5b11939975a6ebeb2aca686b5a1b4b235e9ab4eed"
STAGES = {50: 14, 100: 14, 150: 13, 200: 13}


def verify(path: Path, expected: str) -> bytes:
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("Input does not match the published study version")
    return data


def predict(inputs: list[dict]) -> list[dict]:
    """Send only model inputs. Outcomes and local join keys stay in Python."""
    script = """
    require(process.argv[1]);
    const D = globalThis.HWMStudio.Dynamics;
    const rows = JSON.parse(require('fs').readFileSync(0, 'utf8'));
    console.log(JSON.stringify(rows.map(({kg, watts, rpm, age}) => {
      const event = D.makeEvent('ergometer', 0, {duration: 6, amount: watts, rpm});
      const {data, flags} = D.plan({age, mass:kg, fitness:44}, [event]);
      return {
        demand: D.demand(event,kg)*kg/1000,
        minute6: data.oxygen[6]*kg/1000,
        respiratory_change: data.breaths[6]-data.breaths[0],
        capped: flags.includes('capacity')
      };
    })));
    """
    return json.loads(
        subprocess.run(
            ["node", "-e", script, str(DYNAMICS)],
            input=json.dumps(inputs, allow_nan=False),
            text=True,
            capture_output=True,
            check=True,
            timeout=30,
        ).stdout
    )


def comparison(observed: list[float], predicted: list[float]) -> dict:
    errors = [a - b for a, b in zip(predicted, observed, strict=True)]
    return {
        "observed": round(fmean(observed), 4),
        "model": round(fmean(predicted), 4),
        "bias": round(fmean(errors), 4),
        "mae": round(fmean(map(abs, errors)), 4),
    }


def interval(errors: list[tuple[int, float]]) -> list[float]:
    """Percentile interval of stage-weighted MAE, clustering on people."""
    import numpy as np

    groups: dict[int, list[float]] = defaultdict(list)
    for subject, error in errors:
        groups[subject].append(abs(error))
    sums = np.array([sum(row) for row in groups.values()])
    sizes = np.array([len(row) for row in groups.values()])
    indices = np.random.default_rng(4600374).integers(len(groups), size=(10000, len(groups)))
    estimates = sums[indices].sum(axis=1) / sizes[indices].sum(axis=1)
    return np.quantile(estimates, [0.025, 0.975]).round(4).tolist()


def knoxville(path: Path) -> dict:
    from io import BytesIO

    from openpyxl import load_workbook

    book = load_workbook(BytesIO(verify(path, KNOXVILLE)), read_only=True, data_only=True)
    try:
        header, *rows = list(book["Data Entry"].values)
    finally:
        book.close()
    columns = (
        "ID",
        "Work Rate",
        "Age",
        "Weight (kg)",
        "VO2-Douglas Bag (l/min)",
        "RF-K5 Breath by Breath (br/min)",
    )
    positions = [header.index(name) for name in columns]
    cases = [tuple(row[i] for i in positions) for row in rows]
    rest = {key: (age, mass, rf) for key, watts, age, mass, _, rf in cases if watts == 0}
    if len(rest) != 15 or len({(r[0], r[1]) for r in cases}) != len(rows):
        raise ValueError("Expected one row per participant and work rate")
    inputs, observed = [], []
    for subject, watts, _, _, vo2, rf in cases:
        if watts not in STAGES:
            continue
        age, kg, baseline = rest[subject]
        if not all(isfinite(x) and x > 0 for x in [age, kg, vo2, rf, baseline]):
            raise ValueError("Missing primary or secondary measurement")
        inputs.append({"age": age, "kg": kg, "watts": watts})
        observed.append((subject, watts, vo2, rf - baseline))
    if Counter(item[1] for item in observed) != STAGES:
        raise ValueError("Workload counts disagree with the publication")
    pairs = list(zip(observed, predict(inputs), strict=True))

    def summarize(pairs: list[tuple]) -> dict:
        vo2 = [row[2] for row, _ in pairs]
        return {
            "n": len(pairs),
            "people": len({row[0] for row, _ in pairs}),
            "capped": sum(out["capped"] for _, out in pairs),
            "demand": comparison(vo2, [out["demand"] for _, out in pairs]),
            "minute6": comparison(vo2, [out["minute6"] for _, out in pairs]),
            "breaths": comparison(
                [row[3] for row, _ in pairs], [out["respiratory_change"] for _, out in pairs]
            ),
        }

    total = summarize(pairs)
    total["interval"] = interval([(r[0], out["demand"] - r[2]) for r, out in pairs])
    total["stages"] = [dict(watts=w, **summarize([p for p in pairs if p[0][1] == w])) for w in STAGES]
    return total


def stockholm(path: Path) -> dict:
    # Read only the pinned open-access XML, not arbitrary XML or downloaded code.
    root = ElementTree.fromstring(verify(path, STOCKHOLM))
    if "50 revolutions per minute" not in "".join(root.itertext()):
        raise ValueError("Unknown cadence")

    def table(suffix: str) -> list[list[str]]:
        rows = root.findall(f".//table-wrap[@id='pone.0219741.t{suffix}']//tr")
        return [
            [" ".join(text.strip() for text in cell.itertext() if text.strip()) for cell in row]
            for row in rows
        ]

    groups, trials = table("001"), table("003")
    result, basic, paced = [], [], []
    for index, offset, n in [(2, 8, 10), (1, 0, 9)]:
        group = groups[index]
        if f"n = {n}" not in group[0]:
            raise ValueError("Unexpected published group")
        age, kg = (int(group[i].split()[0]) for i in (1, 3))
        # Fixed stages only. At the third stage some cyclists rode at lower power.
        for trial in trials[3:5]:
            workload, test, retest = trial[offset : offset + 3]
            watts = int(workload.removesuffix(" W"))
            if "±" not in test or "±" not in retest:
                raise ValueError("Missing test/retest mean")
            test, retest = (float(v.split()[0]) for v in (test, retest))
            sample = {"age": age, "kg": kg, "watts": watts}
            basic.append(sample)
            paced.append(dict(sample, rpm=50))
            result.append({"kg": kg, "n": n, "watts": watts, "test": test, "retest": retest})
    obs = [(r["test"] + r["retest"]) / 2 for r in result]
    for name, rows in (("power", basic), ("cadence", paced)):
        for row, model in zip(result, predict(rows), strict=True):
            row[name] = round(model["demand"], 6)
    return {
        "stages": result,
        "power": comparison(obs, [r["power"] for r in result]),
        "cadence": comparison(obs, [r["cadence"] for r in result]),
    }


def evaluate(knoxville_xlsx: Path, stockholm_xml: Path) -> dict:
    return {"knoxville": knoxville(knoxville_xlsx), "stockholm": stockholm(stockholm_xml)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("knoxville", type=Path)
    parser.add_argument("stockholm", type=Path)
    args = parser.parse_args()
    print(json.dumps(evaluate(args.knoxville, args.stockholm), allow_nan=False, indent=2))
