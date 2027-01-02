# SPDX-License-Identifier: MIT
"""A small public interface to A and the feedback part of B, with no path to C."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

import features
import records as rec
from models import scale


@dataclass(frozen=True)
class Development:
    train: features.History
    target: np.ndarray
    feedback: features.History
    observed: np.ndarray
    scales: np.ndarray


def read(folder):
    a = rec.identifiers(folder, "a")
    b = rec.identifiers(folder, "b")
    if not set(a).isdisjoint(b):
        raise ValueError("Repeated stay")
    keys = np.asarray(sorted(rec.b_split(b)[0]), dtype=np.int64)
    train = features.observe(folder, "a", a)
    y = rec.outcomes(folder, "a", a)
    return Development(
        train,
        y,
        features.observe(folder, "b", keys),
        rec.outcomes(folder, "b", keys),
        scale(train.labs(), y),
    )


def diagnostic(prediction, observed, mask, scales):
    if not np.isfinite(prediction[mask]).all():
        raise ValueError("No forecast")
    delta = np.where(mask, prediction - observed, np.nan)
    mae = np.nanmean(np.abs(delta), axis=0)
    ratio = mae / scales
    return {
        "mae": mae,
        "bias": np.nanmean(delta, axis=0),
        "median_error": np.nanmedian(delta, axis=0),
        "scaled": ratio,
        "loss": float(ratio.mean()),
    }


def grouped(dev, prediction, observed, scales):
    """Inspect pooled residuals by final first-day level and ICU type."""
    mask = np.isfinite(dev.feedback.labs()) & np.isfinite(observed)
    result = {}
    for j, name in enumerate(rec.LABS):
        borders = np.unique(
            np.nanquantile(dev.train.labs()[:, j], [0.10, 0.25, 0.5, 0.75, 0.90])
        )
        x = dev.feedback.labs()[:, j]
        last = np.searchsorted(borders, x, side="left")
        groups = {}
        for field, codes in (("level", last), ("unit", dev.feedback.get("ICUType"))):
            rows = []
            for code in sorted(np.unique(codes[np.isfinite(codes)])):
                ok = mask[:, j] & (codes == code)
                if ok.sum() < 50:
                    continue
                err = prediction[ok, j] - observed[ok, j]
                rows.append(
                    {
                        "group": int(code),
                        "n": int(ok.sum()),
                        "median_first_day_last": float(np.median(x[ok])),
                        "median_error": float(np.median(err)),
                        "mean_error": float(err.mean()),
                        "scaled": float(np.abs(err).mean() / scales[j]),
                    }
                )
            groups[field] = rows
        result[name] = {"edges": borders, **groups}
    return result
