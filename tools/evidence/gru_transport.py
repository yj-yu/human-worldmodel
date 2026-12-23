"""Compact, lossless transport for the frozen nine-digit GRU exports.

The checkpoints pin decimal numbers. Rounding a float32 back to nine
significant digits is not reversible across runtimes at halfway cases.
Store a signed integer and the number of fractional digits, then parse
the original decimal value. Keep the scale bytes together for gzip.
"""

import base64
import json
import math
import struct

# Each generated script can be imported independently in Node or Studio.
# The getter avoids allocating a second copy of every tensor on startup.
DECODER = """
  function expand({ shapes, packed }) {
    const bytes = Uint8Array.from(atob(packed), c => c.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    const count = bytes.length / 5;
    if (!Number.isInteger(count)) throw new Error('Invalid weight buffer');
    let i = 0;
    function read() {
      const v = view.getInt32(count + 4 * i, true);
      return Number(v + 'e-' + bytes[i++]);
    }
    const net = shapes.map(tensors => Object.fromEntries(
      Object.entries(tensors).map(([name, [rows, width]]) => {
        const vector = () => Array.from({ length: width }, read);
        return [name, rows ? Array.from({ length: rows }, vector) : vector()];
      })
    ));
    if (i !== count) throw new Error('Invalid weight dimensions');
    return net;
  }
  function lazy(data) {
    for (const model of Object.values(data.models)) {
      const source = model.net;
      let net;
      Object.defineProperty(model, 'net', {
        enumerable: true,
        get() { return net ??= expand(source); }
      });
    }
    return Object.freeze(data);
  }
"""


def _pack(net):
    scales = bytearray()
    integers = bytearray()
    shapes = []
    for tensors in net:
        shape = {}
        # Stable order in the JSON header and its separate byte stream.
        for name, values in sorted(tensors.items()):
            matrix = isinstance(values[0], list)
            rows = values if matrix else [values]
            width = len(rows[0])
            if not width or any(len(row) != width for row in rows):
                raise ValueError("Non-rectangular tensor")
            shape[name] = [len(rows) if matrix else 0, width]
            for row in rows:
                for x in row:
                    if not math.isfinite(x) or x == 0 and math.copysign(1, x) < 0:
                        raise ValueError("Non-finite coefficient or negative zero")
                    significand, exponent = format(x, ".8e").split("e")
                    coefficient = int(significand.replace(".", ""))
                    places = 8 - int(exponent)
                    if not 0 <= places <= 255 or float(f"{coefficient}e-{places}") != x:
                        raise ValueError("Coefficient would lose precision")
                    scales.append(places)
                    integers.extend(struct.pack("<i", coefficient))
        shapes.append(shape)
    raw = base64.b64encode(scales + integers).decode("ascii")
    return {"shapes": shapes, "packed": raw}


def _unpack(value):
    data = base64.b64decode(value["packed"], validate=True)
    n, extra = divmod(len(data), 5)
    if extra:
        raise ValueError("Invalid coefficient length")
    pos = 0

    def vector(width):
        nonlocal pos
        if width < 1 or pos + width > n:
            raise ValueError("Invalid vector length")
        start = pos
        pos += width
        return [
            float(f"{struct.unpack_from('<i', data, n + 4 * i)[0]}e-{data[i]}")
            for i in range(start, pos)
        ]

    net = []
    for shape in value["shapes"]:
        tensors = {}
        for name, (rows, width) in shape.items():
            if rows < 0:
                raise ValueError("Invalid row count")
            tensors[name] = (
                [vector(width) for _ in range(rows)] if rows else vector(width)
            )
        net.append(tensors)
    if pos != n:
        raise ValueError("Unused coefficients")
    return net


def dumps(data):
    models = {
        name: {**model, "net": _pack(model["net"])}
        for name, model in data["models"].items()
    }
    return json.dumps(
        {**data, "models": models},
        sort_keys=True,
        separators=(",", ":"),
        allow_nan=False,
    )


def loads(text):
    data = json.loads(text)
    for model in data["models"].values():
        model["net"] = _unpack(model["net"])
    return data
