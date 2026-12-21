"""Learning an isolated-meal response from strictly earlier sensor labels.

Read the previous study's release and fit only the local readout. The
new model never sees a participant's food names, identifier or baseline.
"""

from __future__ import annotations

import json
from collections import Counter, defaultdict
from dataclasses import dataclass
from hashlib import sha256
from itertools import pairwise
from pathlib import Path

import numpy as np

if __package__:
    from . import food_transfer as f
    from . import meal_external as duke
    from . import sensor_sources as sources
else:
    import food_transfer as f
    import meal_external as duke
    import sensor_sources as sources

PROTOCOL = "adfb5946fddcc5b4b69bba1b9ebd90151bfc15c6"
BASE = "d3c798ed0696bd13b35aac618cf43c0e04e7c270358f73b9ca5b4bce5b04b41d"
SOURCE = Path(__file__).with_name("food_transfer_results.json")
TIMES = (60, 120)
PARAMS = ("scale", "adaptive")
FROZEN = "population"


def frozen(path=SOURCE):
    content = path.read_bytes()
    if sha256(content).hexdigest() != BASE:
        raise ValueError("Use the study weights at 9440181")
    return np.array(json.loads(content)["weights"]["macros"])


@dataclass(frozen=True)
class Recording:
    person: int
    food: np.ndarray
    x: np.ndarray
    y: np.ndarray

    def __len__(self):
        return len(self.y)


def recording(person, food, measurements):
    raw = np.asarray(food, dtype=float)
    x = f.design(raw, "macros", TIMES)
    y = np.asarray(measurements, dtype=float)
    if y.shape != x.shape[:2] or not len(y) or not np.isfinite(y).all():
        raise ValueError("Use complete pairs of glucose changes")
    return Recording(person, raw, x, y)


def brno(directory, download=False):
    files = sources.release(directory, download)
    # The previous extractor iterates within-file onsets in sorted order.
    # Never join the independent calendars of one person's different files.
    counts = Counter()
    out = []
    for entry in files:
        if entry is None:
            continue
        person, meals, sensor = entry
        events, obs, scale = sources.brno_record(meals, sensor, 0, counts)
        if scale != sources.TO_MG_DL:
            raise ValueError("Check units")
        if any(b[0] <= a[0] for a, b in pairwise(events)):
            raise ValueError("Chronology")
        cases = list(sources.study.isolated(person, events, obs, counts))
        if not cases:
            continue
        out.append(
            recording(int(person), [c.food for c in cases], [c.target for c in cases])
        )
    if len({x.person for x in out}) != 58 or sum(map(len, out)) != 652:
        raise ValueError("Unexpected Brno selection")
    return out


def big_ideas(directory, download=False):
    cases, _ = duke.release(directory, download)
    groups = defaultdict(list)
    for person, food, targets, _ in cases:
        groups[person].append((food, targets[2:]))
    if len(groups) != 14 or len(cases) != 150:
        raise ValueError("Unexpected Duke selection")
    return [
        recording(person, *zip(*rows, strict=True)) for person, rows in groups.items()
    ]


def transform(w, rule):
    if rule not in PARAMS:
        raise ValueError("Unknown readout")
    if rule == "scale":
        return 0.35 * w[:, None]
    scales = np.full(12, 2.5)
    scales[:3] = 5.0
    return np.column_stack([0.35 * w, np.diag(scales)])


def refit(x, y, w, rule="adaptive"):
    """Direct minimum of training errors plus squared coefficient norm."""
    if x.shape[:2] != y.shape or w.shape != (12,) or x.shape[1:] != (2, 12):
        raise ValueError("Expected paired targets and twelve columns")
    if not np.isfinite(x).all() or not np.isfinite(y).all():
        raise ValueError("Missing inputs")
    m = transform(w, rule)
    z = x.reshape(-1, 12) @ m
    response = (y - x @ w).ravel()
    n = z.shape[1]
    a = np.vstack([z, 20 * np.sqrt(2) * np.eye(n)])
    b = np.concatenate([response, np.zeros(n)])
    coeff, _, rank, _ = np.linalg.lstsq(a, b, rcond=None)
    if rank != n:
        raise ValueError("Readout rank")
    return w + m @ coeff


def learn(log, k, w):
    if k < 1 or k > len(log):
        raise ValueError("Require one or more completed meals")
    return {key: refit(log.x[:k], log.y[:k], w, key) for key in PARAMS}


def predict(log, k, w, *, pair=True):
    """Emit all local forecasts for the next two (or one) given meals."""
    n = 2 if pair else 1
    if k + n > len(log):
        raise ValueError("Insufficient rows")
    target = log.x[k : k + n]
    fits = learn(log, k, w)
    return {
        "zero": np.zeros((n, 2)),
        "mean": np.tile(log.y[:k].mean(axis=0), (n, 1)),
        FROZEN: target @ w,
        **{name: target @ v for name, v in fits.items()},
    }


def score(estimate, y):
    if y.shape != estimate.shape or y.shape not in ((2, 2), (1, 2)):
        raise ValueError("Unmatched meals")
    err = estimate - y
    level = np.abs(err).mean(axis=0)
    if len(estimate) == 1:
        return np.r_[level.mean(), level]
    de = err[1] - err[0]
    a, b = estimate[1].mean() - estimate[0].mean(), y[1].mean() - y[0].mean()
    agreement = 0.5 if min(abs(a), abs(b)) <= 1e-10 else float(np.sign(a) == np.sign(b))
    return np.r_[
        np.abs(de).mean(), np.abs(de), level.mean(), level, abs(de.mean()), agreement
    ]
