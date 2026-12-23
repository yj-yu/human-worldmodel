"""Condition-based pupil trajectories. See PUPIL_SCREEN_PROTOCOL.md.

Use the two licensed 4TU ZIP files, never raw eye images. Only public
stimulus names and aggregate response estimates leave this analysis.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
from dataclasses import dataclass
from pathlib import Path
from zipfile import ZipFile

import numpy as np

if __package__:
    from . import pupil as p
else:
    import pupil as p

CONDITIONS = "737b278b760c89ba9c667437e02849b9a98f9e2a1932ade121912a950fafe1b9"
SIGNALS = "a0c6a46f12f577e9d10d44634c391220938fe10348ca2e73b0944fd3d165f0f9"
REPORT = Path(__file__).with_name("pupil_screen.json")
LEVELS = {
    "pixel_surface": [10000, 20000, 30000],
    "color_mode": ["red", "green", "white"],
    "frequency": [8, 13, 19, 25],
}
LAYOUTS = ["one", "four"]
TIMES = {
    "all": slice(1, 80),
    "early": slice(1, 11),
    "middle": slice(11, 31),
    "late": slice(31, 80),
    "one_second": slice(20, 21),
}
SLOTS = tuple(range(0, 7901, 100))
N = 6


@dataclass(frozen=True)
class Record:
    factors: np.ndarray
    blocks: np.ndarray
    pupil: np.ndarray
    dropped: np.ndarray


@dataclass(frozen=True)
class Trials:
    current: np.ndarray
    previous: np.ndarray
    following: np.ndarray | None
    target: np.ndarray

    def design(self, method):
        bias = np.ones((len(self.target), 1))
        if method == "mean":
            return bias
        if method == "current":
            return np.hstack([bias, self.current])
        if method == "history":
            return np.hstack([bias, self.current, self.previous])
        if method == "future" and self.following is not None:
            return np.hstack([bias, self.current, self.following])
        raise ValueError("Method unavailable")


def encode(condition):
    row = []
    for value, levels in zip(condition, LEVELS.values(), strict=True):
        if value not in levels:
            raise ValueError("Unknown stimulus")
        row.extend(float(value == v) for v in levels)
    return row


def stimuli(text, layout):
    ending = "" if layout == "one" else "_2"
    labels = list(csv.DictReader(text.splitlines(), delimiter="\t"))
    fields = []
    for row in labels:
        if row["framerate" + ending] != "60":
            raise ValueError("Check recording rate")
        values = (
            int(row["pixel_surface" + ending]),
            row["color_mode" + ending],
            int(row["frequency" + ending]),
        )
        fields.append(encode(values))
    return (
        np.array(fields),
        np.array([int(r["Block_variable"]) for r in labels]),
        np.array([int(r["dropped_frame_count"]) for r in labels]),
    )


def verified(source, expected):
    h = hashlib.sha256()
    with source.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    if h.hexdigest() != expected:
        raise ValueError("Expected the matching 4TU archive v1")
    return ZipFile(source)


def signals(archive):
    import h5py

    with verified(archive, SIGNALS) as z:
        mat = io.BytesIO(z.read("Pupil_and_fft.mat"))
    with h5py.File(mat, "r") as data:
        # h5py presents reversed dimensions relative to the MATLAB source.
        return [data[k][:] for k in ("PTS", "PTS2")]


def data(conditions, arrays):
    groups = {}
    info = {}
    with verified(conditions, CONDITIONS) as z:
        for j, (layout, matrix) in enumerate(zip(LAYOUTS, arrays, strict=True), 1):
            count = 328 if j == 1 else 436
            length = (count - 4) // 6
            if matrix.shape != (7930, count, N):
                raise ValueError("Trial or clock dimensions changed")
            known = np.isfinite(matrix).all(axis=0)
            if (
                not (known | np.isnan(matrix).all(axis=0)).all()
                or (matrix[0][known] != 0).any()
            ):
                raise ValueError("Unexpected missingness or baseline")
            group = []
            for i in range(N):
                content = z.read(f"p{i + 1}_{j}.txt").decode("latin-1")
                factors, blocks, dropped = stimuli(content, layout)
                required = np.r_[
                    np.ones(4, dtype=int), np.repeat(np.arange(2, 8), length)
                ]
                if not np.array_equal(required, blocks):
                    raise ValueError("Verify practice, order and rest boundaries")
                group.append(
                    Record(factors, blocks, matrix[::100, :, i].T.copy(), dropped)
                )
            groups[layout] = group
            drops = np.hstack([r.dropped[4:] for r in group])
            info[layout] = {
                "people": len(group),
                "nonpractice": int(known[4:].size),
                "available": int(known[4:].sum()),
                "dropped_frames_min_median_max": np.percentile(
                    drops, [0, 50, 100]
                ).tolist(),
            }
    return groups, info


def pairs(record, triplet):
    b, v, y = record.blocks, record.factors, record.pupil
    # A missing outcome at a prior or a future trial never makes its label
    # unavailable. The same index is the target in all eligible methods.
    ok = (b > 1) & np.r_[False, b[1:] == b[:-1]] & np.isfinite(y).all(axis=1)
    if triplet:
        ok &= np.r_[b[1:] == b[:-1], False]
    i = np.flatnonzero(ok)
    return Trials(v[i], v[i - 1], v[i + 1] if triplet else None, y[i])


def fit(blocks, kind):
    if kind == "zero":
        return np.zeros((1, len(SLOTS)))
    w = np.sqrt(
        np.repeat([1 / len(b.target) for b in blocks], [len(b.target) for b in blocks])
    )[:, None]
    x = np.vstack([b.design(kind) for b in blocks])
    y = np.vstack([b.target for b in blocks])
    return np.linalg.lstsq(x * w, y * w, rcond=None)[0]


def predict(block, beta, kind):
    return block.design("mean" if kind == "zero" else kind) @ beta


def inventory(part):
    return {"people": len(part), "trials": sum(len(v.target) for v in part)}


def compare(source, held, triplet):
    methods = (
        ["current", "history", "future"]
        if triplet
        else ["zero", "mean", "current", "history"]
    )
    reports = {**inventory(held), "training": inventory(source)}
    if len(source) != len(held) or len(source) < 2:
        raise ValueError("Both layouts require the same participant order")
    scores = {k: {kind: [] for kind in methods} for k in TIMES}
    for j, b in enumerate(held):
        rest = source[:j] + source[j + 1 :]
        for kind in methods:
            err = predict(b, fit(rest, kind), kind) - b.target
            for label, idx in TIMES.items():
                v = err[:, idx]
                scores[label][kind].append([np.mean(v**2), np.mean(np.abs(v))])
    for label, summary in scores.items():
        means = {k: np.asarray(v) for k, v in summary.items()}
        reports[label] = entry = {
            k: {"mse": float(a[:, 0].mean()), "mae": float(a[:, 1].mean())}
            for k, a in means.items()
        }
        for cmp, base in (
            [("history", "current"), ("history", "future")]
            if triplet
            else [("current", "mean"), ("history", "current")]
        ):
            diff = means[cmp] - means[base]
            entry[f"{cmp}_minus_{base}"] = {
                "mse": float(diff[:, 0].mean()),
                "mae": float(diff[:, 1].mean()),
                "lower_mse": int((diff[:, 0] < 0).sum()),
                "lower_mae": int((diff[:, 1] < 0).sum()),
            }
    return reports


def evaluate(groups, info):
    result = {
        "signals_sha256": SIGNALS,
        "conditions_sha256": CONDITIONS,
        "levels": LEVELS,
        "indices": SLOTS,
        "rate_hz": 2000,
        "inventory": info,
    }
    for triplet in (False, True):
        inputs = {k: [pairs(r, triplet) for r in v] for k, v in groups.items()}
        dest = result["controls" if triplet else "trials"] = {}
        for a, source in inputs.items():
            for b, held in inputs.items():
                dest[f"{a}_to_{b}"] = compare(source, held, triplet)
    return p.tidy(result)


def display(result):
    print(result["inventory"])
    for key, a in result["trials"].items():
        q = a["all"]
        print(
            key,
            a["trials"],
            "MAE",
            [
                round(q[name]["mae"], 4)
                for name in ("zero", "mean", "current", "history")
            ],
        )
        print(q["current_minus_mean"], q["history_minus_current"])
        print(
            "comparison by time",
            [a[t]["history_minus_current"]["mse"] for t in list(TIMES)[1:]],
        )
        print("versus future", result["controls"][key]["all"]["history_minus_future"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("conditions", type=Path)
    parser.add_argument("processed", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    groups, meta = data(args.conditions, signals(args.processed))
    report = evaluate(groups, meta)
    p.save(REPORT, report, args.check)
    display(report)
