"""Ankle timing for playback. Never condition physiology on these pooled rates."""

from __future__ import annotations

import argparse
from collections import defaultdict
from itertools import pairwise
from pathlib import Path

import numpy as np

if __package__:
    from . import effort_data as d
    from . import stairs_motion as report
else:
    import effort_data as d
    import stairs_motion as report

PLAN = "aff123042529aa790ca10bae527a2802e8c8613d"
RESULT = d.HERE / "effort_timing.json"
LAGS = np.arange(48, 561)
STARTS = (60, 210)
HZ = 128
NFFT = 131072
SECONDS = 120
RPM = {15: 70, 16: 70, 17: 70, 18: 100}
ORDER = ((1, 2, 3), (4, 5), (6, 7), (8, 9), (11, 12, 13, 14), (19, 20, 21))
METHODS = ("lag", "spectrum")


def segments(table):
    if table.ndim != 2 or table.shape[0] != 14:
        raise ValueError("Expected four triads")
    time, code = table[:2]
    if not np.isfinite(time).all() or np.any(np.diff(time) <= 0):
        raise ValueError("Motion times")
    for i, j in pairwise(d.changes(code)):
        k = int(code[i])
        if k in d.CODES:
            yield k, table[:, i:j]


def block(table, at):
    t = table[0] - table[0, 0]
    if t[-1] + 1 / HZ + 1e-7 < at + SECONDS:
        return None
    i, j = np.searchsorted(t, [at, at + SECONDS])
    if abs(int(j - i) - HZ * SECONDS) > 1 or not np.allclose(
        np.diff(t[i - 1 : min(len(t), j + 1)]) * HZ, 1, rtol=0.001
    ):
        return None
    ankles = table[8:14, i:j].reshape(2, 3, -1)
    if (
        not np.isfinite(ankles).all()
        or (np.ptp(ankles, axis=-1).max(axis=-1) <= 0).any()
    ):
        return None
    return ankles


def correlations(x):
    """Sum powers over the three axes. Zero padding avoids cyclic overlap."""
    y = x - x.mean(axis=1, keepdims=True)
    n = y.shape[1]
    pad = 1 << int(n + LAGS[-1]).bit_length()
    power = np.abs(np.fft.rfft(y, n=pad, axis=1)) ** 2
    numerator = np.fft.irfft(power.sum(axis=0), n=pad)[LAGS]
    energy = np.r_[0, np.cumsum(np.sum(y * y, axis=0))]
    denom = np.sqrt(energy[n - LAGS] * np.maximum(0, energy[n] - energy[LAGS]))
    return np.divide(numerator, denom, out=np.full(len(denom), np.nan), where=denom > 0)


def rate(x):
    autoc = correlations(x)
    peaks = np.flatnonzero((autoc[1:-1] > autoc[:-2]) & (autoc[1:-1] >= autoc[2:])) + 1
    if not len(peaks):
        return np.nan
    good = peaks[autoc[peaks] >= max(0.35, 0.85 * autoc[peaks].max())]
    if not len(good):
        return np.nan
    k = good[0]
    a, b, c = autoc[k - 1 : k + 2]
    lag = LAGS[k] + (a - c) / (2 * (a + c - 2 * b))
    return float(60 * HZ / lag)


def peak(x):
    y = (x - x.mean(axis=1, keepdims=True)) * np.hanning(x.shape[1])
    power = (np.abs(np.fft.rfft(y, n=NFFT, axis=1)) ** 2).sum(axis=0)
    a = int(np.ceil(NFFT / LAGS[-1]))
    b = int(np.floor(NFFT / LAGS[0])) + 1
    k = np.argmax(power[a:b]) + a
    return float(k * 60 * HZ / NFFT) if power[k] > 0 else np.nan


def agree(a, b):
    if np.isfinite(a) and np.isfinite(b) and abs(a - b) <= 0.05 * (a + b) / 2:
        return (a + b) / 2
    return np.nan


