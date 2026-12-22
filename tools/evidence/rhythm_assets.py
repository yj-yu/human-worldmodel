"""Export all-person walking fits separately from held-out group results."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

if __package__:
    from . import rhythm_drift as drift
    from . import rhythm_phase_fit as phase
    from . import rhythm_transfer as transfer
else:
    import rhythm_drift as drift
    import rhythm_phase_fit as phase
    import rhythm_transfer as transfer


HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[1] / "src/human_worldmodel"
DEST = PROJECT / "studio3d/assets/hwm_rhythm_data.js"
PARAMS = PROJECT / "learning/rhythm_weights.json"
CADENCE = PROJECT / "learning/rhythm_cadence.json"
PINS = {
    "rhythm_drift": "bb801122881bc2a7f86e00f2a50bc5ce8688c59fa93b4da40d7c1118f88bc3d2",
    "rhythm": "4c8b0f82e4be0cb388e8864557b63af797cfe15a0a76ec753f58e142d3c3c9c3",
    "rhythm_transfer": "d2f11726addc1dca45e0073753ef739067724d67ccb20b12652b59fcf2a314cc",
    "rhythm_clock": "3208564d29ea619860c60f27f27f3d47b66d87129ed304977bc17eb2dfe71afe",
    "rhythm_phase": "93d18da510eecc2168a41f90d5f60888c2635539523f2c52fdab09dfb67fd1a1",
}
CREDIT = (
    "Ludwin Molina Arias, Patryk Ciężarek, Magdalena Smoleń, Anna Broniec-Wójcik and Joanna Zyznawska. "
    "Treadmill walking at prescribed strides per breath, kinematics, respiration, and gas exchange. "
    "AGH University of Krakow, RODBUK v1 (2026). doi:10.58032/AGH/D5WLM0 "
    "CC BY 4.0 creativecommons.org/licenses/by/4.0/ "
    "Human World Model derived population fits and group summaries."
)


def report(key):
    raw = (HERE / f"{key}_results.json").read_bytes()
    if sha256(raw).hexdigest() != PINS[key]:
        raise ValueError(f"Check provenance of {key}")
    return json.loads(raw)


def inputs(path):
    d = transfer.fit.batch(transfer.data.load(path)[0])
    return d, phase.source.load(path)


def weights(path, d, belt):
    import numpy as np

    model = phase.deploy(belt)["driven"]
    cols = transfer.data.LABELS
    baselines = {k: d.baseline[:, i] for i, k in enumerate(cols)}
    baselines["cadence"] = d.cadence
    baselines["frequency"] = belt.history.frequency[belt.history.eligible]
    baselines["speed"] = np.array(
        [
            float(r["preferred_speed_km_h"])
            for r in transfer.data.read_rows(path / "participants.csv")
        ]
    )
    result = {
        "version": "hwm-rhythm-1",
        "credit": CREDIT,
        "scope": "Exploratory. 14 adults, 84 guided steady walks. No within-bout switches or per-breath volumes validated.",
        "docs": "docs/57-rhythm.md",
        "source": transfer.data.EXPECTED,
        "belt": phase.source.EXPECTED_BELT,
        "steps": [int(2 * r) for r in transfer.data.RATIOS],
        "channels": list(cols[:4]),
        "units": dict(zip(cols, transfer.data.UNITS, strict=True)),
        "ranges": {k: [np.nanmin(v), np.nanmax(v)] for k, v in baselines.items()},
        "fit": transfer.fit.deployment(d),
        "slopes": transfer.all_weights(d),
        "phase": {"decay": model.decay, "coefficients": list(model.coefficients)},
    }

    def rounded(value):
        if isinstance(value, (float, np.floating)):
            return float(format(value, ".14g"))
        if isinstance(value, list):
            return [rounded(v) for v in value]
        if isinstance(value, dict):
            return {k: rounded(v) for k, v in value.items()}
        return value

    return rounded(result)


def estimates(block):
    return {k: row["mae"] for k, row in block["models"].items()}


def controller(folder, belt):
    _, d = drift.load(folder, belt)
    beta = drift.learn(d, d.eligible)
    return {
        "version": "hwm-step-rate-1",
        "credit": CREDIT,
        "source": transfer.data.EXPECTED,
        "scope": "Guided 24 s bouts at 120, 144, 168, 192 and 216 s. Population fit for illustration.",
        "units": "bilateral steps per second throughout",
        "design": [
            "1",
            "log(current/trailing)/0.04",
            "log(free/trailing)/0.04",
            "log(trailing/1.7)/0.10",
            "log(steps/5)/0.5",
            "(issue_s-168)/48",
        ],
        "output": "trailing * exp(design @ coefficients)",
        "coefficients": [float(format(v, ".14g")) for v in beta],
    }


def long_study():
    a = report("rhythm_drift")["all"]
    clocks = []
    for i in (0, 4, 8, 12, 16, 20, None):
        key = f"{i}-{i + 4}" if i is not None else "0-24"
        row = a["blocks"][key]
        clocks.append(
            {
                "span": key,
                "direction": row["direction"]["means"],
                "phase": row["cue_error"]["means"],
            }
        )
    return {
        "blocks": clocks,
        "last": a["blocks"]["20-24"]["direction"]["changes"]["fresh-current"],
        "cadence": a["cadence_mae"]["means"],
        "n": a["eligible"],
    }


def study():
    resp = report("rhythm")
    follow = report("rhythm_transfer")
    clock = report("rhythm_clock")
    phase_result = report("rhythm_phase")
    per_step = []
    for ratio, row in resp["joint_by_ratio"].items():
        per_step.append(
            {
                "steps": int(2 * float(ratio)),
                **{
                    key: [
                        signal["mean_sd"]["observed"][0],
                        signal["mean_sd"]["command"][0],
                    ]
                    for key, signal in row.items()
                },
            }
        )
    outcomes = {}
    for key, r in resp["joint"].items():
        initial = r["initial"]
        contrast = follow["four_minus_two_point_five"][key]
        outcomes[key] = {
            "n": initial["people"],
            "mae": {**estimates(initial), **estimates(r["feedback"])},
            "change": initial["changes"]["command-context"],
            "anchored": estimates(follow["reference"]["all"]["errors"][key]),
            "contrast": [
                contrast["observed"],
                *[contrast["models"][name]["mean"] for name in ("command", "transfer")],
            ],
        }
    timing = []
    for h, item in clock["joint"]["all"].items():
        standard = phase_result["joint"]["all"]["base"][h]
        timing.append(
            {
                "seconds": float(h),
                "n": item["forecasts"],
                "mae": {**item["mae"], "damped": standard["mae"]["damped"]},
                "direction": {k: v["agreement"] for k, v in item["direction"].items()},
                "gain": item["agreement_changes"]["equilibrium-chance"],
            }
        )
    return {
        "drift": long_study(),
        "outcomes": outcomes,
        "conditions": per_step,
        "timing": timing,
        "ordered": resp["audit"]["ascending"],
        "reports": PINS,
    }


def encode(params):
    return json.dumps(
        params,
        ensure_ascii=False,
        allow_nan=False,
        sort_keys=True,
        separators=(",", ":"),
    )


def render(params, cadence=None):
    if cadence is None:
        cadence = json.loads(CADENCE.read_text())
    content = encode({"model": params, "cadence": cadence, "study": study()})
    return (
        "/* Generated by tools/evidence/rhythm_assets.py. AGH v1, CC BY 4.0. */\n"
        f"globalThis.HWMStudio.RhythmData = Object.freeze({content});\n"
    )


def run(path, check):
    d, belt = inputs(path)
    params = weights(path, d, belt)
    cadence = controller(path, belt)
    for filename, raw in (
        (PARAMS, encode(params) + "\n"),
        (CADENCE, encode(cadence) + "\n"),
        (DEST, render(params, cadence)),
    ):
        if check:
            if raw != filename.read_text():
                raise SystemExit(f"Stale {filename.name}")
        else:
            filename.write_text(raw)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    run(args.folder, args.check)
