"""Compare the locked forecasts against four post-review meal timing studies.

Only reported aggregate values and hand-read coordinates are kept here.
See DAYTIME_EXTERNAL_PLAN.md and DAYTIME_EXTERNAL.md for provenance.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from collections import defaultdict
from itertools import product
from math import ceil
from pathlib import Path
from statistics import fmean

if __package__:
    from .daytime_study import clean, contrast
else:
    from daytime_study import clean, contrast

HERE = Path(__file__).resolve().parent
OUTPUT = HERE / "daytime_external_results.json"
MEASURES = ("glucose", "insulin")
# Central entries as printed in Timmer Table 3, Stutz Table 2, and
# Fujimoto Results (corresponding to Fig. 1b and Fig. 1d, 120 min).
PRINTED = [
    ("snack", "glucose", "sensor", "snack", 24.6, 10.5),
    ("chronotype", "glucose", "sensor", "early", 195, 234),
    ("chronotype", "glucose", "sensor", "late", 211, 207),
    ("oral", "glucose", "plasma", "oral_glucose", 15.39, 18.54),
    ("oral", "insulin", "plasma", "oral_insulin", 429.8, 411.4),
]
# Khan Sullivan et al., Figure 4. Pixel y indices from the top at
# native resolution. Axis includes zero. The uncertainty analysis
# perturbs the response marks and leaves these ticks fixed.
AXES = {
    "plasma_glucose": (376, 69, 800),
    "plasma_insulin": (739, 431, 16000),
    "sensor_glucose": (1094, 791, 450),
}
# Always 08:00, 22:00. There are no 08:00 plasma bars on NS2.
BARS = {
    "day": {
        "plasma_glucose": ((218, 347), (339, 287)),
        "plasma_insulin": ((217, 586), (338, 685)),
        "sensor_glucose": ((213, 1042), (334, 972)),
    },
    "night1": {
        "plasma_glucose": ((840, 289), (754, 301)),
        "plasma_insulin": ((839, 642), (753, 649)),
        "sensor_glucose": ((833, 960), (747, 986)),
    },
    "night2": {"sensor_glucose": ((1039, 968), (953, 975))},
}
WEBP = "bcda5f008ca17649ea34c399bb7100e820877f3a7186a3f3de1b787500d9302b"


def verify_figure(file: Path):
    """Check the chosen top marks, excluding the short horizontal SEM caps."""
    import numpy as np
    from PIL import Image

    if hashlib.sha256(file.read_bytes()).hexdigest() != WEBP:
        raise ValueError("Figure 4 file changed")
    image = np.asarray(Image.open(file)).mean(axis=2)
    if image.shape != (1209, 1064):
        raise ValueError("Use the full 1064 by 1209 plot")
    count = 0
    for day, bars in BARS.items():
        for measurements in bars.values():
            for x, y in measurements:
                # Local check of the marked feature, not a search for the
                # darkest row anywhere along the vertical error bar.
                gray = np.median(image[:, x - 3 : x + 4], axis=1)
                threshold = 128 if day == "day" else 100
                top = next(
                    k
                    for k in range(y - 5, y + 4)
                    if (gray[k : k + 2] < threshold).all()
                )
                mark = top
                if day == "day":
                    bottom = (
                        next(k for k in range(top, y + 6) if gray[k] >= threshold) - 1
                    )
                    mark = ceil((top + bottom) / 2)
                if mark != y:
                    raise ValueError(f"Inspect bar at {x}, expected {y}, found {mark}")
                count += 1
    print(f"Verified {count} chart marks")


def level(key, y):
    zero, top, scale = AXES[key]
    return scale * (zero - y) / (zero - top)


def bars():
    items = []
    for schedule, measurements in BARS.items():
        for key, ((_, am), (_, pm)) in measurements.items():
            sensor, analyte = key.split("_")
            day, night = level(key, am), level(key, pm)
            extremes = [
                contrast(level(key, am + d), level(key, pm + n))
                for d, n in product((-2, 2), repeat=2)
            ]
            items.append(
                {
                    "id": "shift",
                    "label": schedule + "_" + key,
                    "schedule": schedule,
                    "measure": analyte,
                    "medium": sensor,
                    "day": day,
                    "night": night,
                    "observed": contrast(day, night),
                    "range": [min(extremes), max(extremes)],
                }
            )
    return items


def targets():
    for study, kind, medium, label, day, night in PRINTED:
        yield {
            "id": study,
            "label": label,
            "measure": kind,
            "medium": medium,
            "day": day,
            "night": night,
            "observed": contrast(day, night),
        }
    for row in bars():
        if row["schedule"] == "day" and row["medium"] == "plasma":
            yield row


def predict(model, target):
    kind, study = target["measure"], target["id"]
    by_model = {}
    for method, rows in model["forecasts"].items():
        by_model[method] = next(
            r["contrast"]
            for r in rows
            if r["id"] == study and r["measure"] == kind and r["protocol"] == "fresh"
        )
    return {**by_model, "constant": model["fixed"][kind]}


def score(rows, field="observed"):
    # The chronotype groups share a study. The plasma studies each
    # contribute two analytes in the joint estimate.
    result = {}
    for method in rows[0]["predicted"]:
        groups = defaultdict(list)
        for r in rows:
            groups[r["id"]].append(abs(r[field] - r["predicted"][method]))
        errors = {k: fmean(v) for k, v in groups.items()}
        result[method] = {"by_study": errors, "mae": fmean(errors.values())}
    return result


def bounds(rows):
    # Absolute loss is piecewise linear. Include kinks as well as
    # endpoints for method-specific and paired error bounds.
    base = score(rows)
    nominal = {k: v["mae"] for k, v in base.items()}
    group_count = len({r["id"] for r in rows})
    output = {}
    for k, mean in nominal.items():
        scenarios = [[], []]
        difference = [[], []]
        for row in rows:
            weight = 1 / (group_count * sum(r["id"] == row["id"] for r in rows))
            a = row["predicted"][k]
            b = row["predicted"]["shipped"]
            y = row["observed"]
            lo, hi = row.get("range", (y, y))
            points = [v for v in (a, b, lo, hi) if lo <= v <= hi]
            loss = [weight * abs(x - a) for x in points]
            diff = [weight * (abs(x - a) - abs(x - b)) for x in points]
            for side, select in enumerate([min, max]):
                scenarios[side].append(select(loss))
                difference[side].append(select(diff))
        output[k] = {
            "mae": mean,
            "reading_bounds": list(map(sum, scenarios)),
            "versus_shipped": mean - nominal["shipped"],
            "difference_bounds": list(map(sum, difference)),
        }
    return output


def histories(model):
    values = []
    for r in [next(targets()), *bars()]:
        schedule = r.get("schedule", "history")
        protocol = "night" if schedule.startswith("night") else schedule
        forecast = {}
        for method, records in model["forecasts"].items():
            forecast[method] = next(
                v["contrast"]
                for v in records
                if v["measure"] == r["measure"]
                and v["id"] == r["id"]
                and v["protocol"] == protocol
            )
        values.append({**r, "with_prior": forecast})
    return values


def run():
    model = json.loads(
        subprocess.check_output(
            ["node", str(HERE / "daytime_external.cjs")], timeout=60
        )
    )
    rows = [{**r, "predicted": predict(model, r)} for r in targets()]
    groups = {"all": rows}
    for label in MEASURES:
        groups[label] = [r for r in rows if r["measure"] == label]
    for label in ("sensor", "plasma"):
        groups[label] = [r for r in rows if r["medium"] == label]
    result = {}
    for key, group in groups.items():
        result[key] = {"scores": score(group), "sensitivity": bounds(group)}
    return {
        "forecasts": model,
        "primary": rows,
        "history": histories(model),
        "results": result,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--verify-figure", type=Path)
    args = parser.parse_args()
    if args.verify_figure:
        verify_figure(args.verify_figure)
    calculated = clean(run())
    result = json.dumps(calculated, indent=2, allow_nan=False) + "\n"
    if args.check:
        if result != OUTPUT.read_text():
            raise SystemExit("External check changed")
    else:
        OUTPUT.write_text(result)
    for name, section in calculated["results"].items():
        print(name, {k: round(r["mae"], 3) for k, r in section["scores"].items()})
    for key, r in calculated["results"]["all"]["sensitivity"].items():
        print(key, r)
    for row in calculated["primary"]:
        print(
            row["label"],
            round(row["observed"], 3),
            [round(x, 2) for x in row.get("range", [])],
        )


if __name__ == "__main__":
    main()
