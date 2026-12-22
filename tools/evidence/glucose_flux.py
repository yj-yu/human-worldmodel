"""Replay the Bath OGTT and test the fixed assumptions specified in 31bb516.

Inputs from the University of Bath Research Data Archive (CC BY 4.0).
Only group summaries leave the process. See GLUCOSE_FLUX.md for attribution,
the modelling assumptions, the two different integrals and the limitations.
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
from io import BytesIO
from pathlib import Path

import numpy as np
import openpyxl
from openpyxl.utils import column_index_from_string

if __package__:
    from . import flux_figure
    from .ergometry import DYNAMICS, verify
else:
    import flux_figure
    from ergometry import DYNAMICS, verify

SHEET = "1aefb9f0e175bd73c5079936e38362bb39fb1b630d0e7b07cf7bb8afc3626983"
GUIDE = "21ec83ba23035663032e08057af1b9612e5b2ed6bb947cebf1ad57ac2df52ecf"
ARMS = {"BR": "Breakfast-Rest", "FE": "Fasted-Exercise", "BE": "Breakfast-Exercise"}
TIMES = list(range(0, 121, 10))
MG_PER_MMOL = 18.0182
OUTPUT_SOLVER = Path(__file__).with_name("frozen") / "hwm_dynamics.js"
ASSET = DYNAMICS.with_name("hwm_flux_data.js")


def col(name):
    return column_index_from_string(name) - 1


def numeric(values):
    if any(
        not isinstance(v, (int, float, np.floating))
        or isinstance(v, bool)
        or not math.isfinite(v)
        for v in values
    ):
        raise ValueError("Missing or non-numeric measurement in paired visits")
    return np.asarray(values, dtype=float)


def load(directory):
    verify(directory / "readme.docx", GUIDE)
    stream = BytesIO(verify(directory / "bath.xlsx", SHEET))
    book = openpyxl.load_workbook(stream, data_only=True, read_only=True)
    try:
        data = list(book["Sheet1"].values)
    finally:
        book.close()
    titles, minutes, units = data[:3]
    for name, title, unit in [
        ("FQ", "OGTT-derived plasma glucose rate of appearance (RaOGTT)", "g/min"),
        ("S", None, "mmol/L"),
    ]:
        if title and str(titles[col(name)]).strip() != title:
            raise ValueError("Unexpected tracer column")
        for index, t in enumerate(TIMES):
            j = col(name) + index
            if minutes[j] != f"OGTT {t}" or units[j] != unit:
                raise ValueError("Wrong sampling window or unit")
    for name, label, unit in [
        ("O", "Plasma glucose concentrations", "mmol/L"),
        ("HV", "RaOGTT", "g"),
    ]:
        j = col(name)
        if str(titles[j]).strip() != label or units[j] != unit:
            raise ValueError("Unexpected summary field")

    matched = {label: {} for label in ARMS.values()}
    for row in data[4:]:
        if not any(value is not None for value in row):
            continue
        person, arm = row[:2]
        if arm not in matched or type(person) is not int or person in matched[arm]:
            raise ValueError("Unexpected or repeated visit")
        matched[arm][person] = row
    if any(set(values) != set(range(1, 13)) for values in matched.values()):
        raise ValueError("Incomplete visit pairs")
    return {
        key: [matched[label][i] for i in range(1, 13)] for key, label in ARMS.items()
    }


def profile(groups):
    def mean(c):
        return float(numeric([r[col(c)] for r in groups["BR"]]).mean())

    fit = [r[col("N")] for r in groups["BR"] if r[col("N")] != "-"]
    if len(fit) != 11:
        raise ValueError("Unexpected pretest availability")
    return {
        "age": mean("C"),
        "mass": mean("D"),
        "height": mean("E"),
        "fitness": float(numeric(fit).mean()),
        "power": mean("K") / 2,
        "glucose": float(
            numeric([r[col("O")] for rows in groups.values() for r in rows]).mean()
            * MG_PER_MMOL
        ),
    }


def observations(rows):
    def series(name):
        start = col(name)
        return np.stack([numeric(r[start : start + len(TIMES)]) for r in rows])

    glc = series("S")
    rate = series("FQ")
    total = numeric([r[col("HV")] for r in rows])
    if np.any(rate < 0) or np.any(rate[:, 0] != 0) or np.any(total < 0):
        raise ValueError("Check appearance units or indexing")
    return {
        "glucose": (glc - glc[:, :1]) * MG_PER_MMOL,
        "rate": rate,
        "total": total,
        "trapezoid": 5 * (rate[:, 1:] + rate[:, :-1]).sum(axis=1),
    }


def simulate(inputs):
    # Compute the drink pathway alone to mirror the isotope-specific rate.
    # Plasma glucose includes the prehistory. The breakfast cannot affect
    # the 75 g appearance terms in this implementation, but verify it.
    script = """
    require(process.argv[1]);
    const D=globalThis.HWMStudio.Dynamics, e=D.makeEvent;
    const {person,times}=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
    function drink(rate,duration,at=0){
      return e("meal",at,{amount:75,gi:1,duration,...(rate ? {drinkRate:rate}:{})});
    }
    function appearance(rate,duration){
      const run=D.plan(person,[drink(rate,duration)],120);
      const {mass}=D.metabolism(run);
      return {rate:times.map(t=>mass.systemicRate[t]),total:mass.systemic[120]};
    }
    const model=appearance(2.5,5);
    const alternatives={
     solid:appearance(0,5),slow:appearance(1,5),fast:appearance(4,5),
     one:appearance(2.5,1),ten:appearance(2.5,10),
     zero:{rate:times.map(()=>0),total:0},
     constant:{rate:times.map(t=>t?60/120:0),total:60}
    };
    const profiles={};
    for(const key of ["BR","BE","FE"]){
     const events=[];
     if(key!=="FE")events.push(e("meal",0,{amount:65,protein:19,fat:11,gi:.69,duration:10}));
     if(key!=="BR")events.push(e("ergometer",120,{amount:person.power,duration:60}));
     const basal=D.plan(person,events,300);
     const bg=D.metabolism(basal).mass;
     const run=D.plan(person,[...events,drink(2.5,5,180)],300);
     const all=D.metabolism(run).mass;
     times.forEach((t,j)=>{
       const r=all.systemicRate[180+t]-bg.systemicRate[180+t];
       if(Math.abs(r-model.rate[j])>1e-10)throw Error("Appearance not additive");
     });
     if(Math.abs(all.systemic[300]-bg.systemic[300]-model.total)>1e-9) throw Error("Mass attribution");
     profiles[key]=times.map(t=>run.data.glucose[180+t]-run.data.glucose[180]);
    }
    console.log(JSON.stringify({model,alternatives,profiles}));
    """
    proc = subprocess.run(
        ["node", "-e", script, str(OUTPUT_SOLVER)],
        text=True,
        check=True,
        capture_output=True,
        timeout=30,
        input=json.dumps({"person": inputs, "times": TIMES}, allow_nan=False),
    )
    return json.loads(proc.stdout)


def interval(delta):
    """Resample complete participants, preserving the crossover."""
    delta = numeric(list(delta))
    if delta.ndim != 1 or not delta.size:
        raise ValueError("Expected one score per participant")
    take = np.random.default_rng(42).integers(0, len(delta), size=(5000, len(delta)))
    means = delta[take].mean(axis=1)
    return np.r_[delta.mean(), np.quantile(means, [0.025, 0.975])]


def error_each(observed, estimate):
    if observed.shape[1] != len(TIMES) or len(estimate) != len(TIMES):
        raise ValueError("Unexpected clock")
    return np.abs(observed[:, 1:] - np.asarray(estimate)[None, 1:]).mean(axis=1)


def band(values):
    return {
        "mean": values.mean(axis=0),
        "quartiles": np.quantile(values, [0.25, 0.75], axis=0),
    }


def summarize(observed, replay):
    conditions = {}
    model = replay["model"]

    def rate_mae(arm):
        return np.stack(
            [error_each(o["rate"], arm["rate"]) for o in observed.values()]
        ).mean(axis=0)

    primary = rate_mae(model)

    def score(arm):
        mae = rate_mae(arm)
        return {**arm, "mae": mae.mean(), "difference": interval(primary - mae)}

    for key, row in observed.items():
        predicted = replay["profiles"][key]
        glucose = error_each(row["glucose"], predicted)
        flat = error_each(row["glucose"], np.zeros(len(TIMES)))
        conditions[key] = {
            "rate": band(row["rate"]),
            "peak": TIMES[int(row["rate"].mean(axis=0).argmax())],
            "rateMAE": error_each(row["rate"], model["rate"]).mean(),
            "total": row["total"].mean(),
            "trapezoid": row["trapezoid"].mean(),
            "totalMAE": np.abs(row["total"] - model["total"]).mean(),
            "glucose": band(row["glucose"]),
            "predicted": predicted,
            "glucoseMAE": glucose.mean(),
            "flatMAE": flat.mean(),
        }
    return {
        "version": 1,
        "protocol": "31bb516",
        "people": 12,
        "times": TIMES,
        "arms": conditions,
        "model": {
            **model,
            "mae": primary.mean(),
            "peak": TIMES[int(np.argmax(model["rate"]))],
        },
        "benchmarks": {k: score(v) for k, v in replay["alternatives"].items()},
        "contrasts": {
            k: interval(observed["BE"]["total"] - observed[k]["total"])
            for k in ("BR", "FE")
        },
    }


def portable(data):
    if isinstance(data, dict):
        return {k: portable(v) for k, v in data.items()}
    if isinstance(data, np.ndarray):
        return portable(data.tolist())
    if isinstance(data, list):
        return [portable(v) for v in data]
    if isinstance(data, (float, np.floating)):
        return round(float(data), 5)
    return data


def render(summary):
    js = json.dumps(summary, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    return (
        "// Group means, quartiles and computed error summaries only. tools/evidence/glucose_flux.py\n"
        "// Edinburgh et al., University of Bath, CC BY 4.0. Methods and attribution in GLUCOSE_FLUX.md.\n"
        "(function (S) {\n  'use strict';\n  S.FluxData = Object.freeze("
        + js
        + ");\n})(globalThis.HWMStudio);\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    groups = load(args.directory)
    inputs = profile(groups)
    observed = {k: observations(rows) for k, rows in groups.items()}
    data = portable({**summarize(observed, simulate(inputs)), "inputs": inputs})
    print(inputs)
    print(data["model"], data["contrasts"])
    for arm, v in data["arms"].items():
        print(arm, {k: x for k, x in v.items() if not isinstance(x, (dict, list))})
    for name, v in data["benchmarks"].items():
        print(name, v["mae"], v["difference"])
    figure = flux_figure.render(data)
    if args.check:
        if flux_figure.PLOT.read_text(encoding="utf-8") != figure:
            raise SystemExit("Flux illustration changed")
        if ASSET.read_text(encoding="utf-8") != render(data):
            raise SystemExit("Flux summary changed")
    else:
        flux_figure.PLOT.write_text(figure, encoding="utf-8")
        ASSET.write_text(render(data), encoding="utf-8")
