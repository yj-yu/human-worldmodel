"""Frozen evidence recipe using the same training code as the local CLI."""

from human_worldmodel.learning._dynamics import (
    AGE,
    CONFIG,
    COOL,
    FIRST,
    HIDDEN,
    KEEP,
    LEVELS,
    POLICIES,
    RATE,
    SECOND,
    SIZE,
    SLOW,
    TAU,
    WIDTH,
    blank,
    features,
    inputs,
    laplace,
    model,
    normalize,
    tick,
)

__all__ = [
    "AGE",
    "CONFIG",
    "COOL",
    "FIRST",
    "HIDDEN",
    "KEEP",
    "LEVELS",
    "PLAN",
    "POLICIES",
    "RATE",
    "SECOND",
    "SIZE",
    "SLOW",
    "SOURCES",
    "TAU",
    "WIDTH",
    "blank",
    "d",
    "features",
    "inputs",
    "laplace",
    "model",
    "normalize",
    "stream",
    "tick",
]

if __package__:
    from . import stream_data as stream
else:
    import stream_data as stream

d = stream.d
PLAN = "8fe7b34bf45f11a1763d3347a2fd50bbb436dc56"
SOURCES = (
    "e3542f676461d35bc044f8902edc88977b3adc489d29b4c7c5bd7ae005a6b4a3",
    "4bfa742aac804f3d951d11fde4ef5d0a16837ae5f19382e4d2c25b4ef16ba59f",
)
