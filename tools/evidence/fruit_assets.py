"""Prepare the Studio meal experiment using only the public summaries."""

import argparse
import json
from hashlib import sha256

if __package__:
    from . import fruit_study as study
    from . import sensor_gap_assets as meters
else:
    import fruit_study as study
    import sensor_gap_assets as meters

EXPECTED = "16cca00633ebfd053a065b9796910e3c3e2af53daa5fb0326c566aaa07da44d4"
ASSET = meters.ASSET.with_name("hwm_fruit_data.js")


def load():
    raw = study.DEST.read_bytes()
    if sha256(raw).hexdigest() != EXPECTED:
        raise ValueError("Unexpected report")
    result = json.loads(raw)
    if (
        result["plan"] != study.source.PLAN
        or result["workbook"] != study.source.WORKBOOK
        or result["solver_commit"] != study.source.LOCK
        or result["device_checkpoint"] != study.previous.FROZEN
    ):
        raise ValueError("Different analysis plan or model")
    return result


def mae(row):
    return {name: values["mae"] for name, values in row["methods"].items()}


def curves(section):
    result = {}
    for channel, score in section.items():
        data = {}
        for name, r in score["conditions"].items():
            integral = r["duration_mean"]
            data[name] = {
                "observed": r["observed"],
                "predicted": {
                    key: r["predicted"][key] for key in ("corrected", "mean")
                },
                "mae": mae(r["errors"]),
                "average": integral["observed"],
                "predictedAverage": {
                    key: integral["predicted"][key]
                    for key in ("corrected", "mean", "solver")
                },
            }
        result[channel] = {
            "cases": data,
            "overall": mae(score),
            "change": score["contrasts"]["corrected_vs_solver"],
        }
    return result


def render():
    r = load()
    payload = {
        "plan": r["plan"],
        "people": r["people"],
        "clock": r["clock_min"],
        "exploration": r["exploration"],
        "devices": meters.compact(r["devices"]),
        "meals": curves(r["meals"]),
        "contrasts": curves(r["contrasts"]),
    }
    return (
        "// Held-out group comparisons and separate full-data exploration weights.\n"
        "// Javier Gonzalez, Mendeley Data v1 · DOI 10.17632/3m82byt9s3.1 · CC BY 4.0.\n"
        "// Also compares Jinhao Zhu's Shanghai cohorts via the locked model. See tools/evidence/FRUIT_TRANSFER.md.\n"
        "globalThis.HWMStudio.FruitData = "
        + json.dumps(payload, sort_keys=True, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if parser.parse_args().check:
        if ASSET.read_text(encoding="utf-8") != render():
            raise SystemExit("Outdated meal curves or weights")
    else:
        ASSET.write_text(render(), encoding="utf-8")
