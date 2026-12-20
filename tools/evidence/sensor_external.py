"""Score frozen meal sensor models on two external studies.

This command cannot update the weights. See SENSOR_PROTOCOL.md and its
noncommercial research restriction for the paired breakfast data.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from itertools import repeat
from pathlib import Path

import numpy as np

if __package__:
    from . import sensor_model as model
    from . import sensor_sources as source
    from . import sensor_study as study
else:
    import sensor_model as model
    import sensor_sources as source
    import sensor_study as study

DIGEST = "9e96a51c5f718c94a9f81577375a9214329c755b7d1cf3068ab876ae4cecefb4"
SCORES = study.meal.HERE / "sensor_external.json"


def frozen():
    raw = study.FILE.read_bytes()
    if sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Frozen development fit required")
    data = json.loads(raw)
    if (
        data["protocol"] != study.PROTOCOL
        or data["peaks"] != list(model.PEAKS)
        or data["dynamics"] != study.DYNAMICS
    ):
        raise ValueError("unexpected protocol")
    fit = model.Fit.read(data["weights"])
    return fit, data["scale90"]


def strata(ids, cases, target, predicted):
    carbs = np.array([c.food[0] - c.food[3] for c in cases])
    out = {}
    paired = np.abs(predicted["action"] - target) - np.abs(predicted["timing"] - target)
    for name, mask in {
        "below_40": carbs < 40,
        "40_to_80": (40 <= carbs) & (carbs <= 80),
        "over_80": carbs > 80,
    }.items():
        group = np.asarray(ids)[mask]
        n = len(set(group))
        if n >= 5:
            out[name] = {
                "people": n,
                "episodes": len(group),
                "action-timing": study.contrast(group, paired[mask]),
            }
    return out


def score(fit, factors, cases, plasma=None):
    ids = [c.person for c in cases]
    curves = study.inputs(cases)
    predictions, scale = study.predictions(repeat(fit, len(cases)), cases, curves)
    measured = np.asarray([c.target for c in cases])
    reports = {"sensor": study.report(ids, measured, predictions, scale, factors)}
    if plasma is None:
        reports["carbohydrate_g"] = strata(ids, cases, measured, predictions)
        return reports
    # Same array of predictions, no transformation using reference blood.
    reports["plasma"] = study.report(ids, plasma, predictions)
    reports["sensor_plasma_disagreement"] = study.summary(
        study.people(ids, np.abs(plasma - measured))
    )

    def update_difference(y):
        return np.abs(predictions["action"] - y) - np.abs(
            predictions["action_open"] - y
        )

    reports["update_gap_plasma_minus_sensor"] = study.contrast(
        ids, update_difference(plasma) - update_difference(measured)
    )
    return reports


def evaluate(directory, download):
    fit, factors = frozen()
    records = source.release(directory, download)
    sheets = source.paired_release(directory, download)
    inputs = {
        "brno": source.brno(records),
        "brno_shift_minus10": source.brno(records, -10),
        "loughborough": source.loughborough(sheets),
        "loughborough_at_completion": source.loughborough(sheets, 0),
    }
    results = {}
    for key, (cases, *extra, flow, scale) in inputs.items():
        print(key, "flow", flow, "unit multiplier", scale, flush=True)
        if not cases:
            raise ValueError("empty cohort, check source layout")
        result = score(fit, factors, cases, *extra)
        results[key] = {"flow": flow, "multiplier": scale, **result}
        print("action minus timing", result["sensor"]["pairs"]["action-timing"])
    return {
        "protocol": study.PROTOCOL,
        "fit_sha256": DIGEST,
        "credits": [
            "Šaclová et al. BUT CGM 1.0.0, PhysioNet (2026). CC BY 4.0. Derived evaluation of meals and CGM.",
            "Jin, Thackray, King, Deighton, Stensel and Davies. Loughborough University (2023). CC BY-NC 4.0. Noncommercial paired evaluation only.",
        ],
        "columns": ["60 min", "120 min", "combined"],
        "units": "Change from baseline in mg/dL. Coverage is a proportion.",
        "results": results,
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    cli.add_argument(
        "--download", action="store_true", help="Fetch verified research files"
    )
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    data = evaluate(args.directory, args.download)
    study.meal.save(SCORES, data, args.check)


if __name__ == "__main__":
    main()
