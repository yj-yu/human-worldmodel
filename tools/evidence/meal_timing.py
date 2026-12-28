"""Post-analysis descriptive references for the 3D chewing clock.

This reads only original, checksum-locked quantitative columns. Do not fit
glucose to any of these summaries or expose participant records to the client.
"""

import argparse
import json
from pathlib import Path
import numpy as np

if __package__:
    from . import meal_pace_data as data
else:
    import meal_pace_data as data

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "src/human_worldmodel/studio3d/assets/hwm_meal_timing.js"


def stats(rows):
    columns = (*data.COUNTS, "SwallowsN", *data.DURATION_PARTS, data.TOTAL)
    values = np.asarray([[p[k] for k in columns] for p in rows if data.valid(p, columns)], float)
    if len(values) < 10:
        raise ValueError("Insufficient meals")
    bites, chews, swallows, mouth, empty, duration = values.T
    if np.max(np.abs(mouth + empty - duration)) > 0.011:
        raise ValueError("Check timing units")

    def at(x):
        return np.quantile(x, [0.25, 0.5, 0.75]).round(5).tolist()

    return dict(
        n=len(values),
        grams=at(115.7 / bites),
        cycle=at(60 * mouth / chews),
        interval=at(60 * duration / bites),
        pause=at(60 * empty / bites),
        exposure=at(60 * mouth / bites),
        chews=at(chews / bites),
        swallows=at(swallows / bites),
    )


def generate(folder):
    rows, _ = data.read(
        folder, data.BREAKFAST, (*data.COUNTS, "SwallowsN", *data.DURATION_PARTS, data.TOTAL)
    )
    summary = stats(rows)
    result = json.dumps(summary, indent=2, ensure_ascii=True, allow_nan=False)
    return (
        "/* Zannidi (2026), University of Reading. doi:10.17864/1947.001546. CC BY 4.0.\n"
        " * Recomputed quartiles of participant ratios, not timed jaw recordings.\n"
        " * Units: g/bite, s/chew, then seconds and counts per bite. */\n"
        f"globalThis.HWMStudio.MealTiming = Object.freeze({result});\n"
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--input", type=Path, required=True)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    js = generate(args.input)
    if args.check:
        if OUTPUT.read_text(encoding="utf-8") != js:
            raise SystemExit("Meal timing references differ")
        print("Reproduced", OUTPUT.name)
    else:
        OUTPUT.write_text(js, encoding="utf-8")
