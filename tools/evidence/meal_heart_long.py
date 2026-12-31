"""Diagnostics after inspection of the planned results. See MEAL_HEART.md."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

from .meal_flow import sanitize
from .meal_flow_model import PLAN
from .meal_heart import compare, export, score, stability
from .meal_heart_data import panel, read
from .meal_heart_model import folds, neural, ridge

RESULT = Path(__file__).with_name("meal_heart_long.json")
LIMIT = 3000


def extend(d):
    base, context, food = [np.zeros_like(d.y) for _ in range(3)]
    stats, others = [], []
    for train, held in folds(d):
        base[held] = ridge(train).predict(d.x[held])
        food[held], info = neural(train, d.x[held], iterations=LIMIT)
        stats.extend(info)
        context[held], info = neural(train, d.x[held], context=True, iterations=LIMIT)
        others.extend(info)
    return sanitize(
        {
            "plan": PLAN,
            "maxIterations": LIMIT,
            "neural": score(d, food),
            "context": score(d, context),
            "foodConvergence": stability(stats),
            "contextConvergence": stability(others),
            "neuralVsRidge": compare(d, food, base),
            "neuralVsContext": compare(d, food, context),
        }
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    episodes, _ = read(args.archive)
    result = extend(panel(episodes))
    export(RESULT, result, args.check)
    print(result["foodConvergence"], result["contextConvergence"])
    print(result["neuralVsRidge"])


if __name__ == "__main__":
    main()
