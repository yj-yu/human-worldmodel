"""How much predictive value does the UI's example midpoint really add?

Post-hoc check on the same complete visits, separate from the locked
forecasts. No generated value enters the measured-lab comparison.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from human_worldmodel.trials import landmark as lm

from . import cohort_chicago as audit
from . import cohort_chicago_example as example
from . import cohort_chicago_metrics as metrics
from . import cohort_chicago_score as score
from . import cohort_chicago_source as src

FILE = Path(__file__).with_name("cohort_chicago_synthetic.json")


def invented(first, end, test, weights=None):
    """Exclude the entire participant in both regressions in each resample.

    Evaluate the affine update at hypothetical 9 and 10 percent. Interpolate
    or extrapolate separately in each fold and replicate. No test midpoint
    value or measurement flag is passed to either prediction step.
    """

    def mock(value):
        z = test.design.copy()
        z[:, 8] = value - 9.0
        return lm.Period(test.start, np.full_like(test.start, value), test.program, z)

    blank = mock(9.0)
    mid = lm.leave_person_out(first, first.mid, blank, "entry", weights)
    intercept = lm.leave_person_out(first, end, blank, "update", weights)
    ten = lm.leave_person_out(first, end, mock(10.0), "update", weights)
    return intercept + (mid - 9.0) * (ten - intercept)


def _case(x, year, draws):
    first, test = lm.period(x, 1), lm.period(x, year)
    end = x["h12"]
    y = lm.labs(x[f"h{year * 12}"])
    ok = test.available & np.isfinite(y)
    n = int(ok.sum())

    def errors(weights=None):
        return {
            "entry": np.abs(
                lm.leave_person_out(first, end, test, "entry", weights) - y
            )[:, ok],
            "example": np.abs(invented(first, end, test, weights) - y)[:, ok],
            "update": np.abs(
                lm.leave_person_out(first, end, test, "update", weights) - y
            )[:, ok],
        }

    base = errors()
    pairs = [("example", "entry"), ("update", "example")]
    results = {
        k: {
            "mae": metrics.r(e.mean()),
            "median": metrics.r(np.median(e)),
            "p90": metrics.r(np.quantile(e, 0.9)),
            "within": int((e <= 0.5).sum()),
        }
        for k, e in base.items()
    }
    diff = {(a, b): [] for a, b in pairs}
    weights = metrics._weights(x["first"], draws)
    for i in range(0, draws, 32):
        w = weights[i : i + 32]
        q = errors(w)
        freq = w[:, ok]
        for (a, b), vals in diff.items():
            vals.extend((freq * (q[a] - q[b])).sum(axis=1) / freq.sum(axis=1))
    relative = {
        a + "-" + b: {
            **metrics._ci(vals, (base[a] - base[b]).mean()),
            "better": int((base[a] < base[b]).sum()),
            "worse": int((base[a] > base[b]).sum()),
        }
        for (a, b), vals in diff.items()
    }
    return {"n": n, "error": results, "contrasts": relative}


def run(baseline, visits):
    audit.run(baseline, visits)
    audit.verify(example.FILE, example.train(src.read(baseline, visits, through=6)))
    data = src.read(baseline, visits, through=24)
    measured = json.loads(score.FILE.read_bytes())
    out = {
        "status": "Exploratory. Simulated midpoint is a deterministic function of entry features.",
        "source": src.DOI,
        "credit": measured["credit"],
        "seed": metrics.SEED,
        "resamples": metrics.B,
    }
    for y in (1, 2):
        k = f"year{y}"
        result = _case(data, y, metrics.B)
        main = measured[k]["complete"]
        if main["n"] != result["n"] or any(
            result["error"][name]["mae"] != main["models"][name]["mae"]
            for name in ("entry", "update")
        ):
            raise ValueError("Reference score mismatch")
        out[k] = result
    return out


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("baseline", type=Path)
    p.add_argument("visits", type=Path)
    p.add_argument("--write", action="store_true")
    args = p.parse_args()
    doc = run(args.baseline, args.visits)
    audit.verify(FILE, doc, create=args.write)
    print(doc["year2"]["contrasts"])
