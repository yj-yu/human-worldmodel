"""Lossless byte transport for the offline river scenery.

Each byte column has a separate histogram. Encode from the end so a
single integer state can stream the original row-major data forward.
The first four bytes hold that state, in little-endian order, followed
by one table of 256 little-endian 16-bit frequencies per column and the
renormalization bytes. See hwm_han_metro.js for the browser reader.
"""

from __future__ import annotations

import base64
import struct
from collections import Counter

BITS = 12
TOTAL = 1 << BITS
LOW = 1 << 23
TABLE = struct.Struct("<256H")


def histogram(column: bytes) -> list[int]:
    """Scale to 4096 slots, reserving a slot for every used symbol."""
    counts = Counter(column)
    free = TOTAL - len(counts)
    slots = [0] * 256
    for code, n in counts.items():
        slots[code] = 1 + n * free // len(column)
    order = sorted(counts, key=lambda c: (-(counts[c] * free % len(column)), c))
    for code in order[: TOTAL - sum(slots)]:
        slots[code] += 1
    return slots


def _delta(data: bytes, reverse: bool = False) -> bytes:
    """The second unsigned short of each rect8 row carries the sorted southings.
    Difference the entire word including the park flag, wrapping at 16 bits.
    """
    result = bytearray(data)
    last = 0
    for i in range(2, len(data), 8):
        word = result[i] | (result[i + 1] << 8)
        value = (word + last if reverse else word - last) & 65535
        result[i] = value & 255
        result[i + 1] = value >> 8
        last = value if reverse else word
    return bytes(result)


def encode(raw: bytes, stride: int) -> str:
    if stride not in (1, 8) or len(raw) % stride or not 0 < len(raw) <= stride * 1_000_000:
        raise ValueError("Invalid Han scenery rows")
    data = _delta(raw) if stride == 8 else raw
    header = bytearray()
    columns = []
    for i in range(stride):
        slots = histogram(data[i::stride])
        header.extend(TABLE.pack(*slots))
        start = 0
        pairs = []
        for count in slots:
            pairs.append((count, start))
            start += count
        columns.append(pairs)

    state = LOW
    tail = bytearray()
    for i in reversed(range(len(data))):
        n, base = columns[i % stride][data[i]]
        while state >= n * ((LOW >> BITS) << 8):
            tail.append(state & 255)
            state >>= 8
        state = ((state // n) << BITS) + state % n + base
    wire = struct.pack("<I", state) + header + tail[::-1]
    return base64.b64encode(wire).decode("ascii")


def decode(source: str, count: int, stride: int) -> bytes:
    stream = base64.b64decode(source, validate=True)
    cursor = 4 + stride * TABLE.size
    if stride not in (1, 8) or not 0 < count <= 1_000_000 or cursor > len(stream):
        raise ValueError("Invalid Han scenery header")
    state = int.from_bytes(stream[:4], "little")
    if not LOW <= state < (LOW << 8):
        raise ValueError("Invalid Han scenery state")
    columns = []
    for i in range(stride):
        slots = TABLE.unpack_from(stream, 4 + i * TABLE.size)
        if sum(slots) != TOTAL:
            raise ValueError("Invalid Han scenery table")
        column = []
        for value, n in enumerate(slots):
            column.extend([(value, n, len(column))] * n)
        columns.append(column)
    data = bytearray()
    for i in range(count * stride):
        pos = state & (TOTAL - 1)
        value, n, base = columns[i % stride][pos]
        data.append(value)
        state = n * (state >> BITS) + pos - base
        while state < LOW:
            if cursor >= len(stream):
                raise ValueError("Short Han scenery stream")
            state = (state << 8) | stream[cursor]
            cursor += 1
    if state != LOW or cursor != len(stream):
        raise ValueError("Mismatched Han scenery length")
    return _delta(data, True) if stride == 8 else bytes(data)
