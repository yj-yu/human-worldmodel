"""Compare applications on every complete study origin and a prefix.

Run locally only. No measurements or individual results go to the console or
to a file. Only held-in public application parameters are compared here.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from subprocess import PIPE, Popen

import numpy as np

from human_worldmodel.learning._passage import normals
from human_worldmodel.learning.passage import MEMORIES, MealWorld, Portion

if __package__:
    from . import passage_fit as fit
else:
    import passage_fit as fit


def request(e, at, memory, missing=()):
    h = [float(x) if np.isfinite(x) else None for x in e.history]
    meals = [Portion(q.at, q.minutes, *q.grams) for q in e.items]
    world = MealWorld(h, e.minute, meals, memory)
    for j in range(at):
        world = world.observe(5 * (j + 1), None if j in missing else float(e.target[j]))
    v = world.forecast()
    paths = []
    for k in (0, 17, 2037, 4095):
        path = world.rollout(normals()[k, : len(world.innovation_minutes)])
        paths.append([k, path.values])
    means = list(v.observed)
    sd = [0.0] * at
    for gap in v.gaps:
        i = gap.minute // 5 - 1
        means[i], sd[i] = gap.mean, gap.sd
    return {
        "history": h,
        "minute": int(e.minute),
        "plan": [{"at": q.at, "minutes": q.minutes, "grams": q.grams} for q in meals],
        "memory": memory,
        "seen": ["?" if v is None else v for v in world.observed],
        "reference": {
            "p": [*v.first, *v.by, v.none],
            "mean": [*means, *v.expected],
            "sd": sd + list(v.sd),
            "paths": paths,
        },
    }


def check(brno, duke, gaps=False):
    expected = 0
    cases = [(3, (1,)), (3, (0, 1)), (3, (2,))] if gaps else [(0, ()), (3, ())]
    with Popen(
        ["node", str(Path(__file__).with_suffix(".cjs"))],
        stdin=PIPE,
        stdout=PIPE,
        text=True,
    ) as proc:
        for cohort, root in [("brno", brno), ("duke", duke)]:
            source = fit.data.load(root, cohort)
            for e in source.single if gaps else source.single + source.sequence:
                if not np.isfinite(e.target[:12]).all():
                    continue
                for at, missing in cases:
                    for memory in MEMORIES:
                        row = request(e, at, memory, missing)
                        proc.stdin.write(json.dumps(row, allow_nan=False) + "\n")
                        expected += 1
            print(cohort, "compared", flush=True)
        proc.stdin.close()
        summary = json.loads(proc.stdout.read())
        if (
            proc.wait()
            or summary["issues"] != expected
            or expected != (8586 if gaps else 9384)
        ):
            raise ValueError("Check study totals and both implementations")
    print(summary)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("brno", type=Path)
    cli.add_argument("duke", type=Path)
    cli.add_argument(
        "--gaps",
        action="store_true",
        help="All complete single starts under three outage masks",
    )
    args = cli.parse_args()
    check(args.brno, args.duke, args.gaps)
