"""Read the two locked REDATA releases in memory for the post-walk analysis.

Never export records, group keys or file names. See WALK_RETURN_PROTOCOL.md.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from hashlib import sha256
import json
from pathlib import Path
import re

import numpy as np

if __package__:
    from .gas_source import RELEASES, seconds
else:
    from gas_source import RELEASES, seconds

UNITS = {"t": "s", "Marcador": "---", "Cadencia": "1/min", "HR": "bpm", "VO2/Kg": "mL/min/Kg"}
CENTERS = (60, 90, 120)
SIGNALS = ("hr", "oxygen")


def marker(name):
    """Use only explicit markers. Unknown specific labels are hard boundaries."""
    s = re.sub("[ _]", "", (name or "").lower())
    if not s or s == "marker":
        return None
    m = re.fullmatch(r"(i|f)(der|izq)v(?:el)?(\d+(?:[.,]\d+)?)", s)
    if m:
        return m[1], ("side", m[2], float(m[3].replace(",", ".")))
    m = re.fullmatch(r"(begin|end)([\d.]+)km/h(right|left)", s)
    if m:
        return ("i" if m[1] == "begin" else "f"), ("side", m[3], float(m[2]))
    m = re.fullmatch(r"(in|inic|inici|inicio|inicioo|fin)libre(\d+)", s)
    if m:
        return m[1][0], ("free", m[2])
    m = re.fullmatch(r"(begin|end)freedisplacement(\d+)", s)
    if m:
        return ("i" if m[1] == "begin" else "f"), ("free", m[2])
    m = re.fullmatch(r"(inicio|fin)(comun|vas|tango)(?:[\d.]+kmh)?", s)
    if m:
        return m[1][0], (m[2],)
    m = re.fullmatch(r"(start|begin|end)(w|wtango)", s)
    if m:
        return ("f" if m[1] == "end" else "i"), (m[2],)
    return "-", ()


@dataclass(frozen=True)
class Bout:
    code: int
    task: str
    means: np.ndarray
    equal: np.ndarray
    cadence_ok: bool


def read(path: Path, name: str) -> tuple[list[Bout], dict]:
    expected = RELEASES[name]
    raw = path.read_bytes()
    if sha256(raw).hexdigest() != expected["sha256"]:
        raise ValueError(f"Changed {name} release")
    counts = Counter()
    codes = {}
    panels = []
    for item in json.loads(raw):
        source = item["parsed_data"]
        key = source["subject_id"]
        if not key:
            raise ValueError("Missing grouping key")
        code = codes.setdefault(key, len(codes))
        table = source["data_table"]
        for k, unit in UNITS.items():
            if table["units"][table["headers"].index(k)] != unit:
                raise ValueError(f"Unexpected unit for {k}")
        rows = table["records"]
        labels = [marker(row.get("Marcador")) for row in rows]
        x = np.array(
            [[seconds(row["t"]), row.get("Cadencia"), row.get("HR"), row.get("VO2/Kg")] for row in rows],
            dtype=float,
        )
        counts["files"] += 1
        counts["rows"] += len(rows)
        panels.extend(extract(code, x, labels, counts))
    counts["codes"] = len(codes)
    if (counts["files"], len(codes)) != (expected["files"], expected["codes"]):
        raise ValueError("Unexpected release composition")
    return panels, dict(sorted(counts.items()))


def window(x, lo, hi):
    """Exclude later endpoints even when their integration interval overlaps."""
    t = x[:, 0]
    a = t[:-1]
    b = t[1:]
    use = (b > lo) & (b <= hi) & (b > a) & (b - a <= 15)
    sub = x[1:][use]
    weights = b[use] - np.maximum(a[use], lo)
    size = hi - lo
    good = (
        np.isfinite(sub[:, 2:]).all(axis=1)
        & (sub[:, 2] >= 20)
        & (sub[:, 2] <= 250)
        & (sub[:, 3] > 0)
        & (sub[:, 3] <= 150)
    )
    if good.sum() * 10 < size or weights[good].sum() * 3 < 2 * size:
        return None
    values = sub[good, 2:]
    cad = sub[:, 1]
    ok = np.isfinite(cad)
    moving = None
    if weights[ok].sum() * 3 >= 2 * size:
        moving = np.average(cad[ok] > 40, weights=weights[ok])
    return np.average(values, axis=0, weights=weights[good]), values.mean(axis=0), moving


def extract(code, values, labels, counts):
    """Split clock resets before pairing. Do not bridge markers across a reset."""
    if len(values) != len(labels):
        raise ValueError("Misaligned markers")
    diff = np.diff(values[:, 0])
    changes = np.flatnonzero(diff < 0) + 1
    counts["reversals"] += len(changes)
    counts["ties"] += int((diff == 0).sum())
    counts["long_intervals"] += int((diff > 15).sum())
    for left, right in zip([0, *changes], [*changes, len(labels)]):
        x = values[left:right]
        tags = [(row[0], tag) for row, tag in zip(x, labels[left:right], strict=True) if tag is not None]
        for j, ((ts, (a, trial)), (te, (b, paired))) in enumerate(zip(tags, tags[1:])):
            if (a, b) != ("i", "f") or trial != paired:
                continue
            counts["paired"] += 1
            if not 180 <= te - ts <= 420:
                counts["duration_excluded"] += 1
                continue
            counts["duration_ok"] += 1
            horizon = tags[j + 2][0] if j + 2 < len(tags) else x[-1, 0]
            stats = []
            for label, lo, hi in [
                ("reference", ts - 60, ts),
                ("end", te - 30, te),
                *((str(c), te + c - 15, te + c + 15) for c in CENTERS),
            ]:
                if hi > horizon:
                    counts[label + "_short"] += 1
                    break
                summary = window(x, lo, hi)
                if summary is None:
                    counts[label + "_coverage"] += 1
                    break
                stats.append(summary)
                counts[label + "_eligible"] += 1
            if len(stats) >= 3:
                means, equal, cadence = zip(*stats)
                pre, at, post = cadence[:3]
                quality = None not in (pre, at, post) and pre < 0.25 and at > 0.5 and post < 0.25
                yield Bout(code, trial[0], np.array(means), np.array(equal), bool(quality))


def cohort(bouts, center=60, *, equal=False, cadence=False):
    index = 2 + CENTERS.index(center)
    chosen = [b for b in bouts if len(b.means) > index and (not cadence or b.cadence_ok)]
    if not chosen:
        raise ValueError("No eligible bouts")
    groups = np.array([b.code for b in chosen])
    x = np.array([(b.equal if equal else b.means)[[0, 1, index]] for b in chosen])
    counts = {
        "codes": len(np.unique(groups)),
        "bouts": len(chosen),
        "tasks": dict(sorted(Counter(b.task for b in chosen).items())),
    }
    return x, groups, counts
