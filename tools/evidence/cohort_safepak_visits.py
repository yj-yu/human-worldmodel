"""Read only prespecified outcome fields and a post hoc repeat-panel check.

Excel error codes can look like numeric zeros through col_values().
Check the workbook cell type before considering the value.
"""

from __future__ import annotations

import re

import numpy as np

from . import cohort_safepak as sp

# Index at visit 3, index at visit 4, headings before the _V3/_V4 suffix.
PAIRS = (
    (151, 212, "HbA1c", "HbA1c"),
    (154, 215, "FBS", "FBS"),
    (158, 219, "Creatinine", "Creatinine"),
    (159, 220, "eGFR", "eGFR"),
    (160, 221, "BUN", "BUN"),
    (162, 226, "ALT", "ALT"),
    (164, 227, "AST", "AST"),
    (166, 228, "ALP", "ALP"),
    (167, 229, "Total_Cholestrol", "Total_cholestrol"),
    (168, 230, "LDL", "LDL"),
    (169, 231, "HDL", "HDL"),
    (170, 232, "TG", "TG"),
    (171, 233, "Hb", "Hb"),
    (172, 234, "WBC", "WBC"),
    (173, 235, "RBC", "RBC"),
    (174, 236, "Hematocrit", "Hematocrit"),
    (175, 237, "MVC", "MVC"),
    (176, 238, "Platelets", "Platelets"),
)
BOUNDS = ((3.0, 20.0), (20.0, 700.0))
KINDS = ("a1c", "fpg")


def numeric(tab, i, heading):
    # xlrd constants are 1 for text and 2 for numbers. Reject dates,
    # blanks, booleans and errors, regardless of their internal value.
    v = sp.column(tab, i, heading)
    out = np.full(len(v), np.nan)
    for j, (kind, value) in enumerate(zip(tab.col_types(i, 1), v, strict=True)):
        if kind == 2 or (
            kind == 1 and re.fullmatch(r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)", value.strip())
        ):
            x = float(value)
            if np.isfinite(x):
                out[j] = x
    return out


def visits(tab):
    missing = {}
    y = {}
    for week, visit, pos in [(12, 3, 0), (24, 4, 1)]:
        cols = []
        for k, name in enumerate(KINDS):
            pair = PAIRS[k]
            v = numeric(tab, pair[pos], pair[pos + 2] + f"_V{visit}")
            lo, hi = BOUNDS[k]
            outside = (v < lo) | (v > hi)
            missing[f"{name}_{week}"] = {
                "missing": int(np.isnan(v).sum()),
                "outside": int(outside.sum()),
            }
            v[outside] = np.nan
            cols.append(v)
        y[week] = np.column_stack(cols)
    complete = np.asarray(sp.column(tab, 202, "Visit_4_completed")) == "Yes"
    return y, missing, complete


def repeats(tab):
    """Count exact, finite matches in the two reported laboratory panels."""
    matches = []
    for i, j, s, t in PAIRS:
        first = numeric(tab, i, "LDL_v3" if i == 168 else s + "_V3")
        last = numeric(tab, j, t + "_V4")
        matches.append(first == last)
    return np.asarray(matches).T
