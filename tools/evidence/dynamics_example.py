"""Recreate the optional offline comparison model only from the toy generator.

There is deliberately no user-supplied training path. Personal weights
and evaluation summaries do not belong in a public Studio export.
"""

from __future__ import annotations

import argparse
import json
from io import StringIO
from pathlib import Path

from human_worldmodel.learning import _dynamics_fit as fit
from human_worldmodel.learning import _streams as streams
from human_worldmodel.learning import dynamics_training as cli
from human_worldmodel.learning.dynamics import Dynamics

ASSETS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets"
OUTPUT = ASSETS / "hwm_dynamics_example.js"
PIN = "c88dbd12117026f40456c8d7b5084a255fd84fa0ab39ae7aacd4397dcad7f897"
HEADER = """/* Generated from 12 artificial streams by tools/evidence/dynamics_example.py.
 * No human observations. For testing the interface only.
 * Index repeated meal and activity columns. Rebuild the sample only on demand. */
(function (data) {
  'use strict';
  const {pin, weights, origins, header, lines, states} = data;
  let sample;
  globalThis.HWMStudio.DynamicsExample = Object.freeze({
    pin, weights, origins,
    get csv() {
      return sample ??= header + lines.replace(/,(\\d+)\\n/g, (_, i) => ',' + states[i] + '\\n');
    },
  });
})("""
TAIL = ");\n"


def index_states(sample):
    """Share identical trailing columns, keeping leading numeric text intact."""
    header, *rows = sample.splitlines(keepends=True)
    states = {}
    encoded = []
    for row in rows:
        cells = row.removesuffix("\n").split(",", 5)
        if len(cells) != 6 or not row.endswith("\n") or '"' in row or "\r" in row:
            raise ValueError("Unexpected synthetic CSV layout")
        index = states.setdefault(cells[-1], len(states))
        encoded.append(",".join(cells[:-1]) + f",{index}\n")
    return {"header": header, "lines": "".join(encoded), "states": list(states)}


def unpack():
    text = OUTPUT.read_text(encoding="utf8")
    if not text.startswith(HEADER) or not text.endswith(TAIL):
        raise ValueError("Unexpected example script")
    values = json.loads(text[len(HEADER) : -len(TAIL)])
    if (
        set(values) != {"pin", "weights", "header", "lines", "states", "origins"}
        or values["pin"] != PIN
    ):
        raise ValueError("Example model fingerprint")
    return Dynamics(values["weights"])


def render(model):
    if model.source != "synthetic" or model.pin != PIN:
        raise ValueError("Only the pinned synthetic model may be bundled")
    stream = StringIO()
    streams.write_sample(stream)
    stream.seek(0)
    sessions = streams.read_csv(stream)
    _, held, _ = streams.split(sessions)
    origins = []
    offset = 0
    for session in sessions:
        if any(s is session for s in held):
            origins.extend((fit.eligible(session) + offset).tolist())
        offset += len(session.series)
    return (
        HEADER
        + json.dumps(
            {
                "pin": PIN,
                "weights": model.dumps(),
                **index_states(stream.getvalue()),
                "origins": origins,
            },
            separators=(",", ":"),
        )
        + TAIL
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    p.add_argument(
        "--fit",
        action="store_true",
        help="train on the generated example (optional CPU PyTorch)",
    )
    args = p.parse_args()
    if args.fit:
        buf = StringIO()
        streams.write_sample(buf)
        buf.seek(0)
        model, _ = cli.train(streams.read_csv(buf), progress=print)
    elif args.check:
        model = unpack()
    else:
        p.error("Choose --check or --fit")
    asset = render(model)
    if args.check:
        if asset != OUTPUT.read_text(encoding="utf8"):
            raise ValueError("Stale synthetic model")
    else:
        OUTPUT.write_text(asset, encoding="utf8")
    print(model.pin)


if __name__ == "__main__":
    main()
