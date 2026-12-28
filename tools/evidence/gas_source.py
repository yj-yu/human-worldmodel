"""Reduce two CC BY 4.0 REDATA releases to time-aligned gas pairs in memory.

Only an opaque within-release key and selected fields enter the analysis.
Never export these rows. See GAS_EXCHANGE_PROTOCOL.md.
"""

from __future__ import annotations

from collections import Counter
from hashlib import sha256
import json
import math
from pathlib import Path

import numpy as np

RELEASES = {
    "lateral": {
        "doi": "10.60895/redata/gxgohs",
        "file": 2307,
        "files": 51,
        "codes": 24,
        "sha256": "8eaf2e099535c82f58ee183f20b347c290fda9680e4bf2cea7c62ddd244d2919",
    },
    "walk": {
        "doi": "10.60895/redata/mzjkha",
        "file": 2273,
        "files": 17,
        "codes": 17,
        "sha256": "ca5d15bd52d377b058a162e7dd3fdcd23d30791370c934d7b531a05c337774b9",
    },
}
UNITS = {"t": "s", "VO2": "mL/min", "VCO2": "mL/min", "VE_ergo": "L/min", "FeO2": "%", "FeCO2": "%"}
FIELDS = [("code", "i4"), ("file", "i4")] + [
    (key, "f8") for key in ("u0", "c0", "u", "c", "ve", "o2", "co2")
]


def seconds(value):
    if isinstance(value, str):
        h, m, s = value.split(":")
        value = 3600 * int(h) + 60 * int(m) + float(s)
    if not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0:
        raise ValueError("Invalid elapsed clock")
    return value


def read(path: Path, name: str):
    """Discard all metadata, names and other channels. Retain no source IDs."""
    expected = RELEASES[name]
    raw = path.read_bytes()
    if sha256(raw).hexdigest() != expected["sha256"]:
        raise ValueError(f"Changed {name} release")
    files = []
    codes = {}
    for record in json.loads(raw):
        source = record["parsed_data"]
        key = source["subject_id"]
        if not key:
            raise ValueError("Missing within-release grouping key")
        code = codes.setdefault(key, len(codes))
        table = source["data_table"]
        for field, unit in UNITS.items():
            if table["units"][table["headers"].index(field)] != unit:
                raise ValueError(f"Changed unit for {field}")
        data = np.array(
            [[seconds(row["t"]), *(row.get(k) for k in tuple(UNITS)[1:])] for row in table["records"]],
            dtype=float,
        )
        files.append((code, data))
    if (len(files), len(codes)) != (expected["files"], expected["codes"]):
        raise ValueError("Changed cohort")
    return files


def reduce_files(files, *, offset=0, equal=False, expired=False, anchors=False):
    """Aggregate adjacent bins on the source clock. End time owns each breath.

    Keys are only for grouped validation. O₂ and CO₂ fractions are percentages,
    VE is BTPS L/min, U and C are in standard mL/min. A file's VE and fractions
    are deliberately ignored outside the separate balance audit.
    """
    if not (0 <= offset < 60):
        raise ValueError("Clock offset")
    pairs = []
    counts = Counter(
        files=len(files),
        codes=len({code for code, _ in files}),
        rows=0,
        tied=0,
        restarts=0,
        starts=0,
        before=0,
        gap=0,
        missing_flux=0,
        missing_expired=0,
        usable=0,
        bins=0,
        few=0,
        short=0,
        complete=0,
        isolated=0,
        pairs=0,
    )
    for file, (code, data) in enumerate(files):
        if data.ndim != 2 or data.shape[1] != 6 or not len(data):
            raise ValueError("Empty gas table")
        counts["rows"] += len(data)
        if not np.isfinite(data[:, 0]).all() or np.any(data[:, 0] < 0):
            raise ValueError("Clock")
        splits = np.flatnonzero(np.diff(data[:, 0]) < 0) + 1
        counts["restarts"] += len(splits)
        for block in np.split(data, splits):
            counts["starts"] += 1
            # Remove tied times before computing durations. The first measurement
            # owns all elapsed time at a duplicate timestamp.
            unique = block[np.r_[True, np.diff(block[:, 0]) > 0]]
            counts["tied"] += len(block) - len(unique)
            bins = {}
            for start, (t, u, c, ve, fo, fc) in zip(unique[:-1, 0], unique[1:], strict=True):
                if t <= offset:
                    counts["before"] += 1
                    continue
                if t - start > 15:
                    counts["gap"] += 1
                    continue
                if not (math.isfinite(u) and u > 0 and math.isfinite(c) and c > 0):
                    counts["missing_flux"] += 1
                    continue
                if expired:
                    if not (math.isfinite(ve) and ve > 0 and 0 < fo < 100 and 0 < fc < 100):
                        counts["missing_expired"] += 1
                        continue
                else:
                    ve = fo = fc = 0.0
                counts["usable"] += 1
                index = math.ceil((t - offset) / 60) - 1
                dt = t - max(start, offset + index * 60)
                w = 1 if equal else dt
                v = w * ve
                acc = bins.setdefault(index, np.zeros(8))
                acc += [1, dt, w, w * u, w * c, v, v * fo, v * fc]
            counts["bins"] += len(bins)
            series = {}
            anchor = None
            for idx, (n, coverage, weight, u, c, ve, fo, fc) in bins.items():
                if n < 8:
                    counts["few"] += 1
                    continue
                if coverage < 45:
                    counts["short"] += 1
                    continue
                counts["complete"] += 1
                state = (
                    u / weight,
                    c / weight,
                    ve / weight,
                    fo / ve if expired else 0.0,
                    fc / ve if expired else 0.0,
                )
                series[idx] = state
                if idx - 1 not in series:
                    counts["isolated"] += 1
                    anchor = (idx, *state[:2])
                else:
                    pair = (code, file, *series[idx - 1][:2], *state)
                    if anchors:
                        # Reset at every missing bin. Do not infer contiguity by
                        # comparing fluxes, which may repeat exactly after a gap.
                        start, first_u, first_c = anchor
                        pair += (idx - start, first_u, first_c)
                    pairs.append(pair)
    counts["pairs"] = len(pairs)
    more = [("h", "i4"), ("first_u", "f8"), ("first_c", "f8")] if anchors else []
    rows = np.array(pairs, dtype=FIELDS + more)
    counts["paired_codes"] = len(np.unique(rows["code"]))
    counts["paired_files"] = len(np.unique(rows["file"]))
    assert (
        sum(
            counts[k]
            for k in ("tied", "starts", "before", "gap", "missing_flux", "missing_expired", "usable")
        )
        == counts["rows"]
    )
    assert counts["bins"] == counts["few"] + counts["short"] + counts["complete"]
    assert counts["pairs"] + counts["isolated"] == counts["complete"]
    return rows, dict(counts)
