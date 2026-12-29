"""Audit the in-browser beat model against the locked Python procedure.

Pipe each record directly to a local Node process. No waveforms, errors,
predictions, calibration parameters or subject identifiers are written.
Requires Node, NumPy and the same WFDB installation as beat_study.py.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import struct
import subprocess

import numpy as np

if __package__:
    from . import beat_model as m
    from . import beat_source as source
else:
    import beat_model as m
    import beat_source as source

HERE = Path(__file__).parent
METHODS = ("persistence", "history", "fresh", "matched", "delayed")


def encode(record):
    resp, beats, fs = record
    return (
        struct.pack("<4I", fs, len(resp), len(beats), 0)
        + np.asarray(resp, dtype="<f8").tobytes()
        + np.asarray(beats, dtype="<u4").tobytes()
    )


def compare(first, later=None):
    """Return only number of evaluations and maximum absolute discrepancy."""
    inputs = [first] if later is None else [first, later]
    payload = b"".join(encode(record) for record in inputs)
    result = subprocess.run(
        ["node", str(HERE / "beat_browser.cjs")],
        input=payload,
        stdout=subprocess.PIPE,
        check=True,
        timeout=65,
    )
    output = json.loads(result.stdout)
    settings = json.loads((HERE / "beat_development.json").read_text())["settings"]
    train = m.rows(*first)[0]
    if output["n"] != len(train):
        raise ValueError("Calibration coverage differs")
    fits = [
        m.calibrate(train, **settings[family], signal=signal)
        for family, signal in (
            ("history", "history"),
            ("augmented", "fresh"),
            ("augmented", "history"),
            ("augmented", "delayed"),
        )
    ]
    checks = []
    for raw, report in zip(inputs, output["reports"], strict=True):
        block = m.rows(*raw)[1]
        if report["counts"] != [block.triggers, block.available, len(block), int(block.regular().sum())]:
            raise ValueError("Scoring coverage differs")
        rows = np.asarray(report["estimates"])
        if not np.array_equal(rows[:, :2], np.column_stack([block.samples, block.target])):
            raise ValueError("Sample or next label differs")
        predictions = np.column_stack([block.last, *(fit.predict(block) for fit in fits)])
        delta = np.max(np.abs(predictions - rows[:, 2:]))
        mae = np.abs(predictions - block.target[:, None]).mean(axis=0)
        js_mae = np.asarray([report["mae"][k] for k in METHODS])
        biggest = float(max(delta, np.max(np.abs(js_mae - mae))))
        if not np.isfinite(biggest) or biggest > 1e-6:
            raise ValueError("Browser discrepancy exceeds one millionth of a millisecond")
        checks.append((len(block), biggest))
    return checks


def audit(directory):
    for release, lead in (("fantasia", 0), ("cebsdb", 0), ("cebsdb", 1)):
        keys, read = source.release(directory, release, lead=lead)
        checks = []
        for key in keys:
            if key.startswith("p"):
                continue
            later = read("p" + key[1:]) if release == "cebsdb" else None
            checks.extend(compare(read(key), later))
        print(
            release,
            "channel",
            lead,
            len(checks),
            "blocks",
            sum(n for n, _ in checks),
            "test targets, max |difference| (ms)",
            max(d for _, d in checks),
            flush=True,
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    audit(parser.parse_args().folder)
