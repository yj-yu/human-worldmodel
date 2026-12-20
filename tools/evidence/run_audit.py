"""Post hoc audit of duplicate extension exports against native force channels.

See RUN_PROTOCOL.md and RUNNING.md. The initial evaluator at c92d959
is unchanged. This diagnostic checks source files, not model improvement.
"""

from __future__ import annotations

import argparse
import hashlib
from collections import defaultdict
from dataclasses import replace
from io import BytesIO
from pathlib import Path

import numpy as np

if __package__:
    from . import run_data as D
    from . import run_model as M
else:
    import run_data as D
    import run_model as M

REPORT = D.HERE / "run_audit.json"


def vertical(signals):
    # The study ran on a single belt. Extra platforms may be empty or
    # filled with the constant sentinel 123456. Reject ambiguous trials.
    active = [
        row
        for row in signals
        if np.all(np.isfinite(row)) and np.std(row) > 100 and np.max(row) > 500
    ]
    if len(active) != 1:
        raise ValueError("Expected one loaded treadmill belt")
    return active[0]


def platform(path):
    import ezc3d

    c = ezc3d.c3d(str(path), extract_forceplat_data=True)
    if c["header"]["analogs"]["frame_rate"] != D.FREQUENCY:
        raise ValueError("Unexpected force sampling frequency")
    return vertical([p["force"][1] for p in c["data"]["platform"]])


def duplicates(files):
    grouped = defaultdict(list)
    for name, (_, digest) in files.items():
        if name.endswith("forces.txt"):
            grouped[digest].append(name)
    return [sorted(g) for g in grouped.values() if len(g) > 1]


def audit(directory, download=False):
    from scipy.signal import butter, sosfiltfilt

    train, _ = D.load(directory, download=download)
    extra, _ = D.load(directory, download=download, extension=True, seen=train)
    native = D.sources(D.HERE / "run_native.txt")
    txt = D.sources(D.HERE / "run_extra.txt")
    duplicate = duplicates(txt)
    grouped = {name for g in duplicate for name in g}
    if duplicates(D.sources(D.HERE / "run_dev.txt")):
        raise ValueError("Duplicate development signal")
    signals = set()
    corrected = []
    checks = defaultdict(list)
    design = butter(4, 10, fs=D.FREQUENCY, output="sos")
    for r in extra:
        stem = f"RBDS{r.person:03}runT{int(r.speed * 10)}"
        name = stem + "forces.txt"
        text = D.fetch(directory, name, txt, download)
        fy = np.genfromtxt(BytesIO(text), names=True, usecols=("Fy",), delimiter="\t")[
            "Fy"
        ]
        D.fetch(directory, stem + ".c3d", native, download)
        v = platform(directory / (stem + ".c3d"))
        if len(v) != len(fy):
            raise ValueError("Unequal signal length")
        signals.add(hashlib.sha256(v.astype("<f8").tobytes()).hexdigest())
        series = sosfiltfilt(design, v)
        pair = D.timing(series, contact_first=True)
        peak = D.peaks(series)
        if pair is None or peak is None:
            raise ValueError("Not enough complete contacts")
        corrected.append(
            replace(
                r,
                timing=D.timing(series),
                sensitivity=D.timing(series, 40),
                contact_first=pair,
                peak_cadence=peak,
            )
        )
        k = str(r.speed) if name in grouped else "other"
        checks[k].append(
            (
                np.corrcoef(fy, v)[0, 1],
                np.sqrt(np.mean((fy - v) ** 2)),
                abs(pair[0] - peak),
            )
        )
    summary = {}
    for g, values in sorted(checks.items()):
        a, b, c = np.asarray(values).T
        summary[g] = {
            "trials": len(a),
            "correlation_range": [min(a), max(a)],
            "rms_difference_N_range": [min(b), max(b)],
            "peak_mae_spm": c.mean(),
        }
    timing = M.evaluate(train, extension=corrected)
    only_single = [
        r
        for r in extra
        if f"RBDS{r.person:03}runT{int(r.speed * 10)}forces.txt" not in grouped
    ]
    return {
        "sha256_duplicate_groups": duplicate,
        "unique_native_vertical_signals": len(signals),
        "comparisons": summary,
        "native_timing": M.signal_audit(corrected),
        "native_errors": {
            k: v
            for k, v in timing["pooled"]["mae"].items()
            if k.startswith("contact_first.")
        },
        "native_by_speed": {
            s: {k: v for k, v in q["mae"].items() if k.startswith("contact_first.")}
            for s, q in timing["speed_m_s"].items()
        },
        "excluding_all_affected_people": M.evaluate(train, extension=only_single)[
            "pooled"
        ],
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("data", type=Path)
    p.add_argument("--download", action="store_true")
    out = p.add_mutually_exclusive_group(required=True)
    out.add_argument("--check", action="store_true")
    out.add_argument("--write", action="store_true")
    args = p.parse_args()
    report = audit(args.data, args.download)
    M.emit(REPORT, report, args.write)
    print("Duplicate groups", len(report["sha256_duplicate_groups"]))
    print("Distinct vertical signals", report["unique_native_vertical_signals"])
