"""Compare the cue readout across channels and adjusted outcomes.

See RHYTHM_MOTION_PROTOCOL.md. Raw test motion is used for constructing
targets only. The predictions are frozen before the motion adjustment.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import rhythm_drift as drift
else:
    import rhythm_drift as drift


data = drift.data
study = drift.study
PROTOCOL = "5fb4f4995e423916be2e3b173305ce31c6e115d7"
OUT = Path(__file__).with_name("rhythm_motion_results.json")
CHANNELS = ("belt", "gyro", "x", "y", "z", "norm")
ADJUSTMENTS = ("all", "gyro")
OFFSETS = (-100, -40, 0, 40, 100)
END = 2400
GRID = 10 * drift.ORIGINS[:, None] + np.arange(0, 241, 5)
EARLY = np.arange(601, 1151)


@dataclass(frozen=True)
class Targets:
    levels: np.ndarray
    residual: np.ndarray
    shifts: np.ndarray


def bins(x, stride, indices, offset=0):
    """Right closed. The index unit is 100 ms, offsets are raw samples."""
    rows = np.asarray(indices)[..., None] * stride + offset + np.arange(1 - stride, 1)
    if np.min(rows) < 1 or np.max(rows) >= len(x):
        raise ValueError("Incomplete target bins")
    result = x[rows].mean(axis=indices.ndim)
    if not np.all(np.isfinite(result)):
        raise ValueError("Nonfinite samples")
    return result


def standard(values, history, axis):
    sd = history.std(axis=axis, keepdims=True)
    avg = history.mean(axis=axis, keepdims=True)
    if (sd <= 0).any() or not np.isfinite(sd + avg).all():
        raise ValueError("Constant or missing channel")
    return (values - avg) / sd


def ridge(x, y, w, penalty):
    if not (np.isfinite(x).all() and np.isfinite(y).all() and np.isfinite(w).all()):
        raise ValueError("Missing observations")
    np.testing.assert_allclose(w.sum(), 1.0, atol=1e-12, rtol=0)
    matrix = x.T * w
    result = np.linalg.solve(matrix @ x + penalty * np.eye(x.shape[1]), matrix @ y)
    np.testing.assert_allclose(
        matrix @ (y - x @ result), penalty * result, rtol=0, atol=1e-11
    )
    return result


def adjust(series, count):
    """Map early motion to simultaneous belt. These residuals are outcomes."""
    periods = np.arange(5, len(series))
    m = series[periods[:, None] - np.arange(5), 1 : 1 + count].reshape(len(periods), -1)
    early = EARLY - periods[0]
    x = standard(m, m[early], 0)
    belt = series[periods, 0]
    y = standard(belt, belt[early], 0)
    coef = ridge(x[early], y[early], np.full(len(early), 1 / len(early)), 0.1)
    error = (y - x @ coef) * belt[early].std()
    return coef, error[GRID - periods[0]]


def sensors(gyro, chest):
    t = np.arange(1, END + 1)
    norm = np.linalg.norm(chest[:, 1:], axis=1)
    raw = np.column_stack([chest, norm])
    b = bins(raw, 40, t)
    g = bins(gyro, 10, t)
    rows = np.full((1 + END, len(CHANNELS)), np.nan)
    rows[1:] = np.column_stack([b[:, 0], g, b[:, 1:]])
    return rows


def bout(gyro, chest):
    all_bins = sensors(gyro, chest)
    history = all_bins[(10 * drift.ORIGINS)[:, None] + np.arange(-299, 1)]
    levels = standard(all_bins[GRID], history, 1)
    residual = np.stack([adjust(all_bins, k)[1] for k in (5, 1)], axis=-1)
    residual /= history[:, :, 0].std(axis=1)[:, None, None]
    shifted_grid = GRID if len(chest) > 40 * END + max(OFFSETS) else GRID[:, :-1]
    shifted = np.stack(
        [bins(chest[:, 0], 40, shifted_grid, j) for j in OFFSETS], axis=-1
    )
    return levels, residual, shifted


def load(path, d):
    rows = [
        r for r in data.source.read_rows(path / "trials.csv") if r["role"] == "guided"
    ]
    if not (len(rows) == 84 and len(d.issue) == 420 and d.eligible.all()):
        raise ValueError("Protocol requires all 420 origins")
    parts = []
    for i, r in enumerate(rows):
        np.testing.assert_array_equal(d.issue[d.bout == i], drift.ORIGINS)
        np.testing.assert_array_equal(
            d.ratio[d.bout == i], float(r["strides_per_breath"])
        )
        gyro = data.read(path / r["locomotion_file"], (1,), 100)[:, 0]
        file = data.archive.included(path, r["respiration_file"], True)
        chest = data.read(file, (1, 2, 3, 4), 400)
        parts.append(bout(gyro, chest))
    length = min(x[-1].shape[1] for x in parts)
    full = np.concatenate([x[0] for x in parts])
    np.testing.assert_allclose(full[:, :, 0], d.values, rtol=0, atol=1e-11)
    return Targets(
        full,
        np.concatenate([x[1] for x in parts]),
        np.concatenate([x[2][:, :length] for x in parts]),
    )


def features(cue, rate):
    p = cue[:, None] * np.exp((-2j * np.pi * rate[:, None]) * drift.ENDS)
    change = np.diff(p, axis=1)
    z = (rate[:, None] - 0.35) / 0.2
    return np.stack(
        [change.real, change.imag, change.real * z, change.imag * z], axis=-1
    )


def coefficients(person, bout, x, y, train):
    n = x.shape[1]
    w = drift.weights(person[train], bout[train])
    w = np.repeat(w / np.unique(person[train]).size / n, n)
    return ridge(
        x[train].reshape(-1, x.shape[-1]), y[train].reshape(-1, y.shape[-1]), w, 0.001
    )


def predict(person, ratio, bout, x, y):
    out = np.full_like(y, np.nan)
    visits = np.zeros(len(person), int)
    for p in np.unique(person):
        for r in np.unique(ratio):
            take = (person == p) & (ratio == r)
            train = (person != p) & (ratio != r)
            if not take.any():
                continue
            coef = coefficients(person, bout, x, y, train)
            out[take] = x[take] @ coef
            visits[take] += 1
    np.testing.assert_array_equal(visits, 1)
    if not np.isfinite(out).all():
        raise ValueError("Incomplete predictions")
    return out


def average(person, bout, rows):
    w = drift.weights(person, bout)
    return np.stack([w[person == p] @ rows[person == p] for p in np.unique(person)])


def compare(a, b):
    info = study.contrast(a - b)
    info["improved"] = int(np.sum(a > b))
    return info


def describe(d, out, matched, current, include):
    p = d.person[include]
    b = d.bout[include]
    if len(np.unique(p)) != 14:
        raise ValueError("Expected all participants")

    def avg(x):
        return average(p, b, x[include].mean(axis=1))

    def accuracy(reference, forecast):
        return avg(drift.clock.agreement(reference, forecast))

    actual = np.diff(out.levels, axis=1)
    observed = actual[:, :, 0]
    correct = accuracy(actual, matched)
    error = avg(abs(actual - matched))
    null = avg(abs(actual))
    motion_best = correct[:, 1:].max(axis=1)
    primary = compare(correct[:, 0], motion_best)
    channels = {}
    for i, key in enumerate(CHANNELS):
        item = {
            "agreement": correct[:, i].mean(),
            "mae": error[:, i].mean(),
            "mae_zero": null[:, i].mean(),
            "ties": int(np.count_nonzero(actual[include, :, i] == 0)),
        }
        if i:
            item["belt_minus_sensor"] = compare(correct[:, 0], correct[:, i])
        channels[key] = item
    residual = np.diff(out.residual, axis=1)
    details = {}
    for i, key in enumerate(ADJUSTMENTS):
        y = residual[:, :, i]
        sd_ratio = y.std(axis=1) / observed.std(axis=1)
        a = {"sd_ratio": average(p, b, sd_ratio[include]).mean()}
        for kind, output in (("current", current), ("matched", matched[:, :, 0])):
            raw = accuracy(observed, output)
            adjusted = accuracy(y, output)
            a[kind] = {
                "raw": raw.mean(),
                "adjusted": adjusted.mean(),
                "adjusted_minus_raw": compare(adjusted, raw),
            }
        details[key] = a
    shifts = {}
    offsets = np.diff(out.shifts, axis=1)
    size = offsets.shape[1]
    for kind, output in (("current", current), ("matched", matched[:, :, 0])):
        shifted = accuracy(offsets, output[:, :size, None])
        shifts[kind] = {
            str(round(1000 * s / 400)): {
                "agreement": shifted[:, j].mean(),
                "minus_zero": compare(shifted[:, j], shifted[:, OFFSETS.index(0)]),
            }
            for j, s in enumerate(OFFSETS)
        }
    return {
        "sequences": int(np.sum(include)),
        "participants": len(np.unique(p)),
        "increments": int(np.sum(include) * 48),
        "offset_increments": int(np.sum(include) * size),
        "sensors": channels,
        "motion_best": motion_best.mean(),
        "primary": primary,
        "adjustment": details,
        "offset_ms": shifts,
    }


def evaluate(path):
    short, d = drift.load(path)
    if np.unique(d.person).size != 14 or np.unique(d.ratio).size != 6:
        raise ValueError("Unbalanced cohort")
    forecasts, _ = drift.forecast(short, d)
    current = forecasts["current"][2]
    x = features(d.cue[:, 0], d.rate[:, 0])
    outcomes = load(path, d)
    matched = predict(d.person, d.ratio, d.bout, x, np.diff(outcomes.levels, axis=1))
    all_people = describe(d, outcomes, matched, current, d.eligible)
    raw = all_people["adjustment"]["all"]["current"]["raw"]
    expected = json.loads(drift.OUT.read_text())["all"]["blocks"]["0-24"]["direction"][
        "means"
    ]["current"]
    np.testing.assert_allclose(raw, expected, atol=5.1e-9, rtol=0)
    offsets = all_people["offset_ms"]["current"]
    if all_people["offset_increments"] == 20160:
        np.testing.assert_allclose(raw, offsets["0"]["agreement"], rtol=0, atol=1e-12)
    return study.rounded(
        {
            "protocol": PROTOCOL,
            "source": data.source.EXPECTED,
            "belt": data.EXPECTED_BELT,
            "credit": "Molina Arias et al., AGH v1, doi:10.58032/AGH/D5WLM0, CC BY 4.0. Derived group summaries of movement and chest signals.",
            "units": {
                "direction": "fraction",
                "mae": "prior 30 s level SD",
                "offset_ms": "ms added to target time only",
            },
            "all": all_people,
            "by_steps": {
                str(round(2 * r)): describe(d, outcomes, matched, current, d.ratio == r)
                for r in np.unique(d.ratio)
            },
        }
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    results = evaluate(args.folder)
    raw = (
        json.dumps(
            results, ensure_ascii=False, indent=2, sort_keys=True, allow_nan=False
        )
        + "\n"
    )
    if args.check:
        if raw != OUT.read_text():
            raise ValueError("Recheck movement comparison")
    else:
        OUT.write_text(raw)
    print("Belt minus strongest of five", results["all"]["primary"])
