"""Lossless wire encoding for offline Han River feature rows.

Only the distribution file is compacted. The ODbL download and the
geometry tools work on plain lists with the original order and units.
"""

from __future__ import annotations

import base64
import copy

FORMAT = "xy1"


def _fields(site):
    # A header has 0, 1 (OSM way), or 2 (way and attribute) integers.
    for name, size in (
        ("city", 2),
        ("roads", 2),
        ("rails", 1),
        ("banks", 0),
        ("far", 0),
        ("islets", 0),
    ):
        yield site, name, size
    for name, size in (("grounds", 2), ("paths", 2), ("skyline", 2), ("jetties", 1)):
        yield site["district"], name, size


def encode(rows, header):
    stream = bytearray()

    def number(x):
        if not isinstance(x, int) or abs(x) >= 2**40:
            raise ValueError("Expected a small signed integer")
        n = 2 * x if x >= 0 else -1 - 2 * x
        while n > 127:
            stream.append(128 + n % 128)
            n //= 128
        stream.append(n)

    previous_id = 0
    for row in rows:
        count, remainder = divmod(len(row) - header, 2)
        if count < 1 or remainder:
            raise ValueError("Incomplete coordinate pair")
        number(count)
        if header:
            number(row[0] - previous_id)
            previous_id = row[0]
        if header == 2:
            number(row[1])
        x = y = 0
        for i in range(header, len(row), 2):
            number(row[i] - x)
            number(row[i + 1] - y)
            x, y = row[i : i + 2]
    return base64.b64encode(stream).decode("ascii")


def decode(source, header):
    buf = base64.b64decode(source, validate=True)
    pos = 0

    def number():
        nonlocal pos
        n = 0
        for shift in range(0, 42, 7):
            if pos >= len(buf):
                raise ValueError("Truncated Han River row")
            value = buf[pos]
            pos += 1
            n += (value & 127) << shift
            if value < 128:
                return -(n // 2) - 1 if n % 2 else n // 2
        raise ValueError("Oversize integer")

    previous_id = 0
    rows = []
    while pos < len(buf):
        row = []
        count = number()
        if count < 1 or count * 2 > len(buf) - pos - header:
            raise ValueError("Invalid coordinate count")
        if header:
            previous_id += number()
            row.append(previous_id)
        if header == 2:
            row.append(number())
        x = y = 0
        for _ in range(count):
            x += number()
            y += number()
            row.extend((x, y))
        rows.append(row)
    return rows


def pack(data):
    result = copy.deepcopy(data)
    result["format"] = FORMAT
    for key in ("nodeul", "seonyudo"):
        for section, field, header in _fields(result[key]):
            section[field] = encode(section[field], header)
    return result


def unpack(data):
    result = copy.deepcopy(data)
    if result.pop("format", None) != FORMAT:
        raise ValueError("Unexpected Han River format")
    for key in ("nodeul", "seonyudo"):
        for section, field, header in _fields(result[key]):
            section[field] = decode(section[field], header)
    return result
