"""Check the JavaScript trainer on local records. Return only aggregate errors.

Supply the two licensed releases outside the repository. Ordinal meal times
and an integer grouping key, never original participant identifiers or dates,
are used for each training table. No model or source records are persisted.
"""

from __future__ import annotations

import argparse
import io
import json
import subprocess
from dataclasses import asdict
from pathlib import Path

import numpy as np

from human_worldmodel.learning import repeat_training as rt


def _difference(a, b):
    if isinstance(a, dict):
        if not isinstance(b, dict) or a.keys() != b.keys():
            raise ValueError("Different output keys")
        return max(_difference(a[k], b[k]) for k in a)
    if isinstance(a, (str, int)):
        if a != b or type(a) is not type(b):
            raise ValueError("Different metadata or fold counts")
        return 0.0
    u, v = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    if u.shape != v.shape or not np.isfinite(u).all() or not np.isfinite(v).all():
        raise ValueError("Invalid output shape or non-finite result")
    return float(np.max(np.abs(u - v)))


def cross_check(groups):
    studies = []
    for records in groups:
        visits = list(records)
        fitted, report = rt.train(visits)
        buf = io.StringIO()
        rt.write_csv(buf, visits)
        studies.append(
            {
                "csv": buf.getvalue(),
                "model": json.loads(fitted.dumps()),
                "report": asdict(report),
                "input": [[67, 12, 10], [98, 113, 120], [110, 115, 123]],
            }
        )
    # Node trains directly from CSV and tests the NumPy model on a fixed,
    # artificial input. Python also tests the fitted JavaScript model.
    run = subprocess.run(
        ["node", Path(__file__).with_suffix(".cjs")],
        text=True,
        input=json.dumps(studies, allow_nan=False),
        capture_output=True,
        timeout=60,
        check=True,
    )
    errors = []
    for data, actual in zip(studies, json.loads(run.stdout), strict=True):
        model = rt.RepeatModel.loads(json.dumps(actual["model"]))
        grams, a, b = data["input"]
        values = model.compare(rt.MealState(grams, *a), rt.MealState(grams, *b))
        err = {
            "coefficients": _difference(data["model"], actual["model"]),
            "predictions": _difference(
                dict(asdict(values), subtracted=values.subtracted),
                actual["predictions"],
            ),
            "scores": _difference(data["report"], actual["report"]),
        }
        if err["predictions"] > 1e-9 or max(err["coefficients"], err["scores"]) > 1e-10:
            raise ValueError("JavaScript and Python training differ")
        errors.append(err)
    return errors


if __name__ == "__main__":
    if __package__:
        from . import repeat_change as study
    else:
        import repeat_change as study

    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("s6", type=Path)
    cli.add_argument("cgmacros", type=Path)
    args = cli.parse_args()
    hall, _ = study.hall(args.s6)
    rows, _ = study.d.data(args.cgmacros)
    groups = [hall, *[list(study.cgmacros(rows, k)) for k in range(2)]]
    for group, err in zip(groups, cross_check(groups), strict=True):
        print(len(group), "visits", err)