def estimate(table):
    marks = []
    for start in STARTS:
        ankles = block(table, start)
        if ankles is None:
            marks.append([np.nan, np.nan])
        else:
            marks.append([agree(f(ankles[0]), f(ankles[1])) for f in (rate, peak)])
    return [
        [agree(a, b), int(np.isfinite(a)) + int(np.isfinite(b))]
        for a, b in zip(*marks, strict=True)
    ]


def collect(folder):
    rows = []
    for i in range(1, 11):
        with d.raw.open_cache(folder, i) as z:
            for key in sorted(z.files):
                if not key.endswith("_motion"):
                    continue
                for code, table in segments(z[key]):
                    rows.append((i, code, estimate(table)))
    return rows


def qt(x):
    return np.quantile(x, [0.25, 0.5, 0.75]).tolist() if len(x) >= 5 else None


def compare(rows, idx):
    people = defaultdict(set)
    values = defaultdict(lambda: defaultdict(list))
    used = defaultdict(int)
    windows = defaultdict(int)
    counts = defaultdict(int)
    totals = {}
    cycling = defaultdict(list)
    for i, code, row in rows:
        counts[code] += 1
        people[code].add(i)
        v, n = row[idx]
        windows[code] += n
        if code in RPM:
            cycling[RPM[code]].append((i, v))
        if np.isfinite(v):
            values[code][i].append(float(v) if code in RPM else float(2 * v))
            used[code] += 1
    med = {}
    for k in d.CODES:
        group = {i: float(np.mean(q)) for i, q in values[k].items()}
        med[k] = group
        totals[str(k)] = {
            "stages": counts[k],
            "people": len(people[k]),
            "concordantWindows": windows[k],
            "accepted": used[k],
            "contributors": len(group),
            "quartiles": qt(list(group.values())),
        }
    order = {}
    for codes in [*ORDER, (3, 11)]:
        label = "-".join(map(str, codes))
        full = sorted(set.intersection(*(set(med[k]) for k in codes)))
        complete = np.array([[med[k][i] for k in codes] for i in full])
        available = set.union(*(people[k] for k in codes))
        out = {
            "paired": len(full),
            "missing": 10 - len(full),
            "recordedPeople": len(available),
        }
        if len(full) >= 5:
            diff = np.diff(complete, axis=1)
            out.update(
                increasing=int((diff > 0).all(axis=1).sum()),
                differenceQuartiles=qt(complete[:, -1] - complete[:, 0]),
                absoluteQuartiles=qt(abs(complete[:, -1] - complete[:, 0])),
            )
        order[label] = out

    def score(pairs):
        wins = defaultdict(list)
        errors = []
        for target, arr in pairs:
            for who, v in arr:
                wins[who].append(
                    int(np.isfinite(v) and abs(v - target) <= 0.05 * target)
                )
                if np.isfinite(v):
                    errors.append(abs(v - target))
        n = sum(len(a) for a in wins.values())
        ok = sum(sum(a) for a in wins.values())
        return {
            "n": n,
            "people": len(wins),
            "passed": ok,
            "accepted": len(errors),
            "fraction": ok / n if n else None,
            "participantQuartiles": qt([np.mean(a) for a in wins.values()]),
            "acceptedMAE": float(np.mean(errors)) if len(errors) >= 5 else None,
        }

    results = {str(k): score([(k, p)]) for k, p in cycling.items()}
    results["all"] = score(cycling.items())
    return {
        "cycling": results,
        "codes": totals,
        "ordering": order,
        "agrees": (results["all"]["fraction"] or 0) >= 0.90,
    }


def summarize(rows):
    return {
        "plan": PLAN,
        "source": d.raw.DOI,
        "stages": len(rows),
        "people": len({i for i, k, v in rows}),
        "methods": {name: compare(rows, k) for k, name in enumerate(METHODS)},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    options = parser.add_mutually_exclusive_group(required=True)
    options.add_argument("--write", action="store_true")
    options.add_argument("--check", action="store_true")
    args = parser.parse_args()
    results = summarize(collect(args.folder))
    report.confirm(RESULT, report.encode(results), args.write)
    for k, res in results["methods"].items():
        print(k, res["cycling"]["all"], res["agrees"])
