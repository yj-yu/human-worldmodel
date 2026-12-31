"""Check the contradictory stairmill condition labels using ankle motion only."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import effort_archive as raw
    from . import stairs_motion as motion
else:
    import effort_archive as raw
    import stairs_motion as motion

RESULT = motion.HERE / "stairs_cadence.json"
CODES = (19, 20, 21)
FREQ = 128
NFFT = 131072
SPAN = 120 * FREQ
STARTS = (60, 210)


def window(x, code, start):
    """Select by timestamp. The time scale drifts about two samples in six minutes."""
    if x.ndim != 2 or x.shape[0] != 14:
        raise ValueError("Expected four acceleration triads")
    t, c = x[:2]
    where = np.flatnonzero(c == code)
    if not len(where) or np.any(np.diff(where) != 1):
        return None
    time = t[where] - t[where[0]]
    if not np.isfinite(time).all() or not np.allclose(
        FREQ * np.diff(time), 1, rtol=0.001
    ):
        return None
    if time[-1] + 1 / FREQ + 1e-7 < start + 120:
        return None
    a, b = np.searchsorted(time, [start, start + 120])
    if abs(int(b - a) - SPAN) > 1:
        return None
    a = x[8:14, where[0] + a : where[0] + b].reshape(2, 3, -1)
    if not np.isfinite(a).all():
        return None
    return np.linalg.norm(a, axis=1)


def peak(x):
    p = np.abs(np.fft.rfft((x - x.mean()) * np.hanning(len(x)), n=NFFT)) ** 2
    ok = np.flatnonzero(
        (np.arange(len(p)) >= 0.14 * NFFT / FREQ) & (np.arange(len(p)) <= NFFT / FREQ)
    )
    ix = ok[np.argmax(p[ok])]
    return float(ix * (FREQ * 120 / NFFT)) if p[ix] > 0 else np.nan


def repetition(x, cadence):
    # An independent diagnostic in time. A coherent one-leg signal should
    # repeat at the stride period. Check both neighbors to expose harmonics.
    out = []
    for factor in (0.5, 1, 2):
        lag = round(factor * 120 * FREQ / cadence)
        a = x[:-lag] - x[:-lag].mean()
        b = x[lag:] - x[lag:].mean()
        scale = np.sqrt((a @ a) * (b @ b))
        out.append(float((a @ b) / scale) if scale > 0 else np.nan)
    return out


def cadence(x, code):
    candidates = []
    diagnostic = []
    for offset in STARTS:
        part = window(x, code, offset)
        if part is None:
            continue
        rate = peak(part[0] - part[1])
        if not np.isfinite(rate):
            continue
        candidates.append(rate)
        for ankle in part:
            diagnostic.append([peak(ankle) / rate, *repetition(ankle, rate)])
    usable = len(candidates) == 2 and abs(
        candidates[1] - candidates[0]
    ) <= 0.05 * np.mean(candidates)
    return (
        float(np.mean(candidates)) if usable else np.nan,
        len(candidates),
        diagnostic,
    )


def summarize(rows):
    if len(rows) != 9:
        raise ValueError("Expected nine stairmill records")
    rates = np.array([[v for v, _, _ in row] for row in rows])
    checked = rates[np.isfinite(rates).all(axis=1)]
    useful = int(np.all(np.diff(checked, axis=1) > 0, axis=1).sum())
    all_diag = np.array([d for row in rows for _, _, items in row for d in items])
    result = {
        "plan": motion.PLAN,
        "source": raw.DOI,
        "people": len(rows),
        "codes": list(CODES),
        "windowSeconds": 120,
        "onsets": list(STARTS),
        "fftLength": NFFT,
        "windows": sum(n for row in rows for _, n, _ in row),
        "usableByCode": np.isfinite(rates).sum(axis=0).tolist(),
        "complete": len(checked),
        "strictlyIncreasing": useful,
        "supportsOrder": False,
    }
    if len(checked) >= 5:
        q = np.quantile(checked / checked[:, 0:1], [0.25, 0.5, 0.75], axis=0)
        result.update(
            cadenceQuartiles=np.quantile(checked, [0.25, 0.5, 0.75], axis=0).tolist(),
            ratioQuartiles=q.tolist(),
            supportsOrder=useful >= 8
            and bool(np.all(np.abs(q[1, 1:] / [1.25, 1.5] - 1) <= 0.1)),
        )
    if len(all_diag) > 0:
        complete = all_diag[np.isfinite(all_diag).all(axis=1)]
        if len(complete) >= 20:
            result["ankles"] = {
                "n": len(complete),
                "peakAgrees": int((np.abs(complete[:, 0] - 1) <= 0.05).sum()),
                "peakIsDouble": int((np.abs(complete[:, 0] - 2) <= 0.1).sum()),
                "medianAutocorrelation": np.median(complete[:, 1:], axis=0).tolist(),
                "fullExceedsHalf": int(np.sum(complete[:, 2] > complete[:, 1])),
                "fullExceedsDouble": int(np.sum(complete[:, 2] > complete[:, 3])),
            }
    return result


def axis_peak(acceleration, multiple=1):
    """Secondary diagnostic. Sum powers in sensor coordinates before selecting a peak."""
    if acceleration.shape[0] != 3 or not np.isfinite(acceleration).all():
        return np.nan
    x = acceleration - acceleration.mean(axis=1, keepdims=True)
    p = np.square(np.abs(np.fft.rfft(x * np.hanning(x.shape[1]), n=NFFT, axis=1))).sum(
        axis=0
    )
    freq = np.fft.rfftfreq(NFFT, 1 / FREQ)
    allowed = (freq >= multiple * 0.14) & (freq <= multiple * 1)
    k = np.argmax(p * allowed)
    return float(freq[k] * 120 / multiple) if p[k] > 0 else np.nan


def axes(x, code):
    t = x[0]
    at = np.flatnonzero(x[1] == code)
    rel = t[at] - t[at[0]]
    rows = []
    for start in STARTS:
        if window(x, code, start) is None:
            raise ValueError("Missing window for secondary comparison")
        z = x[2:, at[(rel >= start) & (rel < start + 120)]].reshape(4, 3, -1)
        waist, chest, l, r = z
        rows.append(
            [axis_peak(l), axis_peak(r), axis_peak(chest, 2), axis_peak(waist, 2)]
        )
    return np.array(rows)


def diagnostics(entries):
    # [person, code, window, sensor]. Torso three-axis powers are examined after seeing that the primary norm difference failed.
    a = np.array(entries)
    if a.shape != (9, 3, 2, 4) or not np.isfinite(a).all():
        raise ValueError("Incomplete axes")
    bodies = a[..., :2].mean(axis=3)
    full = bodies.mean(axis=2)
    change = np.abs(np.diff(bodies, axis=2)[..., 0]) / full
    ratios = full / full[:, :1]
    same = np.abs(a[..., 0] - a[..., 1]) / bodies <= 0.05
    upper = np.abs(a[..., 2:] - bodies[..., None]) / bodies[..., None]
    same_segments = (change <= 0.05) & same.all(axis=2)
    return {
        "n": len(a),
        "cadenceQuartiles": np.quantile(full, [0.25, 0.5, 0.75], axis=0).tolist(),
        "ratioQuartiles": np.quantile(ratios, [0.25, 0.5, 0.75], axis=0).tolist(),
        "agreeBothAnkles": int(same.sum()),
        "consistentWindows": int((change <= 0.05).sum()),
        "completeConsistent": int(same_segments.all(axis=1).sum()),
        "increasingInFullSample": int((np.diff(full, axis=1) > 0).all(axis=1).sum()),
        "chestAxesMatch": int((upper[..., 0] <= 0.05).sum()),
        "waistAxesMatch": int((upper[..., 1] <= 0.05).sum()),
    }


def run(folder):
    rows = []
    secondary = []
    for i in range(2, 11):
        with raw.open_cache(folder, i) as z:
            x = z["Stairs_motion"]
            rows.append([cadence(x, k) for k in CODES])
            secondary.append([axes(x, k) for k in CODES])
    return {**summarize(rows), "exploratory": diagnostics(secondary)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    report = motion.encode(run(args.folder))
    motion.confirm(RESULT, report, args.write)
    print(report)
