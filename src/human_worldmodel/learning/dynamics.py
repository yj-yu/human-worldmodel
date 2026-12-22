"""Portable two-member pulse and glucose observer for local comparisons.

This format contains only numbers and two fixed labels. Treat the file as
private even though it has no row-level data. Loading requires NumPy only.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from hashlib import sha256
from pathlib import Path

import numpy as np

from .observer import Observer

FORMAT = "hwm.dynamics/1"
MAX_BYTES = 1024 * 1024
SOURCES = ("synthetic", "local")


def _unique(items):
    row = dict(items)
    if len(row) != len(items):
        raise ValueError("Duplicate model keys")
    return row


def _numeric(values):
    if type(values) is list:
        return all(_numeric(v) for v in values)
    return type(values) in (int, float) and -100 <= values <= 100


def _engine(data):
    if (
        type(data) is not dict
        or set(data) != {"format", "source", "net"}
        or data["format"] != FORMAT
        or data["source"] not in SOURCES
        or type(data["net"]) is not list
        or len(data["net"]) != 2
    ):
        raise ValueError("Expected a local hwm.dynamics/1 model")
    for net in data["net"]:
        if (
            type(net) is not dict
            or len(net) != 10
            or any(type(v) is not list or not _numeric(v) for v in net.values())
        ):
            raise ValueError("Expected bounded numeric model tensors")
    # The observer checks the exact set, dimensions and float32 representation.
    return Observer(data["net"])


@dataclass(frozen=True, init=False)
class Dynamics:
    """A model tagged by SHA-256 of the exact UTF-8 file used for prediction."""

    pin: str
    source: str
    observer: Observer = field(repr=False, compare=False)
    _text: str = field(repr=False, compare=False)

    def __init__(self, text: str):
        if not isinstance(text, str) or len(text) > MAX_BYTES:
            raise ValueError("Expected a UTF-8 model up to 1 MiB")
        try:
            raw = text.encode("utf8")
            if len(raw) > MAX_BYTES:
                raise ValueError("Model exceeds 1 MiB")
            data = json.loads(text, object_pairs_hook=_unique)
            model = _engine(data)
        except (RecursionError, OverflowError, TypeError, json.JSONDecodeError) as exc:
            raise ValueError("Malformed dynamics model") from exc
        object.__setattr__(self, "pin", sha256(raw).hexdigest())
        object.__setattr__(self, "source", data["source"])
        object.__setattr__(self, "observer", model)
        object.__setattr__(self, "_text", text)

    @classmethod
    def load(cls, path):
        with Path(path).open("rb") as f:
            raw = f.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError("Model exceeds 1 MiB")
        return cls(raw.decode("utf8"))

    @classmethod
    def from_weights(cls, nets, *, source="local"):
        def pack(v):
            if isinstance(v, list):
                return list(map(pack, v))
            return float(format(v, ".9g"))

        data = {
            "format": FORMAT,
            "source": source,
            "net": [
                {
                    k: pack(np.asarray(v, dtype=np.float32).tolist())
                    for k, v in net.items()
                }
                for net in nets
            ],
        }
        return cls(
            json.dumps(data, sort_keys=True, separators=(",", ":"), allow_nan=False)
            + "\n"
        )

    def dumps(self):
        """Original model text, including any final newline."""
        return self._text
