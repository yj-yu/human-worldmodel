"""Exercise the user CSV path and its default split on Brno and transfer to Duke.

The input CSV exists only in memory. The only output is an aggregate report.
Do not use the comparison against public weights on Brno, since that model
trained on every Brno participant. See DYNAMICS_TRAINING.md.
"""

from __future__ import annotations

import argparse
import csv
import json
from io import StringIO
from pathlib import Path

import numpy as np

from human_worldmodel.learning import _dynamics as core
from human_worldmodel.learning import _dynamics_fit as fit
from human_worldmodel.learning import _streams as streams
from human_worldmodel.learning import dynamics_training as training

if __package__:
    from . import arrival_dynamics as published
else:
    import arrival_dynamics as published

OUTPUT = Path(__file__).with_name("dynamics_training.json")


def _cell(x):
    return f"{x:.12f}".rstrip("0").rstrip(".") if np.isfinite(x) else ""


def convert(sessions):
    with StringIO() as buf:
        writer = csv.writer(buf)
        writer.writerow(streams.FIELDS)
        for order, s in enumerate(sessions):
            for i, (y, d) in enumerate(zip(s.series, s.diary, strict=True)):
                food = (
                    map(_cell, d[3:6] * streams.FOOD) if d[12] and d[13] else [""] * 3
                )
                move = map(_cell, d[6:12]) if d[14] and d[15] else [""] * 6
                writer.writerow(
                    (
                        s.person,
                        order,
                        (s.start + i) % 288 * 5,
                        *map(_cell, y),
                        *food,
                        *move,
                    )
                )
        buf.seek(0)
        records = streams.read_csv(buf)
    for s, t in zip(sessions, records, strict=True):
        if not (
            s.person == t.person
            and s.start % 288 == t.start
            and np.array_equal(s.series, t.series, equal_nan=True)
            and np.array_equal(core.inputs(s.diary, "F"), core.inputs(t.diary, "F"))
            and np.array_equal(published.stream.eligible(s, True), fit.eligible(t))
        ):
            raise ValueError(
                "Five-minute CSV round trip changed the model inputs or training eligibility"
            )
    return records


def check(path, external):
    original, _ = published.stream.load(path, external)
    if published.stream.stamp(original) != published.SOURCES[int(external)]:
        raise ValueError("Unexpected recordings")
    return convert(original)


def run(root, duke):
    development = check(root, False)
    print("Brno input round trip passed", flush=True)
    external = check(duke, True)
    print("Duke input round trip passed", flush=True)
    model, report = training.train(
        development, progress=lambda text: print(text, flush=True)
    )
    del report["errors"]["public"]
    report["format"] = "hwm.dynamics-benchmark/1"
    report["sources"] = list(published.SOURCES)
    report["duke"] = {
        "evaluation": fit.support(external, fit.locations(external)),
        "errors": training.evaluate(external, model),
    }
    return report


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("brno", type=Path)
    cli.add_argument("duke", type=Path)
    mode = cli.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = cli.parse_args()
    text = json.dumps(run(args.brno, args.duke), allow_nan=False, indent=2) + "\n"
    if args.write:
        OUTPUT.write_text(text)
    elif OUTPUT.read_text() != text:
        raise ValueError("Training or evaluation changed")
    print(published.stream.digest(OUTPUT))


if __name__ == "__main__":
    main()
