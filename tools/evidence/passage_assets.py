"""Export only frozen cohort parameters and aggregates, without trace data."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

if __package__:
    from . import intake_assets
else:
    import intake_assets

HERE = Path(__file__).resolve().parent
WEIGHTS = HERE.parents[1] / "src/human_worldmodel/learning/passage_weights.json"
DEST = intake_assets.ASSETS / "hwm_passage_data.js"

PIN = {
    "passage_gaps": "1137fae02e192274a22fe5ee4c099ea060b67d657603f8d1028b44396279177b",
    "passage_fit": "db6396a2545df56a70029f3d5c21bca9653350bd8345d403588bfc826fb2357c",
    "passage_results": "596cd4f98aac2fecfa317cd11f6575193f0a1f3c1796b8bfc156929813d8551f",
}


def read(key):
    raw = (HERE / (key + ".json")).read_bytes()
    if sha256(raw).hexdigest() != PIN[key]:
        raise ValueError("Review the first-visit study before exporting")
    return json.loads(raw)


def weights():
    p = read("passage_fit")
    base = intake_assets.read("intake_fit")
    if p["fit"]["weights"] != base["readout"] or p["origin_fit_plan"] != base["plan"]:
        raise ValueError("Inconsistent intake readout")
    return {
        "credit": p["credit"],
        "scale_grams": base["scale_grams"],
        "peak_min": base["peak_min"],
        "weights": base["readout"],
        "second": p["fit"]["second"],
        "complete_hour": p["complete_hour"],
        "protocol": p["protocol"],
        "fit_sha256": PIN["passage_fit"],
    }


def browser():
    data = weights()
    result = read("passage_results")
    gaps = read("passage_gaps")
    if not data["fit_sha256"] == result["fit_sha256"] == gaps["fit_sha256"]:
        raise ValueError("Inconsistent study results")
    data["study"] = {}
    for site in ("brno", "duke"):
        initial = result[site]["rise20"]
        updated = result[site]["after15"]
        if (gaps[site]["starts"], gaps[site]["people"]) != (
            initial["starts"],
            initial["people"],
        ):
            raise ValueError("Different complete single starts in outage experiment")
        middle = gaps[site]["masks"]["middle"]["models"]
        data["study"][site] = {
            "outage": {k: middle[k]["score"] for k in ("fill", "integrate", "recover")},
            "people": initial["people"],
            "starts": initial["starts"],
            "reissued": updated["starts"],
            "observed": initial["by_quarter"],
            "predicted": initial["models"]["full"]["by_quarter"],
            "scores": {
                k: initial["models"][k]["score"]
                for k in ("adjacent", "full", "frequency", "independent")
            },
            "after": {
                k: updated["models"][k]["score"]
                for k in ("adjacent", "full", "last", "frozen")
            },
        }
    return (
        "/* Experimental CGM first visits. tools/evidence/PASSAGE.md\n"
        " * BUT CGM 1.0.0, Šaclová et al. (CC BY 4.0), and external evaluation on\n"
        " * BIG IDEAs Lab 1.1.3, Cho et al. (ODC-By 1.0, doi:10.13026/aw6y-fc44). */\n"
        "globalThis.HWMStudio.PassageData = "
        + json.dumps(
            data,
            ensure_ascii=False,
            sort_keys=True,
            separators=(",", ":"),
            allow_nan=False,
        )
        + ";\n"
    )


def render():
    return (
        json.dumps(
            weights(), ensure_ascii=False, allow_nan=False, indent=2, sort_keys=True
        )
        + "\n"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    check = p.parse_args().check
    for path, content in [(WEIGHTS, render()), (DEST, browser())]:
        if check:
            if path.read_text(encoding="utf-8") != content:
                raise ValueError("Stale " + path.name)
        else:
            path.write_text(content, encoding="utf-8")
