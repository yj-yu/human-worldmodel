"""Export the frozen recurrent ensemble and aggregate held-out study tables.

Standard library only. The browser download contains model(), never an
observed prefix, session, user-entered text or evaluation participant.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

HERE = Path(__file__).resolve().parent
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_rollout_data.js"
LOCK = "e0168d7c928e8c64b10d7a0d537e78d8d6e829871a762359ebc8296be73e30af"


def load(name):
    return json.loads((HERE / f"rollout_{name}.json").read_bytes())


def model():
    raw = (HERE / "rollout_fit.json").read_bytes()
    if sha256(raw).hexdigest() != LOCK:
        raise ValueError("Unexpected source checkpoint")
    fit = json.loads(raw)
    return {
        "version": "hwm-paired-gru/1",
        "source_fit_sha256": LOCK,
        "protocol": fit["protocol"],
        "credit": "Lucie Saclova, Andrea Nemcova, Tobias Goldschmidt, Martin Kralik, "
        "Daniela Chlibkova, Lukas Smital, Radovan Smisek and Jaromir Hubalek. "
        "Brno University of Technology Continuous Glycaemia, ECG, Activity and Food Intake Database "
        "(BUT CGM) v1.0.0, PhysioNet, doi:10.13026/hv8f-3w60. CC BY 4.0, "
        "creativecommons.org/licenses/by/4.0/. Modified by HWM contributors "
        "through aggregation, feature extraction and GRU training.",
        "usage": "Experimental. No individual, causal or medical interpretation. "
        "See tools/evidence/ROLLOUT.md and docs/22-sensor-rollout.md in yj-yu/human-worldmodel.",
        "train": fit["train"],
        "clock": "Local minutes at bin start. Left closed. Output belongs to bin ending at forecast time.",
        "bin_minutes": 5,
        "history_bins": 24,
        "future_bins": 24,
        "dose_scale_g": [50, 20, 25],
        "dose_ceiling": 3,
        "center": [100, 75],
        "scale": [20, 15],
        "output": ["glucose_mg_dL", "pulse_bpm"],
        "channels": fit["channels"],
        "hidden": fit["config"]["hidden"],
        "recurrence": "PyTorch GRU (r,z,n), zero initial state. Mean of both affine readouts plus "
        "last observed standardized pair, then undo scaling. Never feed predictions back as readings.",
        "seeds": fit["config"]["seeds"],
        "net": fit["net"],
    }


def activity():
    """Only release paired, aggregate statistics. Do not expose scale parameters."""
    fit, test, survey = (
        json.loads((HERE / f"activity_{name}.json").read_text())
        for name in ("fit", "test", "watch")
    )
    if any(
        x["weights"] != LOCK or x["scale_sha256"] != fit["scale_sha256"]
        for x in (fit, test, survey)
    ):
        raise ValueError("activity analysis model mismatch")

    def compact(result):
        group = result["overall"]
        m = result["matched"]
        data = {
            "groups": group["people"],
            "total": group["origins"],
            "n": m["high"]["people"],
            "all": m["all"]["origins"],
            "high": m["high"]["origins"],
            "min": m["minimum"],
            "candidates": m["candidate_events"],
            "scores": [group["methods"][k]["score"] for k in ("pooled", "scale")],
            "change": group["score_change"]["scale"]["interval"],
        }
        if data["n"] >= 5:
            data["methods"] = {}
            for key, gap in m["gap_pp"].items():
                d = {k: m[k]["methods"][key] for k in ("all", "high")}
                d["diff"] = gap["delta"]
                d["ci"] = gap["interval"]
                d["lower"] = gap["lower"]
                data["methods"][key] = d
        return data

    def horizon(d):
        return {minute: compact(d[minute]) for minute in ("30", "60", "120")}

    return {
        "survey": {
            "300": horizon(survey["primary"]),
            "200": {"60": compact(survey["primary"]["steps_200"])},
            "400": {"60": compact(survey["primary"]["steps_400"])},
        },
        "early": {"300": horizon(survey["early"])},
        "spain": {"300": horizon(fit)},
        "italy": {
            "300": horizon(test["primary"]),
            "200": horizon(test["primary"]["steps_200"]),
        },
        "transfer": {"300": {"60": compact(survey["primary"]["external"])}},
    }


def cues():
    """Exact expectations from aggregate losses, without the private fits."""
    results = json.loads((HERE / "cue_results.json").read_text())
    if results["fit"] != sha256((HERE / "cue_train.json").read_bytes()).hexdigest():
        raise ValueError("watch results do not match the training digest")
    out = {}
    for site in ("survey", "early", "development"):
        cohort = results[site]
        out[site] = {}
        for minute in ("30", "60", "120"):
            row = cohort[minute]
            if row["eligible"] < 5 or not row["cue"]:
                raise ValueError("missing activity sample")
            cue = row["cue"]
            out[site][minute] = {
                "groups": cohort["groups"],
                "total": cohort["origins"],
                "matched": row["eligible"],
                "high": row["matched_events"],
                "p": cue["prevalence"],
                "direct": row["steps"]["direct"]["matched"]["coverage"],
                "active": cue["high_baseline"]["coverage"],
                "announced": cue["high_positive"]["coverage"],
                "anchor": cue["threshold_at_80"]["range"],
                "terms": {
                    key: [cue[part][key] for part in ("baseline", "A", "B")]
                    for key in ("score", "coverage", "width", "mae")
                },
            }
            if not cue["A"]["score"] < 0 < cue["B"]["score"]:
                raise ValueError("score slope changed, update the plot")
    return out


def evidence():
    scores, external, audit, watch = (
        load(n) for n in ("scores", "transfer", "audit", "hupa")
    )
    if (
        any(d["fit_sha256"] != LOCK for d in (scores, external, audit))
        or watch["weights"] != LOCK
    ):
        raise ValueError("Study and forecast weights disagree")

    def study(d):
        return {
            "people": d["counts"]["people"],
            "windows": d["counts"]["windows"],
            "methods": {
                key: v["by_horizon"]
                for key, v in d["methods"].items()
                if key != "delayed"
            },
        }

    def subset(d):
        return [d[k] for k in ("people", "origins")] + [
            [d[k]["coverage"], d[k]["width"]] for k in ("pooled", "stratified")
        ]

    def wrist(d):
        return {k: d[k] for k in ("people", "origins", "high_origins")} | {
            k: d[k]["pooled"]["coverage"] for k in ("all", "high")
        }

    return {
        "minutes": scores["minutes"],
        "activity": activity(),
        "cues": cues(),
        "brno": study(scores),
        "duke": study(external),
        "coverage": {
            minute: {
                k: subset(x)
                for row in ("pulse", "glucose")
                for k, x in d[row].items()
                if k == "meal"
                or row == "pulse"
                and k in ("all", "active", "asleep", "recovery")
            }
            for minute, d in audit["horizons"].items()
        },
        "watch": {minute: wrist(d) for minute, d in watch["primary"]["300"].items()},
        "credits": [
            "BUT CGM v1.0.0, see model.credit",
            (
                "Cho, Kim, Bent and Dunn, BIG IDEAs v1.1.3, "
                "doi:10.13026/aw6y-fc44, ODC-By 1.0"
            ),
            (
                "Hidalgo et al., HUPA-UCM v1, "
                "doi:10.17632/3hbcscwz44.1, CC BY 4.0. Aggregation and evaluation by HWM contributors."
            ),
            (
                "Furberg, Brinton, Keating and Ortiz, Crowd-Sourced Fitbit Datasets (2016), "
                "doi:10.5281/zenodo.53894 (CC BY 4.0), via Möbius, Kaggle arashnic/fitbit v2. "
                "Pulse and step aggregation by HWM contributors."
            ),
            (
                "Contains information from MMASH by Rossi et al., doi:10.13026/cerq-fc86, made available "
                "under the Open Database License (ODbL) v1.0, opendatacommons.org/licenses/odbl/1-0/. "
                "Algorithm and data terms in yj-yu/human-worldmodel, tools/evidence/ACTIVITY.md."
            ),
        ],
    }


def render():
    body = json.dumps(
        {"model": model(), "research": evidence()},
        separators=(",", ":"),
        allow_nan=False,
    )
    return f"""// Rebuild with tools/evidence/rollout_assets.py. See ROLLOUT.md for attribution.
// Derived models from Saclova et al., BUT CGM v1.0.0 (CC BY 4.0). No participant records.
(function (S) {{
  'use strict';
  S.RolloutData = Object.freeze({body});
}})(globalThis.HWMStudio);
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if parser.parse_args().check:
        if ASSET.read_text(encoding="utf8") != render():
            raise SystemExit("Rebuild browser weights and study tables")
    else:
        ASSET.write_text(render(), encoding="utf8")
