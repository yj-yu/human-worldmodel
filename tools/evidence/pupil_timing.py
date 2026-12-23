"""Exploratory alignment diagnostics. See PUPIL_TRANSFER.md for selection.

Input tables remain local. No pupil images, calendar dates, participant
keys, sample-level outcomes or fitted individual profiles are exported.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
from collections import Counter
from pathlib import Path

import numpy as np

if __package__:
    from . import pupil as p
    from . import pupil_alignment as align
else:
    import pupil as p
    import pupil_alignment as align

REPORT = Path(__file__).with_suffix(".json")
RECONSTRUCTED = "513e7aa2d6df5681f4d9d0a7377be671a4b1adf342b34520de223e859a8763b8"
REVISION = "9d60b21d3a5093466266d1a338c6cab88bfa2c2d"


def reconstruction(path, original):
    """Audit Spitschan's independently assembled table of the same cohort."""
    if hashlib.sha256(path.read_bytes()).hexdigest() != RECONSTRUCTED:
        raise ValueError("Check the public analysis revision and file hash")
    indexed = {(r[0], int(r[2])): r for r in original}
    if len(indexed) != len(original):
        raise ValueError("Repeated key")
    fields = (
        "participant_id",
        "experimental_phase",
        "sample_number",
        "age_years",
        "photopic_illuminance_lux",
        "m_edi_lux",
        "pupil_diameter_mm",
        "pupil_confidence",
        "photopic_illuminance_uncorrected_lux",
        "m_edi_uncorrected_lux",
    )
    compared = []
    raw = []
    with path.open(encoding="utf-8", newline="") as f:
        reader = csv.reader(f)
        header = next(reader)
        columns = [header.index(k) for k in fields]
        cohort = header.index("included_75")
        for row in reader:
            if row[cohort].lower() != "true":
                continue
            s = tuple(row[j] for j in columns)
            key = (s[0], int(s[2]))
            # The unlabelled phase is written as NA in one export and empty in the other.
            if key not in indexed or indexed[key][1] != (s[1] or "NA"):
                raise ValueError("Unexpected identifier or phase")
            match = indexed.pop(key)
            compared.append([[p.number(x) for x in r[3:8]] for r in [s, match]])
            # Original, uncorrected light with the same pupil and age.
            raw.append((*s[:4], *s[8:10], *s[6:8]))
    if indexed:
        raise ValueError("Unmatched samples")
    a, b = np.array(compared).transpose((1, 0, 2))
    changed = ~np.isclose(a, b, rtol=1e-8, atol=1e-9, equal_nan=True)
    return raw, {
        "rows": len(compared),
        "sha256": RECONSTRUCTED,
        "revision": REVISION,
        "different": dict(zip(fields[3:8], changed.sum(axis=0).tolist(), strict=True)),
    }


def segments(rows, keys, phase, bad):
    """Contiguous runs, with missing signals still occupying their original slots."""
    by = {key: {} for key in keys}
    for key, g, i, *values in rows:
        if key not in by or phase != g:
            continue
        idx = int(i)
        if idx in by[key]:
            raise ValueError("Repeated frame")
        sample = p.Image(g, idx, *(p.number(v) for v in values))
        by[key][idx] = [
            np.log10(sample.lux) if sample.exposed() else np.nan,
            -sample.size if sample.usable() else np.nan,
        ]
    blocks = []
    for key in keys:
        runs = []
        prev = None
        for idx, pair in sorted(by[key].items()):
            if prev is None or idx != prev + 1 or (key, idx) in bad:
                runs.append([])
            runs[-1].append(pair)
            prev = idx
        blocks.append([np.array(r) for r in runs])
    return blocks


def observations(runs, offsets, difference, common):
    """Pearson r(log E[t+offset], -diameter[t]) within one participant."""
    a, b = min(offsets), max(offsets)
    parts = []
    for seq in runs:
        signal = np.diff(seq, axis=0) if difference else seq
        if not len(signal):
            continue
        # No circular wrap-around. Invalid margins are missing at that lag.
        x = np.pad(signal[:, 0], (-a, b), constant_values=np.nan)
        windows = np.lib.stride_tricks.sliding_window_view(x, b - a + 1)
        parts.append(
            np.column_stack([signal[:, 1], windows[:, np.asarray(offsets) - a]])
        )
    counts = np.zeros(len(offsets), dtype=int)
    values = np.full(len(offsets), np.nan)
    if not parts:
        return values, counts
    sample = np.vstack(parts)
    if common:
        sample = sample[np.isfinite(sample).all(axis=1)]
    for j in range(len(offsets)):
        x, y = sample[:, j + 1], sample[:, 0]
        valid = np.isfinite(x + y)
        counts[j] = n = valid.sum()
        if n < 7:
            continue
        u, v = x[valid], y[valid]
        u = u - u.mean()
        v = v - v.mean()
        norm = np.linalg.norm(u) * np.linalg.norm(v)
        if norm > 1e-12:
            values[j] = np.clip((u @ v) / norm, -1, 1)
    return values, counts


