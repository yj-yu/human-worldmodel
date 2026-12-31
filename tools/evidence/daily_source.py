"""UCI HARTH and HAR70+ accelerometers. See EVERYDAY_PLAN.md for attribution.

Read only the official ZIP archives, from outside the checkout. Do not
extract files. Return time since first sample rather than calendar time.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from itertools import pairwise
from pathlib import Path
from zipfile import ZipFile

import numpy as np

PLAN = "774c83e57b73ccce9e4f4491cd8cfd806cfd428e"
HERE = Path(__file__).resolve().parent
TRAIN, EXTERNAL = 779, 780
SHA = {
    TRAIN: "2ab54d6b11467ddbe998dfb60355f9f1ae181b0af7a89e7c78bb7af2cf16b64a",
    EXTERNAL: "5db89b85c1a4f494f51fcc6661eb2ad41dd7efbc4799c776e794c56fb439e5c3",
}
PEOPLE = {TRAIN: 22, EXTERNAL: 18}
CODES = {
    TRAIN: (1, 2, 3, 4, 5, 6, 7, 8, 13, 14, 130, 140),
    EXTERNAL: (1, 3, 4, 5, 6, 7, 8),
}
AXES = [site + "_" + x for site in ("back", "thigh") for x in "xyz"]


@dataclass(frozen=True)
class Run:
    person: int
    hz: int
    elapsed: np.ndarray
    signals: np.ndarray
    label: np.ndarray

    def __len__(self):
        return len(self.elapsed)


def segments(source, person, t, signals, label):
    """Split at a missing or irregular step. Keep all contiguous segments."""
    n = len(t)
    if (
        n < 2
        or t.shape != (n,)
        or t.dtype.kind != "i"
        or t[0] != 0
        or np.any(np.diff(t) <= 0)
    ):
        raise ValueError("Require increasing integer microseconds from zero")
    if signals.shape != (n, 6) or not np.isfinite(signals).all():
        raise ValueError("Missing axis")
    if label.shape != (n,) or not np.isin(label, CODES[source]).all():
        raise ValueError("Unknown activity code")
    step = np.diff(t)
    spacing = int(np.median(step))
    if min(abs(spacing - 10000), abs(spacing - 20000)) > 1000:
        raise ValueError("Unexpected sampling rate")
    hz = 100 if spacing < 15000 else 50
    cut = np.flatnonzero(abs(step - 1000000 // hz) > 1000) + 1
    bounds = np.r_[0, cut, n]
    for a, b in pairwise(bounds):
        yield Run(person, hz, t[a:b], signals[a:b], label[a:b].astype(np.int16))


def recordings(path, source):
    """Check the entire archive before reading CSV data, discarding identifiers."""
    path = Path(path).resolve(strict=True)
    if path.is_relative_to(HERE.parents[1]):
        raise ValueError("Use a private directory outside the repository")
    with path.open("rb") as file:
        digest = hashlib.sha256()
        while chunk := file.read(1024 * 1024):
            digest.update(chunk)
        if digest.hexdigest() != SHA[source]:
            raise ValueError("Unexpected UCI release")
        file.seek(0)
        import pandas as pd

        with ZipFile(file) as archive:
            paths = sorted(name for name in archive.namelist() if name.endswith(".csv"))
            if len(paths) != PEOPLE[source] or len(set(paths)) != len(paths):
                raise ValueError("Unexpected file count")
            for who, name in enumerate(paths):
                with archive.open(name) as stream:
                    frame = pd.read_csv(
                        stream,
                        usecols=["timestamp", *AXES, "label"],
                        float_precision="round_trip",
                    )
                stamp = pd.to_datetime(frame.pop("timestamp"), format="mixed")
                if stamp.isna().any():
                    raise ValueError("Missing timestamp")
                t = stamp.to_numpy("datetime64[us]").astype(np.int64)
                yield from segments(
                    source,
                    who,
                    t - t[0],
                    frame[AXES].to_numpy(float),
                    frame.label.to_numpy(),
                )


def paired(delta, seed):
    """Fixed predictions. One paired difference per independent person."""
    n = len(delta)
    if n < 5 or delta.shape != (n,) or not np.isfinite(delta).all():
        raise ValueError("Require person-level differences")
    index = np.random.Generator(np.random.PCG64(seed)).integers(n, size=(10000, n))
    lo, hi = np.quantile(delta[index].mean(axis=1), [0.025, 0.975])
    return {
        "delta": float(delta.mean()),
        "low": float(lo),
        "high": float(hi),
        "improved": int((delta < 0).sum()),
        "people": n,
    }
