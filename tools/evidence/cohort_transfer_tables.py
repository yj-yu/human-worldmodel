"""Produce two small CSVs from the signed-off aggregate reports.

study_arm_n describes source enrollment or the matched sample only.
Only documented analysis counts populate denominator_n. Italian rates
are estimates. All exploratory subgroup labels follow the text convention.
One line per forecast and published endpoint, or per common plasma
sampling time. The plasma table and derived traces are CC BY-SA 4.0,
with attribution, article DOI and dataset DOI in every row.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import sys
from hashlib import sha256
from pathlib import Path

HERE = Path(__file__).parent
FORECAST = "ddeeac5cb9320ecc4b73682a1f1c7f4d99233de0"
RESULT = "3d6d526190a2f0b03d82de41a51bb34a43feac56"
SCHEDULE = "5aa9d6c8d3124b8b3650bf87e47749416bb60a5e"
MEANS = "033100880dee3fba0cf4ef4038d254b8453ad83c"
DIGEST = {
    "transfer_baseline": "edc266b75cb93788aa83dc54ed0613222b9a9eec60d25f97b961daa5cc48ed3c",
    "transfer_lock": "89f0bfbbe2d54c34aa86caa7e459e3c907a8c65fc0b6cc54b85dd55de810b120",
    "transfer_outcomes": "df8246147e1b4efae06ce3f3ab468d4abfff460d4ecee19322134f54dec7887b",
    "transfer_score": "76662195f57fab63e39d5d68a751d8d2d714b4f18fe080a221321bab0381b118",
    "transfer_cases": "f3055e31996a1c13cacd8f26ddb5c32f1ab2c708fc9140a78b6915d44f568b57",
    "split_lock": "1e0da62fe6c8b02066bdd0c1006eaa853a6c35c6f64491bd8c7e20757415a54e",
    "split_score": "2345db31618399c832f343d7aa89721e71c3ffa3b1a2cd2f79d3d742be4c13a1",
}
DOI = {
    "fdc": "10.1111/1753-0407.70273",
    "italy": "10.1111/dom.70151",
    "early": "10.1001/jamanetworkopen.2024.16786",
    "japan": "10.1007/s13300-019-0604-8",
}
CLASSES = ("periodic", "delay", "delay_extent", "twice")
IDS = {
    "simulated": "M",
    "adjusted": "C",
    "wide": "W",
    "rescaled": "R",
    "ensemble": "E",
    "fpg": "FPG",
}


def read():
    data = {}
    for key, expected in DIGEST.items():
        raw = (HERE / f"cohort_{key}.json").read_bytes()
        if sha256(raw).hexdigest() != expected:
            raise ValueError(f"Review change in {key}")
        data[key] = json.loads(raw)
    p = data["transfer_score"]
    d = data["split_score"]
    if (
        p["lock"] != DIGEST["transfer_lock"]
        or p["data"] != DIGEST["transfer_outcomes"]
        or data["transfer_outcomes"]["lock_commit"] != FORECAST
        or d["lock"] != DIGEST["split_lock"]
        or d["comparison_commit"] != SCHEDULE
    ):
        raise ValueError("Forecast and score releases disagree")
    return data


def measures(data):
    p = data["transfer_score"]
    s = p["secondary"]
    source = data["transfer_baseline"]["arms"]
    for key, row in p["primary"].items():
        yield (
            key,
            "primary",
            source[key]["n"],
            "month_6" if key == "fdc" else "month_9",
            "all",
            "below_" + str(row["cut"]),
            "percent",
            row,
        )
    yield (
        "fdc",
        "secondary",
        source["fdc"]["n"],
        "month_3",
        "all",
        "below_7.0",
        "percent",
        s["fdc"]["three"],
    )
    for axis, groups in s["fdc"]["groups"].items():
        for group, record in groups.items():
            yield (
                "fdc",
                "reported_text",
                "",
                "month_6",
                f"{axis}_{group}",
                "below_7.0",
                "percent",
                record["methods"],
            )
    yield (
        "italy",
        "secondary",
        "",
        "month_9",
        "on_treatment",
        "below_6.5",
        "percent",
        s["italy"]["product"],
    )
    for cut, z in s["early"]["rates"].items():
        yield (
            "early",
            "descriptive",
            source["early"]["n"],
            "week_16",
            "all",
            f"below_{cut}",
            "percent",
            z,
        )
    for k, units in [("a1c", "pp"), ("fpg", "mg/dL")]:
        for key in ["arm_specific", "standardized"]:
            yield (
                "japan",
                "secondary",
                "",
                "week_52",
                key,
                f"change_{k}_25_minus_10",
                units,
                s["japan"][k][key],
            )


def targets(data):
    for study, status, n, visit, group, end, units, row in measures(data):
        for model, y in row["forecast"].items():
            denom = ""
            if study == "fdc" and group == "all":
                denom = (
                    data["transfer_outcomes"]["fdc"]["three"]["n"]
                    if visit == "month_3"
                    else n
                )
            if study == "early":
                denom = n
            yield {
                "study": study,
                "denominator_n": denom,
                "use": status,
                "study_arm_n": n,
                "visit": visit,
                "population": group,
                "endpoint": end,
                "unit": units,
                "model": IDS[model],
                "reported": row["reported"],
                "predicted": y,
                "prediction_minus_report": row["error"][model],
                "paper_doi": DOI[study],
            }


def samples(data):
    s = data["split_score"]
    f = data["split_lock"]
    for t, y in zip(s["hours"], s["plasma_ng_ml"], strict=True):
        # No BID observation at hour 22. Keep the published clock.
        j = f["hours"].index(t)
        z = {"hours": t, "late": int(t > 12), "mean_ng_ml": y}
        for key in CLASSES:
            yhat = f["forecasts"][key][j]
            z[key + "_ng_ml"] = yhat
            z[key + "_error_ng_ml"] = round(yhat - y, 10)
        z["attribution"] = s["credit"]
        yield z


OUTPUT = {"targets": targets, "samples": samples}


def render(key):
    rows = list(OUTPUT[key](read()))
    out = io.StringIO()
    w = csv.DictWriter(out, fieldnames=list(rows[0]), lineterminator="\n")
    w.writeheader()
    w.writerows(rows)
    return out.getvalue()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", choices=OUTPUT)
    args = parser.parse_args()
    if args.csv:
        sys.stdout.write(render(args.csv))
    else:
        for k in OUTPUT:
            print(k, len(render(k).splitlines()) - 1)
