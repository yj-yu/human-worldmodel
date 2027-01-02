# SPDX-License-Identifier: MIT
"""Audit visible frequencies against withheld binary or categorical findings.

The selectors see only the fixed forecast bank and candidate attributes.
The reference is passed separately at scoring time. No patient data needed.
"""

from __future__ import annotations

import numpy as np

import pairs
import weighted


def binary(values, ndim):
    data = np.asarray(values)
    if data.ndim != ndim or not data.size or not np.isin(data, (0, 1)).all():
        raise ValueError("Expected a nonempty array of binary indicators")
    return data.astype(bool, copy=False)


def equal_mass(keep):
    count = keep.sum(axis=1, keepdims=True)
    if not np.all(count):
        raise ValueError("Missing selection")
    return keep / count


def consensus(bits):
    """Minimize total Hamming distance to all candidates without a K by K matrix.

    With one hot categories, the minimizers are cases from modal categories.
    Fixed attributes contribute zero. Ties receive equal probability per case.
    """
    bits = binary(bits, 3)
    k = bits.shape[1]
    count = bits.sum(axis=1, keepdims=True)
    loss = np.sum(np.where(bits, k - count, count), axis=2)
    return equal_mass(loss == loss.min(axis=1, keepdims=True))


def frequencies(p, values, *, content=None):
    """Expected equally counted slot indicators given a fixed candidate bank.

    A band permits all cases within 1 or 5 percentage points of the mean.
    If empty, the nearest case is used, splitting ties just as in pairs.exact.
    The returned slot_mse measures how far visible cases are from their bank
    mean, not the error of a weighted pair forecast.
    """
    p = np.asarray(p, float)
    values = binary(values, 3)
    if p.shape != values.shape[:2] or not ((p >= 0) & (p <= 1)).all():
        raise ValueError("Expected an aligned probability bank")
    if content is None:
        content = values
    if np.shape(content)[:2] != p.shape:
        raise ValueError("Candidate attributes must refer to the same cases")
    stats = pairs.exact(p)
    d = np.abs(p - stats["mean"][:, None])
    closest = d.min(axis=1, keepdims=True)
    weights = {
        "bank": stats["uniform"],
        "nearest": stats["nearest_weight"],
        "consensus": consensus(content),
        "anchor": stats["appearance_weight"],
        "sorted": np.stack(
            [weighted.selected_plan(row).exposures(count_slots=True) for row in p]
        ),
    }
    extras = {}
    for radius in (1, 5):
        name = f"band_{radius}"
        limit = radius / 100
        weights[name] = equal_mass(d <= np.maximum(limit, closest))
        extras[f"{name}.empty"] = (closest[:, 0] > limit).astype(float)
    out = {}
    for name, w in weights.items():
        if (w < 0).any() or not np.allclose(w.sum(axis=1), 1, rtol=0, atol=3e-12):
            raise ArithmeticError("Invalid slot probabilities")
        out[name] = np.einsum("ij,ijk->ik", w, values)
        extras[f"{name}.slot_mse"] = (d**2 * w).sum(axis=1)
    return out, extras


def compare(q, baseline, recorded, *, categorical=False):
    """Score one slot and its repeat probability against the same reference.

    Average across binary indicators. Use half the sum for one multiclass
    diagnosis so a wrong single diagnosis costs exactly one unit.
    """
    y = binary(recorded, 2).astype(float)
    p, b = (np.asarray(x, float) for x in (q, baseline))
    for arr in (p, b, y):
        if arr.shape != y.shape or not ((arr >= -3e-12) & (arr <= 1 + 3e-12)).all():
            raise ValueError("Invalid probabilities or shape")
        if categorical and not np.allclose(arr.sum(axis=1), 1, rtol=0, atol=3e-12):
            raise ValueError("Expected one categorical response")
    scale = 0.5 if categorical else 1 / y.shape[1]

    def total(x):
        return x.sum(axis=1) * scale

    def miss(x):
        return total(y * (1 - x) + (1 - y) * x)

    gap = p - b
    result = {
        "mismatch": miss(p),
        "score": total((p - y) ** 2),
        "shift": total(gap**2),
        "alignment": 2 * total(gap * (y - b)),
        "loss_change": total((p - y) ** 2 - (b - y) ** 2),
        "miss_change": miss(p) - miss(b),
    }
    checks = (
        (result["score"] + total(p * (1 - p)), result["mismatch"]),
        (result["shift"] - result["alignment"], result["loss_change"]),
    )
    for left, right in checks:
        if not np.allclose(left, right, rtol=0, atol=3e-13):
            raise ArithmeticError("Finding loss decomposition failed")
    return result


def independent_banks(a, b, recorded):
    """Estimate the squared error after averaging over freshly generated banks.

    This product requires two independent banks conditional on the same record.
    For fixed banks it is just a paired statistic. Individual terms may be
    negative. Averaged fixed-bank loss equals this plus half the squared
    difference between the banks' frequencies.
    """
    y = binary(recorded, 2).astype(float)
    u, v = (np.asarray(x, float) for x in (a, b))
    for x in (u, v):
        if x.shape != y.shape or not ((x >= -3e-12) & (x <= 1 + 3e-12)).all():
            raise ValueError("Expected paired binary probabilities")
    product = ((u - y) * (v - y)).mean(axis=1)
    noise = 0.5 * ((u - v) ** 2).mean(axis=1)
    individual = 0.5 * ((u - y) ** 2 + (v - y) ** 2).mean(axis=1)
    if not np.allclose(product + noise, individual, rtol=0, atol=3e-13):
        raise ArithmeticError("Independent-bank decomposition failed")
    return product, noise
