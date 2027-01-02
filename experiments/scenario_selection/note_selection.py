# SPDX-License-Identifier: MIT
"""Score text profiles by their average similarity to the candidate bank."""

import hashlib
import json
from collections import Counter
from pathlib import Path

import numpy as np

FIELDS = ("impaired", "visible", "face", "arm", "leg", "language", "visual", "spatial")
DIM = len(FIELDS)
N = 2**DIM
BITS = 1 << np.arange(DIM)
PROFILES = ((np.arange(N)[:, None] & BITS) > 0).astype(float)
NOTES = "7c0c740748353236d0f60aacff58343deb9c683acf00c939f56bd11653e60b91"
FORMS = tuple(
    f"{lang}_{style}_{order}"
    for lang in ("en", "ko")
    for style in ("full", "list")
    for order in ("forward", "reverse")
)


def signature(x):
    return hashlib.sha256(x).hexdigest()


def read_notes(folder):
    raw = (Path(folder) / "notes.json").read_bytes()
    if signature(raw) != NOTES:
        raise ValueError("Unexpected text or order")
    notes = json.loads(raw)
    if tuple(notes) != FORMS or any(len(set(row)) != N for row in notes.values()):
        raise ValueError("Expected one unique string per profile")
    return notes


def kernel(vectors, *, profiles=N):
    x = np.asarray(vectors, float)
    if (
        x.ndim != 2
        or x.shape[0] != profiles
        or profiles < 1
        or not np.isfinite(x).all()
    ):
        raise ValueError("Expected one finite vector per profile")
    norm = np.linalg.norm(x, axis=1)
    if not norm.min() > 0:
        raise ValueError("Empty embedding")
    u = x / norm[:, None]
    return np.clip(u @ u.T, -1, 1)


def trigrams(text):
    counts = [Counter(s[j : j + 3] for j in range(len(s) - 2)) for s in text]
    vocab = sorted(set().union(*counts))
    return np.array([[c[k] for k in vocab] for c in counts], float)


def matrices(model, folder):
    notes = read_notes(folder)
    if model == "ham":
        a = 1 - abs(PROFILES[:, None, :] - PROFILES[None, :, :]).mean(axis=2)
        return dict.fromkeys(notes, a), None
    if model == "char":
        return {k: kernel(trigrams(text)) for k, text in notes.items()}, None
    if model not in ("e5", "mini", "full"):
        raise ValueError("Unrecognized encoder")
    raw = (Path(folder) / (model + ".f32")).read_bytes()
    v = np.frombuffer(raw, dtype="<f4").reshape(len(notes), N, 384)
    if not np.allclose(np.linalg.norm(v, axis=2), 1, rtol=0, atol=2e-6):
        raise ValueError("Expected normalized text vectors")
    return {key: kernel(rows) for key, rows in zip(notes, v, strict=True)}, signature(
        raw
    )


def distribution(bank, *, profiles=N):
    """Pool repeated codes without changing candidate probability."""
    x = np.asarray(bank)
    if (
        x.ndim != 2
        or not x.size
        or not np.issubdtype(x.dtype, np.integer)
        or x.min() < 0
        or x.max() >= profiles
    ):
        raise ValueError("Expected one row of valid integer codes per bank")
    n, k = x.shape
    ids = x + np.arange(n)[:, None] * profiles
    return np.bincount(ids.ravel(), minlength=n * profiles).reshape(n, profiles) / k


def select(p, similarity, *, profiles=N):
    """Expected cosine utility, tie mass proportional to multiplicity."""
    p = np.asarray(p, float)
    s = np.asarray(similarity, float)
    if (
        p.ndim != 2
        or not p.size
        or p.shape[1] != profiles
        or (p < 0).any()
        or not np.allclose(p.sum(axis=1), 1, rtol=0, atol=1e-12)
        or s.shape != (profiles, profiles)
        or not np.isfinite(s).all()
    ):
        raise ValueError("Invalid profile distribution or similarity")
    u = p @ s.T
    best = np.where(p > 0, u, -np.inf).max(axis=1)
    loss = np.maximum(best[:, None] - u, 0)
    # Roundoff among scores tied analytically, e.g. two equally frequent codes.
    loss[loss <= 1e-12] = 0
    chosen = p * (loss == 0)
    chosen /= chosen.sum(axis=1, keepdims=True)
    return chosen, loss
