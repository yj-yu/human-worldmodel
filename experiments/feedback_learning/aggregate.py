# SPDX-License-Identifier: MIT
"""Compact aggregate output. Never serialize individual records or predictions."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np

import records


def native(value):
    if isinstance(value, np.ndarray):
        return native(value.tolist())
    if isinstance(value, np.generic):
        return native(value.item())
    if isinstance(value, dict):
        return {k: native(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [native(v) for v in value]
    if isinstance(value, float):
        return round(value, 10)
    return value


def encode(data):
    return json.dumps(native(data), indent=2, sort_keys=True, allow_nan=False) + "\n"


def digest(data):
    return hashlib.sha256(encode(data).encode("utf8")).hexdigest()


def numeric(x):
    """Canonical IEEE binary64, nine decimal places, unique NaN and zero."""
    buf = np.array(x, dtype="<f8", order="C", copy=True)
    if np.isinf(buf).any():
        raise ValueError("Infinite value")
    buf[:] = np.round(buf, decimals=9)
    buf[buf == 0] = 0
    buf[np.isnan(buf)] = np.nan
    header = json.dumps(buf.shape).encode("ascii") + b"\n"
    return hashlib.sha256(header + buf.tobytes()).hexdigest()


def wrap(obj):
    return {"labs": records.LABS, "units": records.UNITS, **obj}


def reference(name):
    return Path(__file__).resolve().parent / "report" / f"{name}.json"


def emit(name, report, output=None):
    payload = encode(wrap(report))
    if output is None:
        if reference(name).read_text() != payload:
            raise ValueError(f"Different {name} report")
        print("Verified", name, digest(wrap(report)), flush=True)
    else:
        folder = records.external(output)
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        path = records.external(folder / f"{name}.json")
        with path.open("x", encoding="utf-8") as f:
            f.write(payload)
        print("Wrote", name, digest(wrap(report)), flush=True)
