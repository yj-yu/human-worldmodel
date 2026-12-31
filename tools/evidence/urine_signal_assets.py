"""Public HuMet aggregate statistics with fitted coefficients and no subject rows."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TARGET = (
    ROOT.parents[1]
    / "src"
    / "human_worldmodel"
    / "studio3d"
    / "assets"
    / "hwm_urine_signal_data.js"
)


def render():
    raw = (ROOT / "urine_signal_fit.json").read_bytes()
    fit = json.loads(raw)
    report = json.loads((ROOT / "urine_signal_results.json").read_text())
    if (
        hashlib.sha256(raw).hexdigest() != report["digest"]
        or fit["protocols"] != report["protocols"]
        or fit["people"] != report["people"]
    ):
        raise ValueError("Check HuMet urine fit version")
    result = report["results"]["glucose"]

    def compare(row):
        return [row[k] for k in ("delta", "low", "high")]

    summary = {
        k: {
            "mae": item["mae"],
            "byDrink": item["maeByEpisode"],
            "down": item["correctDown"],
            "up": item["correctUp"],
            "calledUp": item["predictedUp"],
            "vsMean": compare(result["vsMean"][k]) if k != "mean" else None,
        }
        for k, item in result["change"].items()
    }
    controls = {
        k: {
            "average": record["change"]["mean"]["mae"],
            "endpoint": record["endpoint"]["endMean"]["mae"],
            "combined": record["change"]["both"]["mae"],
            "vsEndpoint": compare(record["vsEndMean"]["both"]),
        }
        for k, record in report["results"].items()
    }
    data = {
        "fit": fit,
        "plan": report["plan"],
        "source": report["source"],
        "pairs": report["pairs"],
        "spots": report["spots"],
        "observed": result["observed"],
        "scores": summary,
        "controls": controls,
    }
    header = """/* Pooled, normalized LC-MS glucose signals. No concentrations or volumes.
 * HuMet · Krug et al. 2012, Weinisch et al. 2024. Study and sources in
 * tools/evidence/URINE_SIGNAL.md. Exported by urine_signal_assets.py.
 */
"""
    return (
        header
        + "globalThis.HWMStudio.UrineSignalData = Object.freeze("
        + json.dumps(data, allow_nan=False, indent=2, sort_keys=True)
        + ");\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if parser.parse_args().check:
        if TARGET.read_text(encoding="utf-8") != render():
            raise SystemExit("Run python -m tools.evidence.urine_signal_assets")
    else:
        TARGET.write_text(render(), encoding="utf-8")
