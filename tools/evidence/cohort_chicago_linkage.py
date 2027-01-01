"""Post-outcome falsification of within-group lab linkage in Chicago.

No individual rows, joint tables of the small blocks or ID pairs are released.
Run only against the public study data outside this checkout.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from human_worldmodel.trials import landmark as lm
from human_worldmodel.trials import linkage as ll

from . import cohort_chicago as audit
from . import cohort_chicago_score as score
from . import cohort_chicago_source as src
from .exposure_train import simplify

FILE = Path(__file__).with_name("cohort_chicago_linkage.json")
CUTS = (8.0, 9.0, 10.0)
OBS = ("care", "start", "demographic", "combined")


def blocks(x, test):
    """Only clinical and reporting conditions known by the start of year two."""
    band = np.searchsorted(CUTS, test.start, side="right")
    group = test.program.astype(int)
    for flag in (x["age"] >= 60, x["female"], x["latino"]):
        group = 2 * group + flag.astype(int)
    return {
        "care": test.program.astype(int),
        "start": test.program * (len(CUTS) + 1) + band,
        "demographic": group,
        "combined": group * (len(CUTS) + 1) + band,
    }


def model(x, test):
    """Recover each held-out linear forecast without an in-sample coefficient."""
    first = lm.period(x, 1)

    def f(value):
        z = test.design.copy()
        z[:, 8] = value - 9.0
        mid = np.full_like(test.mid, value)
        t = lm.Period(test.start, mid, test.program, z)
        return lm.leave_person_out(first, x["h12"], t, "update")[0]

    nine = f(9.0)
    slope = f(10.0) - nine
    intercept = nine - 9.0 * slope
    forecast = lm.leave_person_out(first, x["h12"], test, "update")[0]
    if not np.allclose(
        forecast, intercept + slope * test.mid, atol=1e-11, rtol=0.0, equal_nan=True
    ):
        raise ValueError("Affine reconstruction failed")
    return intercept, slope


def evaluate(x):
    t = lm.period(x, 2)
    z = blocks(x, t)
    # Fix both regressions and labeling conditions before selecting the
    # outcome vector. This analysis came after primary scoring.
    offset, slope = model(x, t)
    y = lm.labs(x["h24"])
    result = {}
    for sample, mask in [
        ("complete", t.available & np.isfinite(y)),
        ("available", t.available),
    ]:
        a, b, mid = offset[mask], slope[mask], t.mid[mask]
        output = {}
        for estimator, formula in [
            ("update", ll.Affine(a, b, mid)),
            ("latest", ll.Affine(np.zeros_like(a), np.ones_like(a), mid)),
        ]:
            output[estimator] = {
                k: ll.summarize(formula, y[mask], v[mask]) for k, v in z.items()
            }
        result[sample] = output
    return simplify(result, 7)


def run(baseline, visits):
    audit.run(baseline, visits)
    orig = json.loads(score.FILE.read_bytes())
    signed = orig["year2"]["complete"]
    result = evaluate(src.read(baseline, visits, through=24))
    for sample in result.values():
        for name, parts in sample.items():
            for part in parts.values():
                if (
                    part["scored"] != signed["n"]
                    or part["linked_mae"] != signed["models"][name]["mae"]
                ):
                    raise ValueError("Source or fitted reference changed")
    return {
        "source": src.DOI,
        "credit": orig["credit"],
        "status": "After scoring. Identity-linkage sensitivity, not treatment randomization.",
        "units": "HbA1c pp. Fractions 0 to 1. SD over uniform within-block permutations.",
        "assignment": "Fixed points allowed. The centroid includes the participant's own measurement.",
        "year": 2,
        "cutpoints": list(CUTS),
        "baseline": "Month 12, closed on left",
        "demographic": "Care x self-report x recorded sex x enrollment age <60 or >=60.",
        **result,
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("baseline", type=Path)
    cli.add_argument("visits", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    doc = run(args.baseline, args.visits)
    audit.verify(FILE, doc, create=args.write)
    print(doc["complete"]["update"]["combined"])
