"""Held-out cyclist analysis and descriptive NIRS signals for the body view.

See MUSCLE_OXYGEN_PROTOCOL.md. Only aggregates are written. Openpyxl is
needed to read the public workbook, outside the app and the ordinary tests.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
REPORT = HERE / "muscle_oxygen.json"
ASSET = (
    HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_muscle_oxygen_data.js"
)
SHA = "531564ff51b1691bd2f91a81b35fb92affdaf593ba3da304cbd6dfaf34e6363b"
DOI = "10.17632/dhyns2xhpy.1"
SITES = ("VL", "BF", "GM", "TA")
TARGETS = np.arange(3, 8)
SEED = 261803
PENALTY = 20
DRAWS = 10000


def read(path: Path):
    with path.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != SHA:
            raise ValueError("Expected the version 1 cycling workbook")
    import openpyxl

    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    blood, signals = {}, defaultdict(list)
    try:
        it = book["Lactate"].iter_rows(values_only=True)
        assert next(it) == ("id", "step", "length", "watts_kg", "lactate")
        for person, stage, length, power, value in it:
            if not stage:
                continue
            assert (
                (person, stage) not in blood
                and length == 3
                and power == (stage + 1) / 2
            )
            blood[person, stage] = float(value)
        it = book["SmO2"].iter_rows(values_only=True)
        assert next(it)[:5] == ("TIME", "SmO2", "SmO2_2-sec", "ID", "MUSCLE")
        for clock, raw, _, person, site, _, power, label, _, _ in it:
            if clock is None:
                assert person is None
                continue
            stage = int(label)
            assert (
                power == (stage + 1) / 2 and site.endswith("_D") and site[:-2] in SITES
            )
            second = (
                3600 * clock.hour
                + 60 * clock.minute
                + clock.second
                + round(clock.microsecond / 1e6)
            )
            assert 0 <= raw <= 100
            signals[person, site[:-2], stage].append((second, raw))
    finally:
        book.close()
    assert all(np.isfinite(list(blood.values()))) and len(blood) == 185
    assert sum(map(len, signals.values())) == 69321
    return blood, align(signals)


def align(signals):
    """The loggers have different clocks. Do not pool their timestamps."""
    windows = {}
    for (person, site, k), rows in signals.items():
        start = min(t for t, _ in signals[person, site, 2]) + 180 * (k - 2)
        windows[person, site, k] = [(t - start, value) for t, value in rows]
    return windows


def mean_window(rows, start=108, duration=60):
    values = [value for t, value in rows if start <= t < start + duration]
    return np.mean(values) if len(values) >= duration * 0.4 else np.nan


@dataclass(frozen=True)
class Samples:
    person: np.ndarray
    stage: np.ndarray
    y: np.ndarray
    optical: np.ndarray
    blood: np.ndarray

    @property
    def people(self):
        return int(max(self.person)) + 1


def samples(blood, windows, start=108):
    rows = []
    for person, stage in sorted(blood):
        if stage not in TARGETS:
            continue
        k = stage - 1
        warm, previous, now = np.array(
            [
                [
                    mean_window(windows.get((person, site, j), ()), start)
                    for site in SITES
                ]
                for j in (1, k - 1, k)
            ]
        )
        optical = np.r_[now - warm, now - previous]
        b = blood.get((person, k), np.nan)
        prev = blood.get((person, k - 1), np.nan)
        if np.isfinite(np.r_[optical, b, prev]).all():
            rows.append((person, stage, blood[person, stage], optical, [b, b - prev]))
    ids, stages, y, optical, recent = map(np.asarray, zip(*rows))
    return Samples(np.unique(ids, return_inverse=True)[1], stages, y, optical, recent)


def centered_fit(train_x, train_y, stage, x, test_stage):
    """Train one intercept per power and a common regularized slope."""
    target = np.zeros(len(test_stage))
    xx, yy, query = train_x.copy(), train_y.copy(), x.copy()
    for s in np.unique(stage):
        mask, test = stage == s, test_stage == s
        avg = xx[mask].mean(axis=0)
        xx[mask] -= avg
        query[test] -= avg
        target[test] = yy[mask].mean()
        yy[mask] -= yy[mask].mean()
    if not set(test_stage).issubset(stage):
        raise ValueError("Missing training intensity")
    rms = np.sqrt(np.mean(xx**2, axis=0))
    rms[rms == 0] = 1
    xx /= rms
    beta = np.linalg.solve(xx.T @ xx + PENALTY * np.eye(xx.shape[1]), xx.T @ yy)
    return target + (query / rms) @ beta


def leave_one_out(d: Samples):
    b = d.blood[:, 0]
    features = {
        "vl": d.optical[:, [0, 4]],
        "pooled": d.optical.reshape(-1, 2, 4).mean(axis=2),
        "four": d.optical,
        "recent": d.blood,
        "both": np.c_[d.blood, d.optical],
    }
    out = {
        name: np.full(len(b), np.nan)
        for name in ("mean", "median", "increment", *features)
    }
    out["hold"] = b.copy()
    for j in range(d.people):
        test = d.person == j
        train = ~test
        for s in np.unique(d.stage[test]):
            given = train & (d.stage == s)
            wanted = test & (d.stage == s)
            y = d.y[given]
            out["mean"][wanted] = y.mean()
            out["median"][wanted] = np.median(y)
            out["increment"][wanted] = b[wanted] + np.mean(y - b[given])
        for key, x in features.items():
            out[key][test] = centered_fit(
                x[train], d.y[train], d.stage[train], x[test], d.stage[test]
            )
    assert all(np.isfinite(y).all() for y in out.values())
    return out


def refit_differences(d: Samples, draws):
    """Vectorized primary refits. Draws contains one row of counts per resample.

    Pre-compute participant contributions, then remove *all* multiplicity of
    each held-out cyclist. Subtract stage means in the cross products, and
    account for scaling via the diagonal penalty in original coordinates.
    """
    n = d.people
    i, s = d.person, np.unique(d.stage, return_inverse=True)[1]
    groups = np.eye(s.max() + 1)[s]
    membership = np.eye(n)[i]
    pooled = np.c_[d.optical, d.y]
    m = pooled.shape[1]
    xx = membership.T @ (pooled[:, :, None] * pooled[:, None, :]).reshape(len(i), -1)
    sums = membership.T @ (groups[:, :, None] * pooled[:, None, :]).reshape(len(i), -1)
    counts = membership.T @ groups
    keep = ~np.eye(n, dtype=bool)
    for offset in range(0, len(draws), 64):
        block = draws[offset : offset + 64]
        w = (block[:, None, :] * keep).reshape(-1, n)
        size = w @ counts
        total = (w @ sums).reshape(len(w), -1, m)
        means = total / np.maximum(1, size)[:, :, None]
        cross = (w @ xx).reshape(-1, m, m) - means.transpose(0, 2, 1) @ total
        gram = cross[:, :-1, :-1]
        diag = np.arange(m - 1)
        variance = gram[:, diag, diag] / np.maximum(1, size.sum(axis=1))[:, None]
        gram[:, diag, diag] += np.where(variance > 1e-12, PENALTY * variance, 1)
        slopes = np.linalg.solve(gram, cross[:, :-1, -1:]).reshape(-1, n, m - 1)
        centered = pooled - means.reshape(len(block), n, -1, m)[:, i, s]
        predicted = (centered[:, :, :-1] * slopes[:, i]).sum(axis=2)
        y = centered[:, :, -1]
        diff = np.abs(predicted - y) - np.abs(y)
        delta = (diff @ membership) / counts.sum(axis=1)
        delta = np.sum(delta * block, axis=1) / block.sum(axis=1)
        bad = size.reshape(len(block), n, -1)[:, i, s] == 0
        delta[np.any(bad & (block[:, i] > 0), axis=1)] = np.nan
        yield from delta


def interval(d, estimates):
    rng = np.random.default_rng(SEED)
    draws = np.array(
        [
            np.bincount(ids, minlength=d.people)
            for ids in rng.integers(d.people, size=(DRAWS, d.people))
        ]
    )
    check, *values = refit_differences(d, np.vstack([np.ones(d.people), draws]))
    assert np.isclose(
        check, (estimates["four"] - estimates["mean"]).mean(), atol=1e-10, rtol=0
    )
    return {
        "draws": DRAWS,
        "seed": SEED,
        "omitted": int(np.isnan(values).sum()),
        "percentiles95": np.nanpercentile(values, [2.5, 97.5]).round(6).tolist(),
    }


def evaluate(d: Samples, primary=False):
    out = leave_one_out(d)
    errors = {k: np.abs(y - d.y) for k, y in out.items()}
    per = {
        k: np.bincount(d.person, err) / np.bincount(d.person)
        for k, err in errors.items()
    }
    pairs = {}
    for key, against in [
        ("four", "mean"),
        ("four", "median"),
        ("four", "vl"),
        ("four", "pooled"),
        ("both", "recent"),
    ]:
        delta = per[key] - per[against]
        pairs[f"{key}-{against}"] = {
            "delta_mae": round(float(delta.mean()), 6),
            "improved": int(np.sum(delta < -1e-10)),
            "worse": int(np.sum(delta > 1e-10)),
        }
    result = {
        "participants": d.people,
        "transitions": len(d.y),
        "mae": {k: round(float(v.mean()), 6) for k, v in per.items()},
        "pairs": pairs,
        "by_target_w_kg": [
            {
                "power": (int(stage) + 1) / 2,
                "participants": int(np.sum(d.stage == stage)),
                "mae": {
                    k: round(float(v[d.stage == stage].mean()), 6)
                    for k, v in errors.items()
                },
            }
            for stage in np.unique(d.stage)
        ],
    }
    if primary:
        result["four-mean_bootstrap"] = interval(d, per)
    return result


def distribution(values):
    finite = np.asarray(values)
    finite = finite[np.isfinite(finite)]
    if len(finite) < 10:
        raise ValueError("Undersized cell")
    return [*np.percentile(finite, [25, 50, 75]).round(3).tolist(), len(finite)]


def profiles(blood, windows):
    """Compute within-person changes *before* pooling. No unpaired subtraction."""

    def mean(site, person, k):
        return mean_window(windows.get((person, site, k), ()))

    all_steps = {
        j
        for j, k in blood
        if k == 7
        and all(
            (j, t) in blood
            and all(np.isfinite(mean_window(windows.get((j, r, t), ()))) for r in SITES)
            for t in range(1, 8)
        )
    }
    curves = []
    for fixed in (False, True):
        group = []
        for step in range(1, 8):
            keys = sorted(
                j for j, k in blood if k == step and (not fixed or j in all_steps)
            )
            sites = []
            for site in SITES:
                warm = np.array([mean(site, j, 1) for j in keys])
                now = np.array([mean(site, j, step) for j in keys])
                trace = []
                for start in range(0, 180, 30):
                    values = [
                        mean_window(windows.get((j, site, step), ()), start, 30)
                        for j in keys
                    ]
                    trace.append(distribution(values - warm))
                sites.append(
                    {
                        "level": distribution(now),
                        "delta": distribution(now - warm),
                        "trace": trace,
                    }
                )
            group.append(
                {
                    "power": (step + 1) / 2,
                    "lactate": distribution([blood[j, step] for j in keys]),
                    "sites": sites,
                }
            )
        curves.append(group)
    return curves


def contrast(blood, windows):
    """Exploratory paired contrast at 2.5 W/kg after seeing the medians."""
    rows = []
    for j, k in sorted(blood):
        if k == 4:
            rows.append(
                [
                    mean_window(windows[j, r, k]) - mean_window(windows[j, r, 1])
                    for r in ("VL", "GM")
                ]
            )
    thigh, calf = np.array(rows).T
    return {
        "calf_minus_thigh": distribution(calf - thigh),
        "thigh_negative_calf_positive": int(np.sum((thigh < 0) & (calf > 0))),
    }


def verify_or_write(path, content, write):
    if write:
        path.write_text(content, encoding="utf-8")
    elif path.read_text(encoding="utf-8") != content:
        raise ValueError(f"Stale {path.name}")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("workbook", type=Path)
    p.add_argument("--write", action="store_true", help="Replace tracked aggregates")
    args = p.parse_args()
    raw = read(args.workbook)
    study = {
        "data": DOI,
        "sha256": SHA,
        "nirs_rows": sum(map(len, raw[1].values())),
        "blood_stages": len(raw[0]),
        "eligible": sum(k in TARGETS for _, k in raw[0]),
        "primary": evaluate(samples(*raw), True),
        "earlier": evaluate(samples(*raw, 48)),
        "exploratory_2.5_w_kg": contrast(*raw),
    }
    data = {"source": DOI, "sites": SITES, "cohorts": profiles(*raw)}
    verify_or_write(
        REPORT, json.dumps(study, indent=2, allow_nan=False) + "\n", args.write
    )
    js = """/* Cycling, aggregate quartiles. Sendra-Perez et al., 2023, CC BY 4.0.
 * https://doi.org/10.17632/dhyns2xhpy.1 • tools/evidence/muscle_oxygen.py
 * Each summary contains Q1, median, Q3 and number of participants.
 */
globalThis.HWMStudio.MuscleOxygenData="""
    verify_or_write(
        ASSET,
        js + json.dumps(data, separators=(",", ":"), allow_nan=False) + ";\n",
        args.write,
    )
    print("Verified", study["eligible"], "cycling transitions and both cohort views")


if __name__ == "__main__":
    main()
