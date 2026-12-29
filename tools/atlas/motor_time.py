"""Compare movement-to-BOLD filters under the locked motor time plan.

The test outcomes are retrospective, with nuisance adjustment within each
scan. Model inputs are exclusively the cue columns and their past values.
"""

from __future__ import annotations
import argparse
import base64
from dataclasses import dataclass
import json
import math
from pathlib import Path
import zlib

import numpy as np

if __package__:
    from . import motor_time_io as io
else:
    import motor_time_io as io

N, TR = io.N, io.TR
METHODS = ("zero", "current", "fixed", "learned")
LAGS = 10
RIDGE = 10.0


@dataclass
class Visit:
    observed: np.ndarray
    sensitivity: np.ndarray
    keep: np.ndarray
    sizes: list[int]
    sites: np.ndarray


def adjust(raw, keep, nuisance):
    """Columns are averaged signals before scaling. Retain the original time axis."""
    if keep.dtype != bool or not keep.any() or len(raw) != len(keep) or nuisance.shape[0] != len(raw):
        raise ValueError("Invalid temporal support")
    y = raw[keep]
    if not np.isfinite(y).all() or np.any(np.mean(y, axis=0) <= 0):
        raise ValueError("Zero or invalid baseline")
    y = 100 * (y / y.mean(axis=0) - 1)
    x = np.column_stack([np.ones(len(raw)), nuisance])[keep]
    if len(x) <= x.shape[1]:
        raise ValueError("No residual degrees of freedom")
    out = np.full(raw.shape, np.nan)
    out[keep] = y - x @ np.linalg.lstsq(x, y, rcond=None)[0]
    return out


def summarize(curves, keep, cos, rigid, lengths, *, frames=N):
    if curves.shape != (frames, sum(lengths)) or len(lengths) != 4:
        raise ValueError("Expected four complete regional time series")
    valid = np.all(np.isfinite(curves), axis=0)
    cuts = np.cumsum(lengths)[:-1]
    sizes = [int(region.sum()) for region in np.split(valid, cuts)]
    if min(sizes) == 0:
        raise ValueError("A movement region has no valid samples")
    raw = np.column_stack(
        [part.mean(axis=1) for part in np.split(curves[:, valid], np.cumsum(sizes)[:-1], axis=1)]
    )
    nuisance = np.column_stack([cos, rigid])
    # The optional display field has its own per-site denominator. Never
    # substitute a mean of those percentages for the prespecified target.
    sites = np.full(curves.shape, np.nan)
    sites[:, valid] = adjust(curves[:, valid], keep, nuisance)
    return Visit(adjust(raw, keep, nuisance), adjust(raw, keep, cos), keep, sizes, sites)


def cohorts(folder, download=False):
    groups = io.regions()
    pins = io.hashes()
    visits = []
    for person in range(1, 11):
        pair = []
        for v in io.tr.VISITS:
            mask, src, extras = io.get_run(folder, person, v, pins, download)
            pair.append(
                summarize(io.extract(mask, src, groups), *io.confounds(extras), list(map(len, groups)))
            )
        visits.append(pair)
    return visits


def history(cues, n):
    """[time, lag, cue] without wrapping or shifting over censored frames."""
    past = np.zeros((len(cues), n, cues.shape[1]))
    for lag in range(min(n, len(cues))):
        past[lag:, lag] = cues[: len(cues) - lag]
    return past


def reference():
    t = np.arange(14) * TR

    def gamma(k):
        return t ** (k - 1) * np.exp(-t) / math.factorial(k - 1)

    response = gamma(6) - gamma(16) / 6
    return response / response.sum()


def inputs(cues, method):
    if method == "current":
        return cues.copy()
    if method == "fixed":
        h = reference()
        return np.einsum("tlc,l->tc", history(cues, len(h)), h)
    if method == "learned":
        return history(cues, LAGS).reshape(len(cues), -1)
    raise ValueError("Unrecognized model")


def fit(cues, method, training, target="observed"):
    x = inputs(cues, method)
    keep = np.concatenate([run.keep for run in training])
    y = np.vstack([getattr(run, target) for run in training])[keep]
    x = np.tile(x, (len(training), 1))[keep]
    x0 = x.mean(axis=0)
    y0 = y.mean(axis=0)
    x = x - x0
    if method == "learned":
        slopes = np.linalg.solve(x.T @ x + RIDGE * np.eye(x.shape[1]), x.T @ (y - y0))
    else:
        slopes = np.linalg.lstsq(x, y - y0, rcond=None)[0]
    return np.vstack([y0 - x0 @ slopes, slopes])


