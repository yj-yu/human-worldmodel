"""Post hoc reconciliation of two aggregate SAFE-PAK target rates per visit.

The count pairs are cases below 7% and measured HbA1c, in that order.
Published rates appear together in the report following figure 3. Their
ordering is ambiguous in the prose. Verify the mapping against arm and
visit columns, using each visit's own denominator before baseline screening.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

from . import cohort_safepak as sp
from . import cohort_safepak_score as score
from . import cohort_safepak_visits as visits

PUBLISHED = {12: (41.7, 28.1), 24: (35.7, 31.0)}
BEFORE = {
    12: {"active": (35, 84), "usual": (25, 89)},
    24: {"active": (30, 84), "usual": (27, 87)},
}
AFTER = {
    12: {"active": (29, 72), "usual": (24, 79)},
    24: {"active": (26, 72), "usual": (25, 77)},
}


def target(values, keep):
    v = values[keep & np.isfinite(values)]
    n = len(v)
    k = int((v < 7).sum())
    if min(n - k, k) < score.MIN_CELL:
        raise ValueError("Insufficient target cell")
    return k, n


def rates(active, keep, observed):
    if (
        active.shape != keep.shape
        or active.dtype != bool
        or keep.dtype != bool
        or active.ndim != 1
    ):
        raise ValueError("Expected two Boolean masks per participant")
    counts = {}
    for week in PUBLISHED:
        v = observed[week][:, 0]
        if v.shape != active.shape:
            raise ValueError("Inconsistent visits")
        counts[week] = {
            "active": target(v, active & keep),
            "usual": target(v, ~active & keep),
        }
    return counts


def check(tab):
    x = sp.baseline(tab)
    a = x["active"]
    measurements = visits.visits(tab)[0]
    before = rates(a, np.ones(len(a), bool), measurements)
    after = rates(a, sp.supported(x), measurements)
    if before != BEFORE or after != AFTER:
        raise ValueError("Target counts need review")
    for week, report in PUBLISHED.items():
        if tuple(round(k * 100 / n, 1) for k, n in before[week].values()) != report:
            raise ValueError("Review published rate order")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    check(sp.workbook(parser.parse_args().source))
    print("Both assessed visits agree with the four published rates after rounding")
