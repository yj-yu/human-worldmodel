"""Reproduce the HuMet matched-lunch analysis. Only population summaries leave memory."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import humet_check as check
    from . import humet_data as data
    from . import humet_model as model
    from . import humet_score as score
else:
    import humet_check as check
    import humet_data as data
    import humet_model as model
    import humet_score as score

PROTOCOL = "19d534c5861b80e1ab97e6df098000be13903f36"
OUTPUT = Path(__file__).with_name("humet_results.json")


def clean(value):
    if isinstance(value, dict):
        return {k: clean(v) for k, v in value.items()}
    if isinstance(value, np.ndarray):
        return clean(value.tolist())
    if isinstance(value, (list, tuple)):
        return [clean(x) for x in value]
    if isinstance(value, np.integer):
        return int(value)
    if isinstance(value, (float, np.floating)):
        if not np.isfinite(value):
            raise ValueError("Nonfinite result")
        return round(float(value), 8)
    return value


def classroom(a):
    """Population fit only. Keep this separate from the validation scores."""
    stats = model.statistics(a).weighted(np.ones(len(a)))
    return {
        "xx": stats.xx,
        "xy": stats.xy,
        "center": model.CENTER,
        "scale": model.SCALE,
        "events": data.EVENTS,
        "decay": model.DECAY,
        "history_decay": model.HALF,
        "fits": {"memory": model.fit(stats), "refit": model.fit(stats, False)},
        "initial": {
            name: a[:, np.array(ep.past + (ep.points[0],)) - 1].mean(0)
            for name, ep in data.EPISODES.items()
        },
    }


def study(a, repeats=score.REPEATS):
    paths, w = model.validate(a)
    return clean(
        {
            "protocol": PROTOCOL,
            "release": data.RELEASE,
            "files": data.FILES,
            "columns": list(data.ANALYTES.values()),
            "participants": len(a),
            "plasma_times": a.shape[0] * a.shape[1],
            "pairs_per_person": sum(v.steps for v in data.EPISODES.values()),
            "audit": check.audit(a),
            "primary": score.sensitivity(a, paths, repeats),
            "exploratory_direction": score.directions(a, paths, repeats),
            "stability": score.stability(w),
            "held_person": score.by_visit(a, paths),
            "held_sequence": score.transfer(a),
            "all_person_demo_only": classroom(a),
        }
    )


def format_json(value, depth=0):
    # Keep multivariate rows together without flattening the substudies.
    if isinstance(value, dict):
        pad = "  " * depth
        return (
            "{\n"
            + ",\n".join(
                pad + "  " + json.dumps(k) + ": " + format_json(v, depth + 1)
                for k, v in value.items()
            )
            + "\n"
            + pad
            + "}"
        )
    return json.dumps(value, allow_nan=False)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "folder", type=Path, help="Local directory containing the three HuMet RDS files"
    )
    parser.add_argument(
        "--check", action="store_true", help="Check committed summaries in place"
    )
    args = parser.parse_args()
    result = study(data.load(args.folder))
    if args.check:
        if result != json.loads(OUTPUT.read_text()):
            raise SystemExit("HuMet results changed")
    else:
        OUTPUT.write_text(format_json(result) + "\n")
    print(json.dumps(result["primary"]))
    print(json.dumps(result["audit"]))


if __name__ == "__main__":
    main()
