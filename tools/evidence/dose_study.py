"""Run the frozen meal-bin protocol and its independent calculation."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import dose_check as check
    from . import dose_score as score
else:
    import dose_check as check
    import dose_score as score

data = score.meals
HERE = score.train.HERE
REPORT = HERE / "dose_results.json"


def clean(value):
    if isinstance(value, dict):
        return {k: clean(v) for k, v in value.items()}
    if isinstance(value, np.ndarray):
        return clean(value.tolist())
    if isinstance(value, list):
        return [clean(v) for v in value]
    if isinstance(value, (float, np.floating)):
        return round(float(value), 9)
    if isinstance(value, np.integer):
        return int(value)
    return value


def site(directory, name, folds):
    sessions, signature, flow = data.read(directory, name)
    index, stats = data.evaluate(sessions)
    predictions = score.run(index, name, folds, signature)
    groups = {
        k: score.summarize(index, predictions, use)
        for k, use in score.groups(index).items()
    }
    stats["original"] = {
        "people": flow["people"],
        "sessions": flow["sessions"],
        "origins": flow["windows"],
        "signature": signature,
    }
    stats["evaluation"] = groups
    stats["verification"] = check.verify(
        sessions, folds, name, predictions, groups["all"]
    )
    primary = groups["all"]["contrasts"]["new_minus_clock"]["error"]
    print(
        name,
        groups["all"]["bins"],
        groups["all"]["people"],
        [round(float(primary[k][0, 0]), 6) for k in ("mean", "lower", "upper")],
        stats["verification"],
        flush=True,
    )
    return stats


def run(brno, duke, folds):
    return clean(
        {
            "plan": data.PLAN,
            "order": {"rows": [60, 120], "columns": ["glucose_mg_dl", "pulse_bpm"]},
            "resampling": {
                "seed": score.SEED,
                "draws": 10000,
                "unit": "person",
                "frozen": True,
            },
            "files": {
                p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                for p in [
                    HERE / "DOSE_PROTOCOL.md",
                    HERE / "composition_fits.json",
                    *(
                        HERE / f"dose_{name}.py"
                        for name in ("data", "score", "check", "study")
                    ),
                ]
            },
            "sites": {
                "brno": site(brno, "brno", folds),
                "duke": site(duke, "duke", folds),
            },
        }
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for k in ("brno", "duke", "folds"):
        parser.add_argument(k, type=Path)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = run(args.brno, args.duke, args.folds)
    raw = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.write:
        REPORT.write_text(raw)
    if args.check and REPORT.read_text() != raw:
        raise ValueError("Changed aggregate report")


if __name__ == "__main__":
    main()
