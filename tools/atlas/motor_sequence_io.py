"""Read a pinned, local, per-run cache of the MSC motor data.

Downloads and intermediate time courses stay outside the checkout. Only aggregate
scores and population-level coefficients are included in the web demo.
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from decimal import Decimal
import hashlib
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory

import numpy as np

if __package__:
    from . import motor_time as mt
else:
    import motor_time as mt

HERE = Path(__file__).resolve().parent
MANIFEST = "29dcf990de024e3eb2a139b1775f64df493b024e82efbe1359b9e9fa5fb78c41"
FROZEN = "b519622aefa258283c63b04987f60a7244ca6627d75b8a61faef3389c0a837e1"
EVENTS = "https://s3.amazonaws.com/openneuro.org/ds000224/"
IMAGES = "https://openneuro-derivatives.s3.amazonaws.com/fmriprep/ds000224-fmriprep/"
PARTS = (
    "events.tsv",
    "desc-confounds_timeseries.tsv",
    "space-MNI152NLin2009cAsym_res-2_desc-brain_mask.nii.gz",
    "space-MNI152NLin2009cAsym_res-2_desc-preproc_bold.nii.gz",
)
CUES = ("LHand", "RHand", "LFoot", "RFoot", "Tongue")
FRAMES = 104
STEP = 22  # Integer tenths of a second
DURATION = 154
PARTICIPANTS = 10
Schedule = tuple[tuple[int, int, str], ...]


@dataclass(frozen=True)
class Scan:
    person: int
    order: Schedule
    keep: np.ndarray
    observed: np.ndarray
    sensitivity: np.ndarray
    sites: tuple[int, ...]


@dataclass(frozen=True)
class NoCoverage:
    person: int
    order: Schedule
    sites: tuple[int, ...]


def select(scans):
    included = [s for s in scans if isinstance(s, Scan)]
    excluded = [s for s in scans if isinstance(s, NoCoverage)]
    if len(included) + len(excluded) != len(scans) or not included:
        raise ValueError("Unexpected MSC screening result")
    return included, {
        "screenedRuns": len(scans),
        "screenedFrames": len(scans) * FRAMES,
        "withoutCoverage": len(excluded),
        "missingRegions": sorted(sum(x == 0 for x in s.sites) for s in excluded),
    }


def inventory():
    for i in range(1, PARTICIPANTS + 1):
        for j in range(1, 12):
            if j == (6 if i == 10 else 11):
                continue
            for k in (1, 2):
                yield f"sub-MSC{i:02d}_ses-func{j:02d}_task-motor_run-{k:02d}", i - 1


def hashes():
    raw = mt.io.pinned(HERE / "motor_sequence.tsv", MANIFEST)
    rows = list(csv.reader(raw.splitlines(), delimiter="\t"))
    if rows[0] != ["run", "events", "motion", "mask", "bold", "extracted"]:
        raise ValueError("Expected run names and five SHA-256 fields")
    names, values = zip(*((row[0], row[1:]) for row in rows[1:]), strict=True)
    if tuple(tag for tag, _ in inventory()) != names or not all(
        len(row) == 5 and all(re.fullmatch("[a-f0-9]{64}", v) for v in row) for row in values
    ):
        raise ValueError("Incomplete MSC motor manifest")
    return dict(zip(names, values, strict=True))


def frozen():
    raw = mt.io.pinned(mt.io.ASSETS / "hwm_motor_time_data.js", FROZEN)
    return json.loads(raw.split("Object.freeze(", 1)[1].removesuffix(");\n"))


def tenths(value):
    x = Decimal(value) * 10
    if not x.is_finite() or x != int(x):
        raise ValueError("Expected times on a 0.1 second grid")
    return int(x)


def parse(raw):
    rows = csv.DictReader(raw.splitlines(), delimiter="\t")
    if rows.fieldnames != ["onset", "duration", "trial_type"]:
        raise ValueError("Unexpected MSC event columns")
    events = tuple((tenths(r["onset"]), tenths(r["duration"]), r["trial_type"]) for r in rows)
    end = 0
    for start, length, cue in events:
        if start < end or start % STEP or length != DURATION or cue not in CUES:
            raise ValueError("Unexpected onset, duration or movement")
        end = start + length
    if len(events) != 10 or end > FRAMES * STEP:
        raise ValueError("Invalid MSC run timing")
    return events


def digest_arrays(arrays):
    """Pin decoded values, independently of the local zip container and time stamps."""
    digest = hashlib.sha256()
    for name in ("curves", "keep", "cosines", "rigid"):
        values = np.asarray(arrays[name], dtype="u1" if name == "keep" else "<f8", order="C")
        digest.update(name.encode("ascii"))
        digest.update(str(values.shape).encode("ascii"))
        digest.update(values.tobytes())
    return digest.hexdigest()


def read(folder, tag, person, pins, groups, download=False, refresh=False):
    subject, session = tag.split("_")[:2]
    prefix = f"{subject}/{session}/func/{tag}_"
    events, confounds, mask, image = [tag + "_" + ext for ext in PARTS]
    path = mt.io.acquire(folder / events, EVENTS + prefix + PARTS[0], pins[0], download)
    order = parse(path.read_text(encoding="ascii"))
    cache = folder / (tag + ".npz")
    if cache.resolve().is_relative_to(mt.io.tr.ibc.ROOT):
        raise ValueError("Keep the per-run cache outside the checkout")
    if refresh or not cache.is_file():
        # Stream one BOLD run at a time. A local copy is preferred when supplied.
        with TemporaryDirectory(dir=folder) as temporary:
            files = []
            for j, name in enumerate((confounds, mask, image), 1):
                local = folder / name
                target = Path(temporary) / name if j == 3 and not local.exists() else local
                files.append(mt.io.acquire(target, IMAGES + prefix + PARTS[j], pins[j], download))
            keep, cosines, rigid = mt.io.confounds(files[0], frames=FRAMES)
            curves = mt.io.extract(files[1], files[2], groups, frames=FRAMES, seconds=STEP / 10)
            arrays = dict(curves=curves, keep=keep, cosines=cosines, rigid=rigid, digests=pins[:4])
            if digest_arrays(arrays) != pins[4]:
                raise ValueError("Source extraction changed for " + tag)
            item = Path(temporary) / cache.name
            np.savez(item, **arrays)
            item.replace(cache)
    with np.load(cache, allow_pickle=False) as contents:
        records = {k: contents[k] for k in ("curves", "keep", "cosines", "rigid")}
        if list(contents["digests"]) != list(pins[:4]) or digest_arrays(records) != pins[4]:
            raise ValueError("Unexpected decoded samples for " + tag)
    # A run without any common locations in one region cannot supply
    # the four-region endpoint. Keep the exclusion visible in the inventory.
    valid = np.isfinite(records["curves"]).all(axis=0)
    sizes = tuple(int(v.sum()) for v in np.split(valid, np.cumsum(list(map(len, groups)))[:-1]))
    if not min(sizes):
        return NoCoverage(person, order, sizes)
    result = mt.summarize(
        records["curves"],
        records["keep"],
        records["cosines"],
        records["rigid"],
        list(map(len, groups)),
        frames=FRAMES,
    )
    return Scan(
        person, order, result.keep, result.observed, result.sensitivity, tuple(int(s) for s in result.sizes)
    )


def load(folder, download=False, refresh=False):
    if folder.resolve().is_relative_to(mt.io.tr.ibc.ROOT):
        raise ValueError("Keep the data directory outside the checkout")
    pins = hashes()
    groups = mt.io.regions()
    scans = []
    for tag, person in inventory():
        scans.append(read(folder, tag, person, pins[tag], groups, download, refresh))
        if (download or refresh) and len(scans) % 10 == 0:
            print(f"Checked {len(scans)} of {len(pins)} motor scans", flush=True)
    if len({s.order for s in scans}) != 31:
        raise ValueError("Expected the complete MSC motor inventory")
    return scans
