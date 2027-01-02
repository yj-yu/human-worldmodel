# SPDX-License-Identifier: MIT
"""Conditional resampling of signed errors, followed by selection on profiles."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

import aggregate
import records

# Identical distribution, cosine, Hamming and tie-handling routines in both studies.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scenario_selection"))
import note_selection as ns

NEIGHBORS = 128
METHODS = ("last", "hybrid")
VECTORS = "07b2404f94794f3d64e7cb0e87fa6419a7ad7f786aab5c3f4561ce2da9fd93e4"


def similarities(folder):
    path = records.external(records.external(folder) / "changes-e5.f32")
    if records.fingerprint(path) != VECTORS:
        raise ValueError("Different E5 vectors")
    vectors = np.fromfile(path, dtype="<f4").reshape(2, 9, 256, 384)
    np.testing.assert_allclose(np.linalg.norm(vectors, axis=3), 1.0, rtol=0, atol=2e-6)
    bits = ns.PROFILES
    kernels = {"hamming": 1.0 - np.abs(bits[:, None, :] - bits[None, :, :]).mean(2)}
    for i, lang in enumerate(("en", "ko")):
        kernels[lang] = ns.kernel(vectors[i, 0])
        kernels[lang + "_mean"] = np.mean(
            [ns.kernel(row) for row in vectors[i, 1:]], axis=0
        )
    return kernels


def neighbors(last, ref, s, k=NEIGHBORS):
    """Rows of ref are in strictly increasing record-key order."""
    if (
        not np.isfinite(last).all()
        or not np.isfinite(ref).all()
        or not 0 < k <= len(ref)
    ):
        raise ValueError("Incomplete nearest-neighbor inputs")
    if not np.all(s > 0) or len(s) != last.shape[1]:
        raise ValueError("Bad scales")
    result = np.empty((len(last), k), dtype=int)
    for i, x in enumerate(last):
        dist = np.sum(np.abs(ref - x) / s, axis=1)
        result[i] = np.argsort(dist, kind="stable")[:k]
    return result


def signs(baseline, forecast, errors, indices):
    """Project at zero before computing strict rises. A tie is a non-rise."""
    cube = np.maximum(0, forecast[:, None, :] + errors[indices])
    if not np.isfinite(cube).all() or not np.isfinite(baseline).all():
        raise ValueError("Incomplete panel")
    return ((cube > baseline[:, None, :]) @ ns.BITS).astype(np.uint8)


def laws(codes, kernels):
    p = ns.distribution(codes)
    return {"uniform": p, **{k: ns.select(p, sim)[0] for k, sim in kernels.items()}}


def generate(points, s, reference, outcomes, kernels):
    """No withheld test measurements, times or counts enter this function."""
    observed = points["last"]
    recipients = np.isfinite(observed).all(1)
    complete = (np.isfinite(reference["last"]) & np.isfinite(outcomes)).all(1)
    last = observed[recipients]
    nn = neighbors(last, reference["last"][complete], s)
    draws = {}
    evidence = {
        "recipients": int(recipients.sum()),
        "references": int(complete.sum()),
        "positions": NEIGHBORS,
        "reference_rows": aggregate.numeric(np.flatnonzero(complete)),
        "recipient_rows": aggregate.numeric(np.flatnonzero(recipients)),
        "neighbors": aggregate.numeric(nn),
        "e5": VECTORS,
    }
    for method in METHODS:
        errors = (outcomes - reference[method])[complete]
        codes = signs(last, points[method][recipients], errors, nn)
        draws[method] = laws(codes, kernels)
        evidence[method] = {
            "profiles": aggregate.numeric(codes),
            "laws": {k: aggregate.numeric(q) for k, q in draws[method].items()},
        }
    return evidence, recipients, draws
