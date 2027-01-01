"""Separate matched fasting glucose discrepancies from the remaining HbA1c error."""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

import numpy as np

from human_worldmodel.trials import response as r

from . import cohort_score as s
from .exposure_train import simplify

PLAN = "3e53982e6bd94341a619eee67cb2111643a6501a"
OUT = Path(__file__).with_suffix(".json")
SELECT = {
    "NCT01193218": (2, "mg/dL"),
    "NCT01370005": (4, "mg/dL"),
    "NCT01649297": (1, "mg/dL"),
    "NCT01734785": (1, "mmol/L"),
    "NCT03351478": (3, "mmol/L"),
    "NCT04233801": (5, "Milligrams per deciliter (mg/dL)"),
}


def extract(k, q):
    spec = s.b.STUDIES[k]
    if (
        q["type"] != "SECONDARY"
        or "FPG" not in q["title"]
        or "change" not in q["title"].lower()
        or not re.search(rf"\b{spec.weeks}\b", q["timeFrame"])
        or q["unitOfMeasure"] != SELECT[k][1]
        or q["paramType"] not in ("MEAN", "LEAST_SQUARES_MEAN")
        or q["dispersionType"] not in ("Standard Error", "Standard Deviation")
    ):
        raise ValueError("Unmatched fasting endpoint")
    single = s.b.single
    cells = single(single(q["classes"])["categories"])["measurements"]
    counts = single(z for z in q["denoms"] if z["units"] == "Participants")["counts"]
    out = {}
    for mg, name in s.GROUPS[k].items():
        idx = single(t["id"] for t in q["groups"] if t["title"] == name)
        cell = single(t for t in cells if t["groupId"] == idx)
        out[str(mg)] = {
            "change": float(cell["value"]),
            "n": int(single(a["value"] for a in counts if a["groupId"] == idx)),
            "spread": float(cell["spread"]),
        }
    return {
        "unit": q["unitOfMeasure"],
        "type": q["paramType"],
        "dispersion": q["dispersionType"],
        "arms": out,
    }


def read(folder):
    if folder is None:
        return json.loads(OUT.read_bytes())["observations"]
    if s.read(folder) != s.read():
        raise ValueError("Primary trial comparison changed")
    return {
        k: extract(
            k, s.b.record(folder, k)["outcomeMeasuresModule"]["outcomeMeasures"][ix]
        )
        for k, (ix, _) in SELECT.items()
    }


def score(obs):
    fixed = s.locked()
    original = s.score(s.read())
    if set(obs) != set(SELECT):
        raise ValueError("Secondary endpoint set")
    rows = {}
    first = s.b.STUDIES
    for k, q in obs.items():
        if q["unit"] != SELECT[k][1] or set(q["arms"]) != {str(m) for m in s.GROUPS[k]}:
            raise ValueError("Unit or arm set")
        factor = r.MM if q["unit"] == "mmol/L" else 1.0
        values = q["arms"]
        p = r.parameters(
            r.profile(), background="metformin" if first[k].metformin else "none"
        )
        rows[k] = {}
        for m in first[k].arms:
            mg = str(m)
            y = fixed["studies"][k]["arms"][mg]
            predicted = y["sample"]["delta_fpg"]["mean"]
            h = y["predicted"]["matched"]
            actual = (values[mg]["change"] - values["0"]["change"]) * factor
            target = original["primary"][k][mg]["truth"]
            gain = h / predicted
            initial = gain * (predicted - actual)
            rest = gain * actual - target
            if not np.isclose(initial + rest, h - target):
                raise ValueError("Decomposition")
            rows[k][mg] = {
                "observed_mg_dl": actual,
                "predicted_mg_dl": predicted,
                "gain": gain,
                "errors": {
                    "model": predicted - actual,
                    "reference": r.response(p, m, first[k].weeks)["delta_fpg"][0]
                    - actual,
                    "constant": -25 - actual,
                    "hba1c": h - target,
                    "glucose_term": initial,
                    "remaining": rest,
                    "fixed_gain": r.RATIO * actual / r.MM - target,
                },
            }
    labels = (
        "model",
        "reference",
        "constant",
        "hba1c",
        "glucose_term",
        "remaining",
        "fixed_gain",
    )

    def stats(group):
        return {label: s.metrics(s.residuals(group, label)) for label in labels}

    return simplify(
        {
            "plan": PLAN,
            "forecast_lock": s.LOCK,
            "observations": obs,
            "rows": rows,
            "summary": stats(rows),
            "omissions": {
                k: stats({j: v for j, v in rows.items() if j != k}) for k in rows
            },
        },
        8,
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--sources", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if args.write and not args.sources:
        cli.error("Supply original files")
    result = score(read(args.sources))
    if args.write:
        OUT.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    if result != json.loads(OUT.read_bytes()):
        raise ValueError("Score changed")
    for name, x in result["summary"].items():
        print(name, *(round(v, 4) for v in x.values()))


if __name__ == "__main__":
    main()
