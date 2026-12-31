"""Export a lossless offline model and group-level checks for Studio."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

HOME = Path(__file__).resolve().parent
DEST = (
    HOME.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_exercise_step_data.js"
)
FIT = "8e13ba1f571f21adf53e664cbb65ad69a54eef6e1b4ac8c8837fcb851bd61637"
CV = "d3d77b866ff85732f45070bfea02f0bb3c49fb71d695a71a3aa6ee913e68c8e2"
TRANSFER = "3bad8bc20712342df05cee5f9083c2dc68e4e4a51e0f9fafbd9098bfd6c983a3"
CONTROLS = "877efea7dce8209a94fc284d0691cbaccb197799d1ace48db5ff422c2a71092d"
REPLAY = "322014ade2c17813923991dd888b3cd3bd7f1fceabf8feabd244134c2a577bb1"
REVISION = "62855d70ea5112a233fae97e4b0d4a6764f5c6b0"
PREFIX = """// Adapted from Šaclová et al., Biancardi et al. and Torres et al., CC BY 4.0.
// Training and aggregate evaluation only. Credit in tools/evidence/EXERCISE_STEP_PLAN.md.
globalThis.HWMStudio.ExerciseStepData = """


def read(name, expected):
    b = (HOME / f"exercise_step_{name}.json").read_bytes()
    if sha256(b).hexdigest() != expected:
        raise ValueError(f"changed {name}")
    return b.decode("utf-8")


def trial(raw):
    # Every group estimate here gives each person the same weight.
    return {
        "n": raw["people"],
        "count": raw["issues"],
        "steps": raw["steps"],
        "signals": {k: group["models"] for k, group in raw["metrics"].items()},
        "pairs": raw["metrics"]["oxygen"]["paired"],
        "curve": raw.get("curve"),
    }


def followup():
    study = json.loads(read("controls", CONTROLS))
    rows = json.loads(read("replay", REPLAY))
    if rows["controls"] != CONTROLS or study["cv"] != CV:
        raise ValueError("mismatched follow-up")
    nominal = study["nominal"]

    def metrics(row):
        return {k: v["models"] for k, v in row["metrics"].items()}

    for watts, group in rows["stages"].items():
        key = ("steady" if watts == "75" else "long") + "_second"
        ref = nominal[key]["load"][watts]
        if group["n"] != ref["people"] or group["n"] < 10:
            raise ValueError("population mismatch")
        group["scores"] = metrics(ref)
    return {
        "stages": rows["stages"],
        "method": study["followup"],
        "first": trial(nominal["minute"]),
        "second": trial(nominal["long_second"]),
        "steady": trial(nominal["steady_second"]),
        "vsStage": {
            k: v["paired"]["updated-updated_stage"]
            for k, v in nominal["long_second"]["metrics"].items()
        },
    }


def values():
    raw = read("fit", FIT)
    cv = json.loads(read("cv", CV))
    transfer = json.loads(read("transfer", TRANSFER))
    if not cv["sha256"] == transfer["sha256"] == FIT:
        raise ValueError("mismatched parameters")
    return {
        "digest": FIT,
        "context": followup(),
        "revision": REVISION,
        "raw": raw,  # keep the exact decimal spellings and final newline for file export
        "cycling": {k: trial(v) for k, v in cv["nominal"]["tasks"].items()},
        "later": trial(cv["sensitivity"]["tasks"]["minute"]),
        "outside": {k: trial(v["nominal"]) for k, v in transfer["studies"].items()},
    }


def script():
    return (
        PREFIX
        + json.dumps(
            values(),
            sort_keys=True,
            separators=(",", ":"),
            allow_nan=False,
            ensure_ascii=False,
        )
        + ";\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    if cli.parse_args().check:
        if script().encode() != DEST.read_bytes():
            raise SystemExit("Stale power response model")
    else:
        DEST.write_bytes(script().encode())
    print("Verified the CPU model, held-out cycling scores and locomotion results")
