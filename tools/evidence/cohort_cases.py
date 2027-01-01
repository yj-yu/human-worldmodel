"""Two post hoc discrepancies. No change to the preceding six-study check."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import response as r

from . import cohort_forecast as f
from . import cohort_glucose as glucose
from . import cohort_score as s
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
LINA = "NCT02453555"
INSULIN = "NCT04233801"
PAPER = "https://pmc-oa-opendata.s3.amazonaws.com/PMC6099460.1/PMC6099460.1.xml"
SHA = "f381bbb1a68e1c717a1c6385115d1cf28864621a599de47e52be1a2f03f3771f"


def article(path):
    blob = path.read_bytes()
    if hashlib.sha256(blob).hexdigest() != SHA:
        raise ValueError("Unexpected publication revision")
    xml = ET.fromstring(blob)

    def text(e):
        return " ".join("".join(e.itertext()).split())

    table = xml.find(".//body//table-wrap")
    rows = [[text(c) for c in row] for row in table.findall(".//tr")]
    if (
        "n = 93" not in rows[0][1]
        or "n = 182" not in rows[0][2]
        or "Empa 10/Lina 5: n = 181." not in text(table)
    ):
        raise ValueError("Group denominators")
    targets = {}
    for key, (i, prefix) in {
        "bmi": (4, "Body mass index, kg"),
        "a1c": (5, "HbA1c, %"),
        "fpg": (6, "FPG, mg/dL"),
        "egfr": (9, "eGFR, mL/min"),
        "duration": (11, "Mean years"),
    }.items():
        title, control, active = rows[i]
        if not title.startswith(prefix):
            raise ValueError("Baseline row")
        n = 181 if key == "fpg" else 182
        values = [float(v.split(" ± ")[0]) for v in (control, active)]
        targets[key] = {
            "arms": values,
            "means": (93 * values[0] + n * values[1]) / (93 + n),
        }
    match = re.search(
        r"FPG at Weeks 24 \(adjusted mean difference \[SE\], −([0-9.]+) \[([0-9.]+)\] mg/dL\)",
        text(xml.find("body")),
    )
    if not match:
        raise ValueError("Fasting comparison")
    return {"baseline": targets, "contrast": -float(match[1]), "se": float(match[2])}


def postprandial(folder):
    q = s.b.record(folder, INSULIN)["outcomeMeasuresModule"]["outcomeMeasures"][6]
    if (
        q["type"] != "SECONDARY"
        or "2-hour Post-prandial Glucose (PPG) at Week 24" not in q["title"]
        or q["unitOfMeasure"] != "Milligrams per deciliter (mg/dL)"
        or q["paramType"] != "LEAST_SQUARES_MEAN"
    ):
        raise ValueError("PPG field")
    single = s.b.single
    cells = single(single(q["classes"])["categories"])["measurements"]
    out = {}
    for m, name in s.GROUPS[INSULIN].items():
        idx = single(t["id"] for t in q["groups"] if t["title"] == name)
        out[str(m)] = float(single(t["value"] for t in cells if t["groupId"] == idx))
    return out


def reweight(q, keep, targets):
    # Additional published baseline fields. Preserve the original forecast
    # solver's strict whitelist, and verify against its common two margins.
    x = np.column_stack([q[k][keep].astype(float) - v for k, v in targets.items()])
    x /= x.std(axis=0)
    a = np.zeros(len(targets))
    for _ in range(30):
        w = f.normalized(x @ a)
        residual = w @ x
        if np.linalg.norm(residual) < 1e-10:
            return w
        a -= np.linalg.solve(((x - residual).T * w) @ (x - residual), residual)
    raise ValueError("Baseline matching did not converge")


def compute(data):
    locked = s.locked()
    registry = s.score(s.read())
    study = locked["studies"][LINA]
    published = data["paper"]["baseline"]
    targets = locked["baseline"][LINA]["targets"]
    q = g.generate(f.N, seed=f.SEED)
    keep = f.eligible(q, LINA)
    y = r.response(r.parameters(q), 10, 24)
    variants = {}
    for name, keys in [
        ("original", []),
        ("bmi", ["bmi"]),
        ("fpg", ["fpg"]),
        ("expanded", list(published)),
    ]:
        goal = {**targets, **{k: published[k]["means"] for k in keys}}
        w = reweight(q, keep, goal)
        if name == "original":
            np.testing.assert_allclose(w, f.match(q, keep, targets)[keep], rtol=1e-8)
        h = w @ y["delta_a1c"][keep]
        fasting = w @ y["delta_fpg"][keep]
        observed = data["paper"]["contrast"]
        adjusted = h * observed / fasting
        actual = registry["primary"][LINA]["10"]["truth"]
        variants[name] = {
            "effective": 1 / (w @ w),
            "fpg": fasting,
            "hba1c": h,
            "error": h - actual,
            "at_reported_fpg": adjusted,
            "remaining": adjusted - actual,
        }
    np.testing.assert_allclose(
        variants["original"]["hba1c"],
        study["arms"]["10"]["predicted"]["matched"],
        atol=1e-7,
    )
    paired = glucose.score(glucose.read(None))["rows"][INSULIN]
    changes = data["postprandial"]
    return simplify(
        {
            "url": PAPER,
            "sha256": SHA,
            "extracted": data,
            "replay": variants,
            "contrasts": {
                mg: {
                    "ppg": changes[mg] - changes["0"],
                    "fpg": info["observed_mg_dl"],
                    "remaining": info["errors"]["remaining"],
                }
                for mg, info in paired.items()
            },
        },
        7,
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--article", type=Path)
    cli.add_argument("--sources", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if bool(args.article) != bool(args.sources) or args.write and not args.sources:
        cli.error("Supply the publication and trial file together")
    data = (
        simplify(
            {
                "paper": article(args.article),
                "postprandial": postprandial(args.sources),
            },
            7,
        )
        if args.sources
        else json.loads(OUT.read_bytes())["extracted"]
    )
    obj = compute(data)
    if args.write:
        OUT.write_text(json.dumps(obj, indent=2, allow_nan=False) + "\n")
    if obj != json.loads(OUT.read_bytes()):
        raise ValueError("Post hoc comparison changed")
    for key, values in obj["replay"].items():
        print(key, *[round(v, 4) for v in values.values()])


if __name__ == "__main__":
    main()
