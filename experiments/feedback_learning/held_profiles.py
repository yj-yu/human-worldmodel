# SPDX-License-Identifier: MIT
"""Text and frequency forecasts supported on fixed, first-day candidate banks."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

import aggregate
import display
import held_time as ht
import records

N = 1 << ht.D
BITS = 1 << np.arange(ht.D)
PATTERNS = ((np.arange(N)[:, None] & BITS) > 0).astype(float)
TEXT_SHA = "44b0b6dd402c3d2b1f021c8dfcf910bcfced5f2453375c92b04d6e7f4b9c3a1a"
TOKEN_SHA = "55f9bd9a7b8b8f7aec26d261fc75e3d9347594defe050c6a22becc7d2a9ad3f4"
VECTOR_SHA = "f2cb6fc4c9a8abd4f3d70db2e89d56fc2b51e956281f66a5a8e4cacea1464ac1"


def similarities(folder):
    """Seven orders per language, with the mean kernel over the last six."""
    folder = records.external(folder)
    text = records.external(folder / "six-notes.json")
    path = records.external(folder / "six-e5.f32")
    if records.fingerprint(text) != TEXT_SHA or records.fingerprint(path) != VECTOR_SHA:
        raise ValueError("Different six-field language inputs")
    v = np.fromfile(path, dtype="<f4").reshape(2, 7, N, 384)
    np.testing.assert_allclose(np.linalg.norm(v, axis=-1), 1.0, rtol=0, atol=2e-6)
    out = {
        "hamming": 1 - np.abs(PATTERNS[:, None, :] - PATTERNS[None, :, :]).mean(axis=2)
    }
    for k, z in zip(("en", "ko"), v, strict=True):
        gram = np.stack([display.ns.kernel(row, profiles=N) for row in z])
        out[k] = gram[0]
        out[k + "_mean"] = gram[1:].mean(0)
    return out


def projection(vertices, p):
    """Return mixture weights for the closest point to p in a finite convex hull.

    Add a vertex violating the supporting-plane condition. Project onto the
    enlarged affine space. If infeasible, move to its first simplex face,
    delete zero coefficients, and solve again on that face.
    """
    v = np.asarray(vertices, float)
    p = np.asarray(p, float)
    if (
        v.ndim != 2
        or not len(v)
        or p.shape != (v.shape[1],)
        or not np.isfinite(p).all()
        or not np.isfinite(v).all()
    ):
        raise ValueError("Expected finite vertices and one target")
    active = [int(np.argmin(np.sum((v - p) ** 2, axis=1)))]
    w = np.ones(1)
    for _ in range(128):
        q = w @ v[active]
        gap = (v - q) @ (q - p)
        add = int(gap.argmin())
        if gap[add] >= -1e-12:
            out = np.zeros(len(v))
            out[active] = np.maximum(0, w)
            out /= out.sum()
            actual = out @ v
            if (
                np.linalg.norm(q - actual) > 1e-9
                or np.count_nonzero(out) > v.shape[1] + 1
                or abs(out.sum() - 1) > 1e-9
                or np.min((v - actual) @ (actual - p)) < -1e-9
            ):
                raise ArithmeticError("Projection failed optimality checks")
            return out
        if add in active:
            raise ArithmeticError("Degenerate projection")
        active.append(add)
        w = np.r_[w, 0.0]
        while True:
            a = v[active]
            if len(a) == 1:
                w = np.ones(1)
                break
            t, _, rank, _ = np.linalg.lstsq((a[1:] - a[0]).T, p - a[0], rcond=None)
            if rank != len(t):
                raise ArithmeticError("Affinely dependent support")
            goal = np.r_[1 - t.sum(), t]
            negative = goal < -1e-13
            if not negative.any():
                w = goal.clip(min=0)
                w /= w.sum()
                break
            alpha = np.min(w[negative] / (w[negative] - goal[negative]))
            w += alpha * (goal - w)
            keep = w > 1e-13
            active = [j for j, k in zip(active, keep, strict=True) if k]
            w = w[keep] / w[keep].sum()
    raise ArithmeticError("Projection did not converge")


def supported(distribution, p):
    """Return one feasible law on old candidates. Only marginals are identified."""
    if (
        distribution.shape != (len(p), N)
        or p.shape != (len(p), ht.D)
        or not np.all((0 <= p) & (p <= 1))
    ):
        raise ValueError("Different shapes or invalid rise probabilities")
    law = np.zeros_like(distribution, dtype=float)
    for j, (row, target) in enumerate(zip(distribution, p, strict=True)):
        available = row > 0
        law[j, available] = projection(PATTERNS[available], target)
    return law


@dataclass(frozen=True)
class Banks:
    recipients: np.ndarray
    codes: np.ndarray
    laws: dict

    def frequencies(self):
        return {k: v @ PATTERNS for k, v in self.laws.items()}


def generate(points, reference, y0, scales, kernels):
    """Do not pass any target-site outcomes, counts or eligibility flags here."""
    recipients = np.isfinite(points.last).all(1)
    complete = (np.isfinite(reference.last) & np.isfinite(y0)).all(1)
    nn = display.neighbors(points.last[recipients], reference.last[complete], scales)
    errors = (y0 - reference.median)[complete]
    cube = np.maximum(0, points.median[recipients, None, :] + errors[nn])
    if not np.isfinite(cube).all():
        raise ValueError("Non-finite candidate bank")
    codes = ((cube > points.last[recipients, None, :]) @ BITS).astype(np.uint8)
    raw = display.ns.distribution(codes, profiles=N)
    laws = {"uniform": raw}
    for name, kernel in kernels.items():
        laws[name] = display.ns.select(raw, kernel, profiles=N)[0]
    laws["projection"] = supported(raw, points.rise[recipients])
    evidence = {
        "references": int(complete.sum()),
        "recipients": int(recipients.sum()),
        "positions": display.NEIGHBORS,
        "reference_rows": aggregate.numeric(np.flatnonzero(complete)),
        "recipient_rows": aggregate.numeric(np.flatnonzero(recipients)),
        "neighbors": aggregate.numeric(nn),
        "values": aggregate.numeric(cube),
        "patterns": aggregate.numeric(codes),
        "laws": {k: aggregate.numeric(row) for k, row in laws.items()},
        "language": {
            "strings": TEXT_SHA,
            "tokens": TOKEN_SHA,
            "embeddings": VECTOR_SHA,
            "similarities": {k: aggregate.numeric(row) for k, row in kernels.items()},
        },
    }
    return evidence, Banks(recipients, codes, laws)
