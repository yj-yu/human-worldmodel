"""Gate changes to the shared simulation on exact isolated-meal replay.

Needs the source commit in the local Git history and the verified research
files described in SENSOR_LEARNING.md. Never edits the allowlist or weights.
Only summary counts and the candidate code digest are printed.
"""

from __future__ import annotations

import argparse
import subprocess
from collections import Counter
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

if __package__:
    from . import sensor_sources as source
    from . import sensor_study as study
    from . import sensor_train as train
else:
    import sensor_sources as source
    import sensor_study as study
    import sensor_train as train


def food_vectors(hall, duke, external):
    yield (
        "development",
        [*train.stanford(hall, Counter()), *train.duke(duke, Counter())],
    )
    records = source.release(external, False)
    labs = source.paired_release(external, False)
    yield "Brno", source.brno(records)[0]
    yield "Brno -10", source.brno(records, -10)[0]
    yield "Loughborough", source.loughborough(labs)[0]
    yield "Loughborough at completion", source.loughborough(labs, 0)[0]


def replay(hall, duke, external):
    meal = study.meal
    root = meal.HERE.parents[1]
    ref = study.PROTOCOL + ":" + meal.DYNAMICS.relative_to(root).as_posix()
    data = subprocess.run(
        ["git", "show", ref], cwd=root, capture_output=True, check=True
    ).stdout
    if sha256(data).hexdigest() != study.DYNAMICS:
        raise ValueError("Historical solver digest mismatch")
    candidate = sha256(meal.DYNAMICS.read_bytes()).hexdigest()
    settings = [meal.REFERENCE, tuple(study.duke.frozen()["kinetic"])]
    with TemporaryDirectory() as directory:
        path = Path(directory) / "reference.cjs"
        path.write_bytes(data)
        for label, cases in food_vectors(hall, duke, external):
            foods = [e.food for e in cases]
            if not foods:
                raise ValueError(f"No test foods in {label}")
            _, before = meal.feature_grid(foods, settings, dynamics=path)
            _, after = meal.feature_grid(foods, settings)
            if (
                before.shape != (len(foods), 2, 121)
                or after.shape != before.shape
                or before.tobytes() != after.tobytes()
            ):
                raise ValueError(f"Meal response changed for {label}")
            print(label, len(foods), "paired trajectories match")
    if sha256(meal.DYNAMICS.read_bytes()).hexdigest() != candidate:
        raise ValueError("Solver changed during the comparison")
    print("Verified isolated-meal solver", candidate)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("hall", type=Path)
    cli.add_argument("duke", type=Path)
    cli.add_argument("external", type=Path)
    args = cli.parse_args()
    replay(args.hall, args.duke, args.external)
