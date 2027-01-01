"""What remains after updating the lab? Post-hoc checks, not model tuning."""

from __future__ import annotations

import argparse
import hashlib
from pathlib import Path

import numpy as np

from human_worldmodel.trials import landmark as lm

from . import cohort_chicago as study
from . import cohort_chicago_metrics as metrics
from . import cohort_chicago_replication as replication
from . import cohort_chicago_score as score
from . import cohort_chicago_source as src
from .cohort_chicago_metrics import r

FILE = Path(__file__).with_name("cohort_chicago_cases.json")
ARTICLE = {
    "year1": ([[8.33, 0.30], [8.95, 0.29]], -0.62),
    "year2": ([[8.68, 0.38], [8.76, 0.38]], -0.08),
    "pooled": (None, -0.32),
}


def bound(p, q, y):
    """Bound mean absolute loss difference even with arbitrary missing outcomes.

    Each missing term lies between minus and plus the distance between
    that person's two forecasts. Both extremes are attainable at either
    forecast, including when the assignment differs across people.
    """
    if (
        p.ndim != 1
        or q.shape != p.shape
        or y.shape != p.shape
        or not np.isfinite(p + q).all()
        or np.isinf(y).any()
    ):
        raise ValueError("Expected paired forecasts")
    m = np.isfinite(y)
    if m.sum() < metrics.MIN_CELL:
        raise ValueError("Small cell")
    d = np.abs(p[m] - y[m]) - np.abs(q[m] - y[m])
    width = np.abs(p[~m] - q[~m]).sum()
    return {
        "n": len(y),
        "scored": int(m.sum()),
        "better": int((d < -1.0e-10).sum()),
        "worse": int((d > 1.0e-10).sum()),
        "observed": r(d.mean()),
        "low": r((d.sum() - width) / len(y)),
        "high": r((d.sum() + width) / len(y)),
    }


def _tails(error):
    e = np.abs(error)
    return {
        "mae": r(e.mean()),
        "median": r(np.median(e)),
        "within": {str(v): r((e <= v + 1.0e-10).mean()) for v in (0.25, 0.5, 1.0, 2.0)},
        "beyond_2_mean_excess": r(np.maximum(e - 2.0, 0).mean()),
    }


def diagnose(x):
    first = lm.period(x, 1)
    test = lm.period(x, 2)
    y = lm.labs(x["h24"])
    f = lm.forecasts(first, x["h12"], test)
    both = test.available
    usable = both & np.isfinite(y)
    missing = {
        k: bound(f["update"][both], f[k][both], y[both])
        for k in ("entry", "latest", "two_labs")
    }
    m = np.isfinite(test.start)
    missing["fallback"] = bound(f["fallback"][m], f["entry_available"][m], y[m])
    large = np.abs(test.start - test.mid) >= 1.0 - 1.0e-10
    info = {}
    for name, mask in {
        "all": usable,
        "swing_ge1": usable & large,
        "swing_lt1": usable & ~large,
    }.items():
        if mask.sum() < metrics.MIN_CELL:
            continue
        info[name] = {
            "n": int(mask.sum()),
            "absolute": {
                key: _tails((f[key] - y)[mask])
                for key in ("entry", "latest", "update", "two_labs")
            },
        }
    return {"missing_bounds": missing, "error_shape": info}


def run(baseline, visits):
    doc = score.score(baseline, visits)
    study.verify(score.FILE, doc)
    report = replication.replicate(visits)
    for k, (means, diff) in ARTICLE.items():
        if (
            means and not np.array_equal(np.round(report[k]["means_se"], 2), means)
        ) or round(report[k]["program_minus_usual"], 2) != diff:
            raise ValueError("Cross-check the publication's treatment coding")
    return {
        "status": "Post-hoc sensitivity and publication check",
        "source": src.DOI,
        "credit": doc["credit"],
        "score_sha256": hashlib.sha256(score.FILE.read_bytes()).hexdigest(),
        "publication": report,
        **diagnose(src.read(baseline, visits, through=24)),
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("baseline", type=Path)
    cli.add_argument("visits", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    doc = run(args.baseline, args.visits)
    study.verify(FILE, doc, create=args.write)
    print(doc["missing_bounds"])


if __name__ == "__main__":
    main()
