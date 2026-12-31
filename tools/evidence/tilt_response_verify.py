"""Audit posture forecasts by scalar beat binning and augmented least squares.

Reads the released monitor arrays through the archive loader. Apart from
those arrays the inputs are the previously specified constants and earlier labels.
"""

from __future__ import annotations

import argparse
import itertools
import json
from pathlib import Path
from statistics import median

import numpy as np

from .ejection_clock_verify import pairs, read
from .tilt_response_source import sources

ROOT = Path(__file__).parent


def check(x, y):
    if np.shape(x) != np.shape(y) or not np.allclose(x, y, rtol=1e-8, atol=1e-7):
        raise AssertionError("Separate tilt reconstruction differs")


def edges(v, fs):
    trigger = np.flatnonzero(v < 1.7)
    stops = np.r_[np.flatnonzero(np.diff(trigger) > 1) + 1, len(trigger)]
    start = 0
    out = []
    for stop in stops:
        if (stop - start) >= fs * 0.15:
            out.append(float(trigger[start]) / fs)
        start = stop
    if len(out) != 2 or not 4 <= out[1] - out[0] <= 42:
        return None
    return out


def bins(row, move):
    p = row["tfm_param"]
    end = row["tfm_param_time"][-1]
    spans = [(end - 120, end + 1)]
    if move:
        event = edges(row["tfm_intervention"], row["fs_intervention"])
        if event is None:
            return None
        a, b = event
        cut = [a, a + (b - a) / 3, b - (b - a) / 3] + [b + 10 * j for j in range(19)]
        spans = list(itertools.pairwise(cut))
    out = [[] for s in spans]
    for i, t in enumerate(row["tfm_param_time"]):
        y = [float(p[k][i]) for k in ["HR", "SV", "LVET", "sBP", "mBP", "dBP"]]
        h, sv, e, hi, m, lo = y
        if (
            not all(0 < v < float("inf") for v in y)
            or not hi >= m >= lo
            or h * e >= 60000
        ):
            continue
        for k, (a, b) in enumerate(spans):
            if a <= t < b and (move or t > a):
                out[k].append(y + [h * sv * 0.001])
    if any(len(w) < (3 if move else 20) for w in out):
        return None
    return [[median(x) for x in zip(*w, strict=True)] for w in out]


def solve(x, y):
    avg = x.mean(0)
    scale = x.std(0)
    scale[np.ptp(x, 0) == 0] = 1
    dim = x.shape[1]
    a = np.c_[np.ones(len(x)), (x - avg) / scale]
    u = np.c_[np.zeros(dim), np.eye(dim) * np.sqrt(0.1 * len(x))]
    f = np.linalg.lstsq(
        np.vstack([a, u]), np.vstack([y, np.zeros((dim, y.shape[1]))]), rcond=None
    )[0]
    b = f[1:] / scale[:, None]
    return np.vstack([f[0] - avg @ b, b])


def check_folds(source, target, reference, frozen):
    count = len(source)
    check(count, reference["n"])
    n, d = source.shape
    obs = target[:, 5, :d]
    estimates = {k: np.zeros_like(target) for k in ("prior", "pulse", "joint")}
    for i in range(n + 1):
        use = np.arange(n) != i
        for j in range(d):
            a = source[:, [0, j]] if j else source[:, :1]
            b = obs[:, :1] - source[:, :1]
            c = obs[:, j : j + 1] - source[:, j : j + 1]
            for key, v in (
                ("prior", a),
                ("pulse", np.c_[a, b]),
                ("joint", np.c_[a, b, c] if j else np.c_[a, b]),
            ):
                y = target[:, :, j]
                beta = solve(v[use], y[use])
                offset = 0 if key == "prior" else 6
                if i == n:
                    p = frozen[key]
                    raw = np.array([[1, source[0, 0], source[0, j], b[0, 0], c[0, 0]]])
                    check(
                        raw @ np.asarray(p)[:, j].T,
                        np.r_[1, v[0]][None, :] @ beta[:, offset:],
                    )
                    continue
                if offset:
                    estimates[key][i, :6, j] = estimates["prior"][i, :6, j]
                estimates[key][i, offset:, j] = np.r_[1, v[i]] @ beta[:, offset:]
    for k, x in estimates.items():
        x[:, :, -1] = x[:, :, 0] * x[:, :, 1] / 1000
        check(np.abs(x - target)[:, 6:].mean((0, 1)), reference["late"][k])
        check(np.abs(x - target).mean(0), reference["timeMAE"][k])
    a, b = (
        abs(estimates[k][:, 6:, 1] - target[:, 6:, 1]).mean(1)
        for k in ("pulse", "prior")
    )
    z = reference["pulseVsPrior"][1]
    check(int(np.count_nonzero(a < b)), z["improved"])
    samples = (
        np.random.default_rng(12186516).choice(a - b, (10000, n), replace=True).mean(1)
    )
    check(np.quantile(samples, [0.025, 0.975]), z["interval"])


def run(folder, labels):
    z = json.loads((ROOT / "tilt_response_results.json").read_bytes())
    frozen = json.loads((ROOT / "tilt_response_fit.json").read_bytes())
    groups = {}
    for (pid, phase), v in sources(folder):
        group = groups.setdefault(pid, {})
        if phase != "Resting":
            group[phase] = bins(v, True)
        if phase != "TiltDown":
            group["start" + phase] = bins(v, False)
    for k, begin, stop in [("up", "Resting", "TiltUp"), ("down", "TiltUp", "TiltDown")]:
        x = []
        y = []
        for _, v in sorted(groups.items()):
            if v.get("start" + begin) and v.get(stop):
                x.append(v["start" + begin][0][:-1])
                y.append(v[stop])
        check_folds(np.array(x), np.array(y), z[k]["main"], frozen[k])
        print(k, len(x), "complete trajectories, all clocks and channels")
    raw = read(labels, 2)
    for idx, key in enumerate(("qb", "rb"), start=1):
        data = pairs(raw, idx)
        for k in ("tiltup", "tiltlevel"):
            a = []
            for (p, day, phase), (rate, value) in data.items():
                if phase == k and (p, day, "pause") in data:
                    h, v = data[p, day, "pause"]
                    a.append([v, h, rate, value])
            s = z["timing"][key][k]
            a = np.asarray(a)
            for name, width in (("time", 1), ("timeAndRates", 3)):
                b = []
                for i, row in enumerate(a):
                    other = np.delete(a, i, axis=0)
                    coef = solve(other[:, :width], other[:, 3:])
                    b.append(abs((np.r_[1, row[:width]] @ coef).item() - row[3]))
                check(np.mean(b), s["mae"][name])
            print(key, k, len(a), "early timing models checked")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("folder", type=Path)
    ap.add_argument("labels", type=Path)
    a = ap.parse_args()
    run(a.folder, a.labels)
