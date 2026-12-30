"""Generate the published sensor comparison from public aggregates only."""

import argparse
import json
from hashlib import sha256

if __package__:
    from . import sensor_gap_study as study
else:
    import sensor_gap_study as study

LOCK = "fb1287b073dce23ed61f67f1088aba98ba15aa5b"
TRANSFER = "8c6d0e963f6d4296bb2a43cde7cceac7905599c12d0a357da7754647267e35a8"
ASSET = (
    study.HERE.parents[1]
    / "src/human_worldmodel/studio3d/assets/hwm_sensor_gap_data.js"
)


def public():
    fixed = study.checkpoint()["fixed"]
    base = json.loads(study.DEV.read_text())["T2DM"]
    raw = (study.HERE / "sensor_gap_transfer.json").read_bytes()
    if sha256(raw).hexdigest() != TRANSFER:
        raise ValueError("Unexpected transfer results")
    test = json.loads(raw)
    if (
        test["plan"] != study.m.PLAN
        or test["archive"] != study.source.ARCHIVE
        or test["T1DM"]["checkpoint"] != study.FROZEN
    ):
        raise ValueError("Plan, source or model mismatch")
    return fixed, base, test["T1DM"]


def compact(report):
    parts = {}
    for key in ("all", "rising", "stable", "falling", "first", "later"):
        row = report[key]
        parts[key] = {
            "pairs": row["pairs"],
            "people": row["people"],
            "difference": row["observed_gap"],
            "mae": {name: item["mae"] for name, item in row["methods"].items()},
            "contrast": row["contrasts"]["updated_vs_fixed"],
        }
    return parts


def render():
    fixed, base, test = public()
    content = {"fixed": fixed, "lock": LOCK}
    for site, report in (("development", base["loo"]), ("transfer", test["transfer"])):
        content[site] = compact(report)
    return (
        "// Fitted discrepancy and aggregate replay scores. Jinhao Zhu (2022), CC BY 4.0.\n"
        "// DOI 10.6084/m9.figshare.20444397.v3 · tools/evidence/SENSOR_GAP.md\n"
        "globalThis.HWMStudio.SensorGapData = "
        + json.dumps(content, sort_keys=True, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if parser.parse_args().check:
        if ASSET.read_text() != render():
            raise SystemExit("Stale sensor gap results")
    else:
        ASSET.write_text(render(), encoding="utf-8")
