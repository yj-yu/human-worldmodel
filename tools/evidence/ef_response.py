"""Pre-specified, exploratory aggregate comparison for exercise CMR.

Only the three pooled stages of Ikeda et al. (2026), Table 2, were used in
selecting the rule. This is not an estimator of an individual's EF.
"""

from __future__ import annotations

from collections import defaultdict
from math import isfinite
from statistics import mean

# Heart rate (bpm), LV ejection fraction (%). Values are published means.
DEVELOPMENT = ((66, 59), (101, 64), (113, 67))
# Open-access search candidates selected by titles and table headings.
CANDIDATES = (
    "11687837",
    "10171617",
    "8979972",
    "5256575",
    "13503221",
    "13635468",
    "6230906",
)
# Second search, reported independently of the original screen.
FOLLOW_UP = (
    "7861545",
    "12766608",
    "10544487",
    "10331991",
    "5735907",
    "7900338",
    "13189338",
)


def ef_shift(change: float) -> float:
    """Change in percentage points. Saturate at the last observed HR increment."""
    if not isfinite(change):
        raise ValueError("Heart-rate difference must be finite")
    return 0.16 * min(47.0, max(0.0, change))


def compare(rows, *, extended=False, follow_up=False):
    """Equal weight per paper, then equal weight per eligible stage within it."""
    studies = FOLLOW_UP if follow_up else CANDIDATES
    errors = defaultdict(list)
    for pmc, label, hr0, ef0, hr1, ef1 in rows:
        if pmc not in studies or not all(isfinite(v) for v in (hr0, ef0, hr1, ef1)):
            raise ValueError("Study or value outside protocol")
        delta = hr1 - hr0
        if delta < 0 or (delta > 47) != extended:
            continue
        base = ef0 - ef1
        adaptive = base + ef_shift(delta)
        errors[pmc].append((label, base, adaptive))
    if not errors:
        return None
    fixed, conditioned = (
        mean(mean(abs(row[k]) for row in group) for group in errors.values())
        for k in (1, 2)
    )
    return {
        "records": dict(errors),
        "fixed": fixed,
        "conditioned": conditioned,
        "difference": conditioned - fixed,
    }