def predict(cues, method, beta):
    if method == "zero":
        return np.zeros((len(cues), 4))
    return beta[0] + inputs(cues, method) @ beta[1:]


def difference(y):
    return (y[..., 0] + y[..., 1] - y[..., 2] - y[..., 3]) * 0.5


def error(y, predicted):
    residual = y - predicted
    return float(np.sqrt(np.mean(residual**2)))


def quartiles(values):
    return [round(float(x), 6) for x in np.percentile(values, [25, 50, 75])]


def evaluate(data, cues, target="observed"):
    actual = [[], []]
    estimates = []
    for held, pair in enumerate(data):
        train = [runs[0] for i, runs in enumerate(data) if i != held]
        forecasts = [
            predict(cues, m, None if m == "zero" else fit(cues, m, train, target)) for m in METHODS
        ]
        estimates.append(difference(np.stack(forecasts)))
        for visit, run in enumerate(pair):
            actual[visit].append(difference(getattr(run, target)))
    output = []
    for runs in actual:
        by_method = {m: [] for m in METHODS}
        corr = {m: [] for m in METHODS}
        for all_pred, obs in zip(estimates, runs, strict=True):
            sel = np.isfinite(obs)
            y = obs[sel]
            for m, row in zip(METHODS, all_pred, strict=True):
                p = row[sel]
                by_method[m].append(error(y, p))
                if np.std(y) > 0 and np.std(p) > 0:
                    corr[m].append(float(np.corrcoef(y, p)[0, 1]))
        paired = {}
        for m in METHODS[:-1]:
            delta = np.array(by_method[m]) - by_method["learned"]
            paired[m] = {
                "difference": quartiles(delta),
                "improved": int((delta > 0).sum()),
                "tied": int((delta == 0).sum()),
            }
        output.append(
            {
                "rmse": {m: quartiles(v) for m, v in by_method.items()},
                "r": {m: quartiles(v) if v else None for m, v in corr.items()},
                "paired": paired,
            }
        )
    return output


def rounded(array, digits=5):
    a = np.round(array, digits)
    return np.where(np.isfinite(a), a, None).tolist()


def display(data):
    """Individual values never appear in the browser archive."""
    output = []
    for v in range(2):
        y = np.stack([pair[v].observed for pair in data])
        n = np.isfinite(y[:, :, 0]).sum(axis=0)
        rows = np.concatenate(
            [
                y,
                (y[:, :, 0:1] + y[:, :, 1:2]) / 2,
                (y[:, :, 2:3] + y[:, :, 3:4]) / 2,
                difference(y)[:, :, None],
            ],
            axis=-1,
        )
        # No summaries on frames with fewer than five contributing people.
        values = np.full((3, N, rows.shape[-1]), np.nan)
        show = n >= 5
        values[:, show] = np.nanpercentile(rows[:, show], [25, 50, 75], axis=0)
        output.append(
            {
                "people": n.tolist(),
                "median": rounded(values[1]),
                "q1": rounded(values[0, :, 6]),
                "q3": rounded(values[2, :, 6]),
            }
        )
    return output


def maps(data):
    """For the spatial display only. Quantize after within-person adjustment
    and per-visit, per-site medians. Never feed image codes back to a fit.
    """

    def encode(a):
        return base64.b64encode(zlib.compress(a.tobytes(), 9)).decode("ascii")

    output = []
    for v in range(2):
        all_sites = np.stack([pair[v].sites for pair in data])
        n = np.isfinite(all_sites).sum(axis=0)
        eligible = n >= 5
        z = np.nanmedian(all_sites[:, eligible], axis=0)
        levels = np.rint(z * 50)
        pixels = np.full(n.shape, -128, dtype=np.int8)
        pixels[eligible] = np.clip(levels, -127, 127).astype(np.int8)
        count = n.astype(np.uint8).ravel()
        output.append(
            {
                "samples": int(eligible.sum()),
                "clipped": int((np.abs(levels) > 127).sum()),
                "values": encode(pixels),
                "counts": encode(count[0::2] | (count[1::2] << 4)),
            }
        )
    return output


