"""Joint synthetic subgroups and an exact decomposition of mean model gaps.

Each person has the same reference (an equal two-sex mixture). A cell's
mean of the six block contributions explains its mean minus that reference.
Subtract any two such vectors for their difference, including overlapping
groups. No regressions, population effects or clinical inferences.
"""

from __future__ import annotations

from itertools import product
from math import comb

import numpy as np

from . import generator as g
from . import response as r

AGES = ("20-44", "45-64", "65-79")
SEXES = ("F", "M")
LEVELS = (AGES, SEXES, g.GROUPS)
BLOCKS = ("age_duration", "bmi", "egfr", "fpg", "effects", "recorded_sex")
OUTPUTS = ("delta_a1c", "delta_fpg", "auc")
UNITS = ("pp", "mg/dL", "ng·h/mL")
BASE = {"age": 60, "duration": 5, "bmi": 30.0, "egfr": 90.0, "fpg": 150.0}
ALL = "all/all/all"


def cells(q, axes=None):
    """Nonexclusive margins included by default. Cross only the given axes to partition."""
    age, f, j = (np.asarray(q[k]) for k in ("age", "female", "group"))
    if (
        age.ndim != 1
        or age.shape != f.shape
        or age.shape != j.shape
        or f.dtype.kind != "b"
        or j.dtype.kind not in "iu"
        or not np.all((age >= 20) & (age <= 79) & (age == np.floor(age)))
        or not np.all((0 <= j) & (j < len(g.GROUPS)))
    ):
        raise ValueError("Invalid demographics for joint strata")
    masks = (
        (age < 45, (age >= 45) & (age < 65), age >= 65),
        (f, ~f),
        tuple(j == i for i in range(len(g.GROUPS))),
    )
    all_rows = np.ones(len(f), dtype=bool)
    if axes is not None and not set(axes) <= {0, 1, 2}:
        raise ValueError("Unknown axis")
    dimensions = []
    for i, labels in enumerate(LEVELS):
        cols = [] if axes is not None and i in axes else [("all", all_rows)]
        if axes is None or i in axes:
            cols.extend(zip(labels, masks[i], strict=True))
        dimensions.append(cols)
    for a, b, c in product(*dimensions):
        yield "/".join((a[0], b[0], c[0])), a[1] & b[1] & c[1]


def _values(q, mg, weeks, options):
    """All 64 coalitions. Keep age and duration together for valid age at diagnosis."""
    n = len(q["age"])
    zero = np.zeros((n, 6))
    standard = {k: np.full(n, v) for k, v in BASE.items()}
    sex = [np.zeros(n, dtype=bool), np.ones(n, dtype=bool)]
    values = np.empty((64, n, 3))
    for bits in range(32):
        x = {
            "age": q["age"] if bits & 1 else standard["age"],
            "duration": q["duration"] if bits & 1 else standard["duration"],
            "bmi": q["bmi"] if bits & 2 else standard["bmi"],
            "egfr": q["egfr"] if bits & 4 else standard["egfr"],
            "fpg": q["fpg"] if bits & 8 else standard["fpg"],
            "effects": q["effects"] if bits & 16 else zero,
            # Initial HbA1c has no effect on these changes or AUC.
            "a1c": q["a1c"],
        }
        pair = []
        for f in sex:
            p = r.parameters({**x, "female": f}, **options)
            y = r.response(p, mg, weeks)
            pair.append(np.column_stack([y[k] for k in OUTPUTS]))
        male, female = pair
        values[bits] = 0.5 * (male + female)
        values[bits | 32] = np.where(q["female"][:, None], female, male)
    return values


def _shapley(values):
    """Average marginal change across every ordering of the six blocks."""
    d = len(BLOCKS)
    result = np.zeros((values.shape[1], d, len(OUTPUTS)))
    for j in range(d):
        bit = 1 << j
        for i in range(1 << d):
            if not (i & bit):
                w = 1.0 / (d * comb(d - 1, i.bit_count()))
                result[:, j] += w * (values[i | bit] - values[i])
    return result


def contributions(q, *, mg=10, weeks=24, **options):
    """Per-row additive components [person, block, metric] and the common reference."""
    # Validate all original inputs, including recorded sex, before substitution.
    r.parameters(q, **options)
    n = len(q["age"])
    out = np.empty((n, len(BLOCKS), len(OUTPUTS)))
    ref = None
    for i in range(0, n, 8192):
        ids = slice(i, i + 8192)
        chunk = {
            k: np.asarray(v)[ids]
            for k, v in q.items()
            if k in (*r.LIMITS, "female", "effects")
        }
        if "effects" not in chunk:
            chunk["effects"] = np.zeros((len(chunk["age"]), 6))
        y = _values(chunk, mg, weeks, options)
        out[ids] = _shapley(y)
        ref = y[0, 0].copy()
        if not np.allclose(out[ids].sum(axis=1) + ref, y[-1], rtol=1e-11, atol=1e-11):
            raise ArithmeticError("Incomplete model decomposition")
    return out, ref


def summarize(q, *, mg=10, weeks=24, **options):
    """Aggregate only. The final axis follows OUTPUTS. No individual identifiers."""
    n = len(q["age"])
    table = {}
    ref = None
    if n:
        parts, baseline = contributions(q, mg=mg, weeks=weeks, **options)
        ref = baseline.tolist()
        outcomes = r.response(r.parameters(q, **options), mg, weeks)
        values = np.column_stack([outcomes[k] for k in OUTPUTS])
        all_mean = values.mean(axis=0)
        all_parts = parts.mean(axis=0)
    for key, mask in cells(q):
        count = int(mask.sum())
        row = {"n": count}
        if count:
            v = values[mask]
            row.update(
                {
                    "mean": v.mean(axis=0).tolist(),
                    "p10_median_p90": np.quantile(v, [0.1, 0.5, 0.9], axis=0).tolist(),
                    "minus_all": (v.mean(axis=0) - all_mean).tolist(),
                    "components_vs_all": (
                        parts[mask].mean(axis=0) - all_parts
                    ).tolist(),
                    "below_4": int(np.sum(outcomes["a1c"][mask] < 4)),
                }
            )
        table[key] = row
    return {
        "axes": ["age", "recorded_sex", "us_survey_group"],
        "metrics": list(OUTPUTS),
        "units": list(UNITS),
        "blocks": list(BLOCKS),
        "reference": {**BASE, "female_share": 0.5, "effects": "zero", "mean": ref},
        "cells": table,
    }


def describe(table):
    lines = [
        "Crossed age / recorded sex / US survey category, paired effects vs all enrolled",
        "Cell                            n     Δ HbA1c gap (pp)     Δ FPG gap (mg/dL)       AUC gap (ng·h/mL)",
    ]
    for name, row in table["cells"].items():
        if "all" in name.split("/") or not row["n"]:
            continue
        h, f, auc = row["minus_all"]
        flag = "*" if row["n"] < 30 else " "
        lines.append(
            f"{name:25s} {row['n']:>7}{flag}{h:>17.3f} {f:>20.1f} {auc:>23.1f}"
        )
    lines.append(
        "* Fewer than 30 synthetic people. Empty cells omitted. Use --json for all margins and input contributions."
    )
    lines.append(
        "Survey labels only affect recruitment. Model gaps are descriptive and depend on sample composition."
    )
    return lines
