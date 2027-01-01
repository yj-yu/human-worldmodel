"""Generate the compact offline inputs for the plasma and renal viewer.

All 31-state paths, scores and alternative partitions are recalculated
in the browser. Observed measurements stay separate from parameters.
"""

from __future__ import annotations

import argparse
import hashlib
import json

from . import exposure_anchor as a
from . import exposure_anchor_score as anchor
from . import exposure_course
from . import exposure_exchange as e
from . import exposure_horizon as h
from . import exposure_horizon_score as s
from . import exposure_urinary_trial as u
from . import exposure_urinary_trial_score as trial
from .exposure_train import simplify

JS = exposure_course.JS.with_name("hwm_exposure_validation_data.js")
PAPERS = {
    "chen": 32498113,
    "jiang": 37521035,
    "Seman2013": 27121669,
    "Zhao2015": 26101175,
    "Macha2014b": 23859534,
    "Macha2014f": 23859488,
    "Sarashina2014": 25199997,
}
MORE = {
    e.OUT: "c45a30ffa2eb5adac358055d4f70c7d0c4b78f157ad01123c66644d6c1761e50",
    trial.OUT: "797c772075107a48188c66ce3f302a01aeddfe3aff2d748b0a1d3559c7d5ccba",
    anchor.OUT: e.BASE,
    s.OUT: u.TRAIN,
}


def generate():
    for path, w in MORE.items():
        if hashlib.sha256(path.read_bytes()).hexdigest() != w:
            raise ValueError(path.name + " changed")
    short = h.s.locked()
    tail = h.late.locked()
    base = s.locked()["cases"]
    direct = anchor.locked()
    exchange = json.loads(e.OUT.read_bytes())
    curves = json.loads(anchor.OUT.read_bytes())
    prior = json.loads(s.OUT.read_bytes())
    urine = trial.locked()
    audit = json.loads(trial.OUT.read_bytes())
    records = h.cohort()
    controls = json.loads(h.TRIALS.read_bytes())["groups"]
    cases = {}
    for key in (*h.PROFILE, *h.CONTROL):
        name = key.removesuffix("_test")
        r = records[key]
        before = base[key]
        q = curves["cases"][key]
        if q["times"] != r["hours"].tolist():
            raise ValueError("Sample times changed")
        coeff = {k: before[k]["factors"] for k in ("A", "B")}
        coeff["C"] = before[before["C"]]["factors"]
        coeff.update({k: a.chosen(direct[key], k) for k in a.SCHEDULES})
        coeff.update({k: a.chosen(exchange["fits"][key], k) for k in e.NAMES})
        case = {
            "mg": r["mg"],
            "pmid": PAPERS[r["study"]],
            "hours": r["hours"],
            "observed": r["plasma"],
            "factors": coeff,
            "empirical": q["plasma"]["empirical"],
            "scale": q["scale_entry"],
        }
        if key in h.PROFILE:
            first = short["cases"][name]
            later = tail["cases"][name]
            if first["hours"] + later["hours"] != case["hours"].tolist():
                raise ValueError("Matched clock")
            ref = first["models"]["reference"]["starts"]
            case.update(
                n=first["counts"]["test"],
                refN=first["counts"]["reference"],
                reference=first["reference"] + later["reference"],
                empirical2=first["models"]["test"]["empirical"]
                + later["models"]["test"]["empirical"],
                refA=ref["primary"]["factors"],
                refB=ref["alternative"]["factors"],
            )
        else:
            rec = controls[key]
            c = prior["folds"][key]
            d = curves["control"]["folds"][key]
            x = exchange["groups"]["control"]["diagnostic"][key]
            case.update(
                n=rec["n"],
                urineN=rec["nu"],
                through=r["through"],
                recovery=r["measured"],
                held={
                    "C": c["fold"]["p"],
                    "D": d["D"]["p"],
                    "E": x["E_p"],
                    "F": x["F_p"],
                },
            )
        cases[name] = case
    trials = {}
    for k, values in urine["studies"].items():
        for mg, pair in values.items():
            key = "reg" + u.FILES[k][0].split(".")[1] + "_" + mg
            trials[key] = {
                "nct": k,
                "study": u.FILES[k][0],
                "mg": int(mg),
                "area": [pair[t]["auc_nmol_h_l"] for t in u.OCCASIONS],
                "whole": pair["first"]["basis"] == "whole",
                "recovery": [audit["observed"][k][mg][t] for t in u.OCCASIONS],
                "amount": [audit["amount_nmol"][k][mg][t] for t in u.OCCASIONS]
                if k in audit["amount_nmol"]
                else None,
            }
    template = urine["template"]
    return simplify(
        {
            "source": short["source"],
            "weight": short["training"]["weight"],
            "entry": urine["entry"],
            "partition": urine["partition"],
            "first": template["first"]["area"],
            "period": template["steady"]["area"],
            "renal": [template[k]["renal"] for k in u.OCCASIONS],
            "constant": urine["studies"]["NCT00558571"]["10"]["first"]["predicted"][
                "constant"
            ],
            "nm": urine["conversion"],
            "cases": cases,
            "trials": trials,
            "locks": {
                "first": h.s.LOCK,
                "late": h.late.LOCK,
                "registry": trial.LOCK,
                "exchange": e.PLAN,
            },
        },
        9,
    )


def render():
    body = json.dumps(
        generate(), ensure_ascii=False, separators=(",", ":"), allow_nan=False
    )
    return (
        "// Derived from public group data and kinetic rates. CC BY-SA 4.0. See tools/evidence/exposure_validation.py.\n"
        "globalThis.HWMStudio.ExposureValidationData=Object.freeze(" + body + ");\n"
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    output = render()
    if cli.parse_args().write:
        JS.write_text(output)
    elif output != JS.read_text():
        raise ValueError("Stale viewer data")
    print(JS.name, len(output.encode()), "bytes")


if __name__ == "__main__":
    main()
