"""Export only frozen weights and aggregate accuracy for the offline glucose panel."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
TARGET = (
    HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_load_forecast_data.js"
)


def render():
    def read(name):
        return json.loads((HERE / (name + ".json")).read_bytes())

    def digest(name):
        return hashlib.sha256((HERE / (name + ".json")).read_bytes()).hexdigest()

    prior = read("load_forecast_fit")
    survey = read("load_forecast_results")
    update = read("load_update_fit")
    scores = read("load_update_results")
    extra = read("load_update_diagnostics")
    if (
        digest("load_forecast_fit") != update["sha256"]
        or digest("load_update_fit") != scores["sha256"]
        or prior["plan"] != survey["plan"]
        or update["plan"] != scores["plan"]
    ):
        raise ValueError("Model provenance changed")

    networks = {}
    for key, m in survey["main"]["models"].items():
        if key in prior["models"]:
            networks[key] = {
                k: m[k] for k in ["mae", "bias", "coverage", "width", "score"]
            }
            networks[key].update(
                raw=m["before"]["coverage"],
                before=m["before"]["score"],
                upperMiss=survey["groups"]["outcomeHigh"]["models"][key]["above"],
            )

    def detail(t, mask):
        v = scores[t]["masks"][mask]

        def model(k):
            m = v[k]
            diagnostics = extra[t][k]["times"][mask]
            if abs(m["coverage"] - diagnostics["coverage"][-1]) > 1e-10:
                raise ValueError("Replays disagree")
            return {
                **{
                    j: m[j]
                    for j in [
                        "mae",
                        "bias",
                        "coverage",
                        "width",
                        "massMAE",
                        "high",
                        "aboveHigh",
                    ]
                    if j in m
                },
                "simultaneous": diagnostics["simultaneous"],
            }

        return {
            "midpoint": v["midpoint"]["mae"],
            "direct": v["direct"]["mae"],
            "GP": model("GP"),
            "G": model("G"),
        }

    def cohort(t):
        return {
            "n": scores[t]["n"],
            "survey": scores[t]["survey"],
            "masks": {m: detail(t, m) for m in scores[t]["masks"]},
        }

    sources = {k: cohort(k) for k in ("sugar", "norway")}
    data = {
        "schema": 1,
        "units": "plasma glucose mg/dL",
        "prior": prior,
        "joint": update["sources"]["norway"],
        "clock": update["clock"],
        "survey": networks,
        "transfer": sources,
        "surveyTest": survey["main"]["n"],
        "high": survey["groups"]["outcomeHigh"]["n"],
        "freeze": scores["freeze"],
        "plan": update["plan"],
        "surveySha": update["sha256"],
        "jointSourceSha": scores["sha256"],
        "pairs": {
            k: {j: v[j] for j in ("delta", "ci", "better")}
            for k, v in scores["sugar"]["pairs"].items()
            if k.startswith("GP-")
        },
    }
    return (
        "/* Offline weights and aggregate checks from load_forecast_assets.py. */\n"
        "globalThis.HWMStudio.LoadForecastData = Object.freeze("
        + json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        + ");\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if parser.parse_args().check:
        if TARGET.read_text() != render():
            raise ValueError("Rebuild glucose forecast assets")
    else:
        TARGET.write_text(render())
