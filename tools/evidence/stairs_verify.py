"""Independent check using scalar medians and explicit phase indices on s3 only."""

from __future__ import annotations

import argparse
import hashlib
import json
from math import isfinite
from pathlib import Path
from statistics import fmean, median

import numpy as np

OUT = Path(__file__).with_name("stairs_motion.json")


def triplet(group):
    angles = [
        group[f"jointAngles/{j}Angles"][:, 0, :].tolist()
        for j in ("Hip", "Knee", "Ankle")
    ]
    rows = list(zip(*angles, strict=True))
    valid = [row for row in rows if all(isfinite(v) for part in row for v in part)]
    if not valid:
        raise ValueError("No valid angle row")
    return len(valid), [
        list(map(median, zip(*joint, strict=True)))
        for joint in zip(*valid, strict=True)
    ]


def curve(group):
    return list(map(median, zip(*group, strict=True)))


def error(target, x):
    return fmean(abs(a - b) for a, b in zip(target, x, strict=True))


def rolled(x, k):
    return [x[(k - 1 - i) % 150] for i in range(150)]


def flips(x):
    return [rolled(x, k) for k in range(150)]


def test_fold(data, joint, person):
    templates = {}
    for h in (20, 35, -20, -35):
        templates[h] = curve(
            [a[h][1][joint] for p, a in enumerate(data) if p != person]
        )
    costs = [
        fmean([error(templates[-h], rolled(templates[h], k)) for h in (20, 35)])
        for k in range(150)
    ]
    k = costs.index(min(costs))
    results = {}
    for angle, num in ((25, 23), (30, 49)):
        y = data[person][-angle][1][joint]

        def blend(d, num=num):
            l, r = templates[20 * d], templates[35 * d]
            return [a + (b - a) * num / 65 for a, b in zip(l, r, strict=True)]

        up = blend(1)
        values = [error(y, x) for x in flips(up)]
        results[angle] = {
            "ascent": error(y, up),
            "nearest": error(y, templates[-20 if angle == 25 else -35]),
            "separate": error(y, blend(-1)),
            "reversed": values[0],
            "aligned": values[k],
            "oracle": min(values),
        }
    return results, k


def same(a, b):
    if not abs(a - b) <= 5.01e-7:
        raise ValueError("Disagreement at report precision")


def verify(path, source=OUT):
    import h5py

    result = json.loads(source.read_text())
    if path.resolve().is_relative_to(OUT.resolve().parents[2]):
        raise ValueError("Use an external data path")
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != result["sha256"]:
            raise ValueError("Unexpected data version")
    with h5py.File(path, "r") as f:
        data = []
        for p in f["Normalized"]:
            g = f[f"Normalized/{p}/Stair/s3"]
            data.append(
                {
                    s * h: triplet(g[a + str(h)])
                    for s, a in [(1, "i"), (-1, "in")]
                    for h in (20, 25, 30, 35)
                }
            )
    same(len(data), 10)
    same(sum(n for a in data for n, _ in a.values()), result["analysisStrides"])
    same(sum(a[k][0] for a in data for k in [-25, -30]), result["testStrides"])
    rng = np.random.default_rng(20261231)
    bs = rng.choice(10, (10000, 10), replace=True)
    for j, name in enumerate(("Hip", "Knee", "Ankle")):
        raw, turn = zip(*(test_fold(data, j, p) for p in range(10)), strict=True)
        expected = result["joints"][name]
        for metric, summary in expected["mae"].items():
            a, b = (fmean(row[level][metric] for row in raw) for level in (25, 30))
            same(summary["byRiser"][0], a)
            same(summary["byRiser"][1], b)
            same(summary["mae"], (a + b) / 2)
        same(min(turn), expected["offsetRange"][0])
        same(max(turn), expected["offsetRange"][1])
        diff = [
            fmean(row[h]["separate"] - row[h]["aligned"] for h in (25, 30))
            for row in raw
        ]
        bsd = sorted(fmean(diff[i] for i in sample) for sample in bs)
        q = expected["separateMinusAligned"]
        same(q["delta"], fmean(diff))
        same(q["improved"], sum(d < 0 for d in diff))
        same(q["tied"], diff.count(0))
        for i, pct in enumerate((0.025, 0.975)):
            r = pct * 9999
            ix = int(r)
            same(q["interval"][i], bsd[ix] + (r - ix) * (bsd[ix + 1] - bsd[ix]))
        print(name, "verified", len(raw), "folds and", len(bsd), "resamples")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    verify(parser.parse_args().source)