def describe(data, cues, fields):
    def per_visit(v):
        sizes = np.array([pair[v].sizes for pair in data])
        keep = np.array([pair[v].keep.sum() for pair in data])
        return {
            "included": int(keep.sum()),
            "perRun": [int(keep.min()), int(keep.max())],
            "sitesMin": sizes.min(axis=0).tolist(),
            "sitesMax": sizes.max(axis=0).tolist(),
            "siteFrames": fields[v]["samples"],
            "clipped": fields[v]["clipped"],
        }

    return {
        "dataset": "OpenNeuro ds000114",
        "derivative": "fMRIPrep 21.0.2 (source v1.0.1, identical task events in v1.0.2)",
        "sourceDOI": "10.18112/openneuro.ds000114.v1.0.1",
        "eventsSHA256": io.EVENTS,
        "space": "MNI152NLin2009cAsym res-2",
        "units": "Hand minus foot, percentage points of adjusted BOLD. Errors and differences are in percentage points.",
        "statistic": "Each triple represents the 25th, 50th and 75th percentiles across people. Paired differences are comparator minus learned.",
        "visits": list(io.tr.VISITS),
        "people": len(data),
        "frames": len(cues),
        "tr": TR,
        "cues": list(io.CUES),
        "regions": list(io.tr.ibc.TASKS[:4]),
        "sites": list(map(len, io.regions())),
        "penalty": RIDGE,
        "lagCount": LAGS,
        "quality": [per_visit(0), per_visit(1)],
        "adjusted": evaluate(data, cues),
        "withoutMotionRegressors": evaluate(data, cues, "sensitivity"),
    }


def pooled(cues, training):
    """Cross-products for a local exploratory refit, pooled over first visits."""
    keep = np.concatenate([run.keep for run in training])
    design = np.column_stack((np.ones(len(cues)), inputs(cues, "learned")))
    x = np.tile(design, (len(training), 1))[keep]
    y = np.vstack([run.observed for run in training])[keep]
    return {"gram": (x.T @ x).astype(int).tolist(), "cross": rounded(x.T @ y, 10)}


def artifacts(data, cues):
    def encode(obj):
        return json.dumps(obj, separators=(",", ":"), allow_nan=False)

    fields = maps(data)
    results = describe(data, cues, fields)
    training = [pair[0] for pair in data]
    weights = {m: rounded(fit(cues, m, training), 10) for m in METHODS[1:]}
    predictions = {m: rounded(difference(predict(cues, m, np.asarray(b))), 8) for m, b in weights.items()}
    model = {
        "summary": results,
        "training": pooled(cues, training),
        "weights": weights,
        "kernel": rounded(reference(), 12),
        "indicators": cues.astype(int).tolist(),
        "visits": display(data),
    }
    script = (
        "/* ds000114 visits. Generated group quantities only. See tools/atlas/MOTOR_TIME.md. */\n"
        f"globalThis.HWMStudio.MotorTimeData=Object.freeze({encode(model)});\n"
    )
    pixels = (
        "/* ds000114 display-only medians and counts. Generated with tools/atlas/motor_time.py. */\n"
        f"globalThis.HWMStudio.MotorTimePixels=Object.freeze({encode(fields)});\n"
    )
    return {
        io.HERE / "motor_time_results.json": json.dumps(results, indent=2, allow_nan=False) + "\n",
        io.HERE / "motor_time_check.json": encode(predictions) + "\n",
        io.ASSETS / "hwm_motor_time_data.js": script,
        io.ASSETS / "hwm_motor_time_pixels.js": pixels,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument(
        "--download", action="store_true", help="Fetch missing inputs (about 5 GB) and verify SHA-256."
    )
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = p.parse_args()
    cues = io.design(args.folder, args.download)
    data = cohorts(args.folder, args.download)
    for path, text in artifacts(data, cues).items():
        if args.check:
            if path.read_text(encoding="utf-8") != text:
                raise SystemExit("Stale result: " + path.name)
        else:
            path.write_text(text, encoding="utf-8")
        print(path.name, len(text.encode("utf-8")))


if __name__ == "__main__":
    main()