def peaks(blocks, radius, common, difference):
    offsets = np.arange(-radius, radius + 1)
    corr, counts = map(
        np.array,
        zip(
            *(observations(runs, offsets, difference, common) for runs in blocks),
            strict=True,
        ),
    )
    valid = np.isfinite(corr)
    eligible = valid.all(axis=1) if common else valid.any(axis=1)
    corr = corr[eligible]
    counts = counts[eligible]
    # If a participant has tied maxima, report them separately.
    best = np.isclose(corr, np.nanmax(corr, axis=1)[:, None], atol=1e-12, rtol=0)
    unique = best.sum(axis=1) == 1
    votes = Counter(int(offsets[j]) for j in np.argmax(best[unique], axis=1))
    n = np.isfinite(corr).sum(axis=0)
    total = np.where(np.isfinite(corr), counts, 0).sum(axis=0)
    return {
        "people": len(corr),
        "ties": int((~unique).sum()),
        "peaks": {str(j): v for j, v in sorted(votes.items())},
        "by_light_offset": {
            str(j): {
                "mean_r": float(np.nanmean(corr[:, i])) if n[i] else None,
                "people": int(n[i]),
                "rows": int(total[i]),
            }
            for i, j in enumerate(offsets)
        },
    }


def paired_fit(training, testing):
    """Both candidate moments use the same eligible images and development rows."""
    summary = {
        "people": len(testing),
        "rows": sum(map(len, testing)),
        "development_people": len(training),
        "development_rows": sum(map(len, training)),
    }
    scores = {}
    for offset in (0, -4):

        def at(blocks, index=offset + 5):
            return [
                np.column_stack([v[:, index, :], v[:, index - 1, 2:]]) for v in blocks
            ]

        train = at(training)
        test = at(testing)
        for kind in ["static", "history"]:
            coef = p.fit(train, kind)
            errors = [p.predict(kind, coef, b) - b[:, 0] for b in test]
            name = f"{kind}_{offset}"
            scores[name] = v = np.array([np.mean(e**2) for e in errors])
            summary[name] = {
                "mse": float(v.mean()),
                "mae": float(np.mean([np.abs(e).mean() for e in errors])),
                "rmse": float(np.sqrt(v).mean()),
            }
    for offset in (0, -4):
        summary[f"history_gain_{offset}"] = p.paired(
            scores[f"history_{offset}"] - scores[f"static_{offset}"]
        )
    for kind in ("static", "history"):
        summary[f"shift_{kind}"] = p.paired(scores[f"{kind}_-4"] - scores[f"{kind}_0"])
    return summary


def lab_profile(blocks):
    """Within-run paired first differences, no pooling across people."""
    selected = [[v[:16] for v in runs if len(v) >= 16] for runs in blocks]

    def collect(delta):
        # Each cell holds matched finite light and pupil values, or
        # matched changes. Absolute levels need not share all participants.
        result = []
        for j in range(int(delta), 16):
            people = []
            n = 0
            for runs in selected:
                valid = []
                for v in runs:
                    value = v[j] - v[j - 1] if delta else v[j]
                    if np.isfinite(value).all():
                        valid.append(value)
                if valid:
                    people.append(np.mean(valid, axis=0))
                    n += len(valid)
            light, eye = np.mean(people, axis=0)
            result.append(
                {
                    "index": j,
                    "people": len(people),
                    "cells": n,
                    "log_lux": float(light),
                    "diameter_mm": float(-eye),
                }
            )
        return result

    return {
        "runs": sum(map(len, selected)),
        "levels": collect(False),
        "differences": collect(True),
    }


def contrast(rows, train, test, bad):
    train_match = align.windows(rows, train, "Field", bad, -5, 0)
    result = {}
    for phase in ("Field", "Lab"):
        cases = align.windows(rows, test, phase, bad, -5, 0)
        result[phase] = paired_fit(train_match, cases)
    return result


def analyse(path, alternative):
    rows, train, test = p.load(path)
    bad, _ = align.gaps(path)
    raw, meta = reconstruction(alternative, rows)
    result = {
        "original": p.DIGEST,
        "comparison": meta,
        "paired": contrast(rows, train, test, bad),
        "before_interpolation": contrast(raw, train, test, bad),
    }
    source = align.aligned(rows, train, "Field", bad, 6)
    for phase in ("Field", "Lab"):
        matched = align.aligned(rows, test, phase, bad, 6)
        runs = segments(rows, train + test, phase, bad)
        result[phase] = {"matched": align.compare(source, matched, 6)}
        for radius, common in ((14, False), (6, True)):
            key = "common" if common else "available"
            result[phase][key] = {
                kind: peaks(runs, radius, common, delta)
                for kind, delta in (("levels", False), ("changes", True))
            }
        if phase == "Lab":
            result[phase]["landmark"] = lab_profile(runs)
    return p.tidy(result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("analysis_csv", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = analyse(args.csv, args.analysis_csv)
    p.save(REPORT, result, args.check)
    print(result["comparison"])
    for phase in ("Field", "Lab"):
        print(phase, result["paired"][phase])
        for kind in ("available", "common"):
            for metric, stats in result[phase][kind].items():
                print(kind, metric, stats["people"], stats["peaks"])
