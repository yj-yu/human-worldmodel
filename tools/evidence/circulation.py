"""Compare normal-air cycling in two environments with Sotiridis et al., 2020.

Adapted aggregate means (SD) from Tables 1 and 3, DOI 10.14814/phy2.14355,
CC BY 4.0. Compare the two groups before training. No row-level estimates,
hypoxic trials, training effects or ramp-to-exhaustion sweat totals.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path
from statistics import fmean
from xml.etree import ElementTree

DYNAMICS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets/hwm_dynamics.js"
SOURCE = "0a01e9e252ecb9ac9655cb4f86f1fbc639678b865e9e030aa5e6d9cd8a92926a"
# Chamber averages from Methods. Wind was reported as <0.5 m/s.
ROOMS = [
    {"temperature": 23.2, "humidity": 47.2, "air": 0.3},
    {"temperature": 34.1, "humidity": 48.1, "air": 0.3},
]
METRICS = {"hr": "HR (bpm)", "flow": "CO (L·min−1)", "stroke": "SV (ml)", "oxygen": "VO2 (ml·min−1)"}


def measurements(cell: str, divisor: int = 1) -> list[float]:
    """Read mean and SD only. Refuse ranges or unexpected footnote text."""
    m = re.fullmatch(r"(\d[\d,]*(?:\.\d+)?) \((\d+(?:\.\d+)?)\)[*†‡§#]*", cell)
    if not m:
        raise ValueError(f"Unexpected mean and SD {cell!r}")
    return [float(v.replace(",", "")) / divisor for v in m.groups()]


def cohorts(path: Path) -> list[dict]:
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != SOURCE:
        raise ValueError("Expected Sotiridis et al., PMC7023889.1 XML")
    root = ElementTree.fromstring(data)

    def table(number: int) -> list[list[str]]:
        node = root.find(f".//table-wrap[@id='phy214355-tbl-{number:04}']")
        if node is None:
            raise ValueError("Missing data table")
        return [
            ["".join(c.itertext()).strip().replace("\xa0", " ") for c in r] for r in node.findall(".//tr")
        ]

    profiles, outcomes = table(1), table(3)
    if outcomes[1] != ["NOR", "HYP", "HE"] * 2 or outcomes[0][1] != "Pretraining":
        raise ValueError("Unexpected condition order")
    records = []
    for i, label in enumerate(("More Fit", "Less Fit")):
        if profiles[0][i + 1].lower() != label.lower() + " (n = 10)":
            raise ValueError("Unexpected group or sample size")
        baseline = {row[0]: measurements(row[i + 1])[0] for row in profiles[1:]}
        first = next(j for j, r in enumerate(outcomes) if r[0] == label)
        start = next(j for j in range(first + 1, len(outcomes)) if outcomes[j][0] == METRICS["hr"])
        rows = {r[0]: r for r in outcomes[start : start + 4]}
        observed = [
            {
                k: measurements(rows[title][column], 1000 if k == "oxygen" else 1)
                for k, title in METRICS.items()
            }
            for column in (1, 3)
        ]
        profile = {
            "age": baseline["Age (years)"],
            "mass": baseline["Mass (kg)"],
            "height": baseline["Height (cm)"],
            "fitness": baseline["VO2peak (ml·kg−1·min−1)"],
        }
        records.append(
            {
                "person": profile,
                "power": round(0.4 * baseline["Wpeak (W)"], 1),
                "n": 10,
                "observed": observed,
            }
        )
    return records


def predict(inputs: list[dict]) -> list[dict]:
    program = """
    require(process.argv[1]);
    const D=globalThis.HWMStudio.Dynamics;
    const input=JSON.parse(require('fs').readFileSync(0,'utf8'));
    const out=input.map(({person,power,temperature,humidity,air})=>{
      const list=[
        D.makeEvent('heat',0,{amount:temperature,humidity,air,duration:34}),
        D.makeEvent('ergometer',2,{amount:90,duration:2}),
        D.makeEvent('ergometer',4,{amount:power,duration:30}),
      ];
      const {data,flags}=D.plan(person,list,34);
      if(flags.includes('capacity'))throw Error('Unsupported mean workload');
      const ending=k=>data[k].slice(30,35).reduce((a,b)=>a+b)/5;
      return {hr:ending('hr'),flow:ending('flow'),stroke:ending('stroke'),oxygen:ending('oxygen')*person.mass/1000};
    });
    console.log(JSON.stringify(out));
    """
    process = subprocess.run(
        ["node", "-e", program, str(DYNAMICS)],
        input=json.dumps(inputs, allow_nan=False),
        text=True,
        capture_output=True,
        check=True,
    )
    return json.loads(process.stdout)


def evaluate(path: Path) -> dict:
    groups = cohorts(path)
    inputs = [{"person": g["person"], "power": g["power"], **room} for g in groups for room in ROOMS]
    predictions = predict(inputs)
    for i, g in enumerate(groups):
        g["predicted"] = [{k: round(p[k], 4) for k in METRICS} for p in predictions[i * 2 : i * 2 + 2]]
    # Equal weight per published group and environment. These are errors
    # against four means, never errors for 40 independent people.
    mae = {
        k: round(
            fmean(
                abs(p[k] - o[k][0])
                for g in groups
                for p, o in zip(g["predicted"], g["observed"], strict=True)
            ),
            4,
        )
        for k in METRICS
    }
    return {"rooms": ROOMS, "groups": groups, "mae": mae}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("article", type=Path)
    print(json.dumps(evaluate(parser.parse_args().article), indent=2, allow_nan=False))
