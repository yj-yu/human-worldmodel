"""Score the frozen 75 g oral-source and plasma predictions on external groups."""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import math
from pathlib import Path
from statistics import fmean

if __package__:
    from . import appearance_kernel as kernel
else:
    import appearance_kernel as kernel

HERE = Path(__file__).resolve().parent
POINTS = HERE / "appearance_points.json"
POINT_LOCK = "e506b8748e55d8d3c041f4da4f1ed99096f7686db8840678657f45aa7955b33a"
PATH_LOCK = "e11ac354d9a26b6c0e8e85247c0b173cf117aa28172744d769cf1f0a2f86ab4b"
RATE = "rate"
PLASMA = "glucose"
FACTOR = 18.0182
GROUPS = {"nichol": ("normal", "obesity"), "eelderink": ("low", "high")}


def inputs():
    raw = POINTS.read_bytes()
    if hashlib.sha256(raw).hexdigest() != POINT_LOCK:
        raise ValueError("External readings differ from the lock")
    spec = kernel.lock()
    if spec != json.loads(kernel.OUT.read_text()) or spec["minute_paths_sha256"] != PATH_LOCK:
        raise ValueError("Predictions differ from the pre-reading lock")
    return json.loads(raw)["curves"], kernel.predict(kernel.training(), spec)


def weights(times):
    """Trapezoid weights in minutes on an irregular 0 to 120 min grid."""
    if (
        times[0] != 0
        or times[-1] != 120
        or len(times) < 6
        or times[1] > 30
        or any(y <= x for x, y in zip(times, times[1:]))
    ):
        raise ValueError("Incomplete or unordered study window")
    return [
        (hi_end - low_end) / 2 for low_end, hi_end in zip([0] + times[:-1], times[1:] + [120], strict=True)
    ]


def weighted(y, w):
    return [a * b for a, b in zip(y, w, strict=True)]


def shares(y, w):
    m = weighted(y, w)
    den = math.fsum(m)
    if den <= 0 or not all(math.isfinite(v) and v >= 0 for v in m):
        raise ValueError("Need nonnegative rates with a positive integral")
    return [v / den for v in m]


def share_bounds(lo, hi, w):
    """Bound each normalised rate bin, allowing the other bins to move against it."""
    a, b = weighted(lo, w), weighted(hi, w)
    if (
        any(low_end > hi_end or low_end < 0 for low_end, hi_end in zip(a, b, strict=True))
        or math.fsum(b) <= 0
    ):
        raise ValueError("Invalid appearance bounds")
    lower, upper = math.fsum(a), math.fsum(b)
    return [
        (
            low_end / (low_end + upper - hi_end) if low_end else 0.0,
            hi_end / (hi_end + lower - low_end) if hi_end else 0.0,
        )
        for low_end, hi_end in zip(a, b, strict=True)
    ]


def changes(y):
    return [(z - y[0]) * FACTOR for z in y]


def change_bounds(lo, hi):
    # Each later value is compared with the same pre-drink concentration.
    # Treating the baseline shifts independently gives a conservative enclosure.
    return [(0.0, 0.0)] + [
        ((low_end - hi[0]) * FACTOR, (hi_end - lo[0]) * FACTOR)
        for low_end, hi_end in zip(lo[1:], hi[1:], strict=True)
    ]


def perturb(points, outcome):
    y = [p[4] for p in points]
    tol = 0.02 * max(y) if outcome == RATE else 0.1
    lo = [min(x - tol, p[5]) for x, p in zip(y, points, strict=True)]
    hi = [max(x + tol, p[6]) for x, p in zip(y, points, strict=True)]
    if outcome == RATE:
        if y[0] != 0 or min(y) < 0:
            raise ValueError("Review time zero or list clipped rates before analysis")
        lo = [0.0] + [max(0, x) for x in lo[1:]]
        hi[0] = 0.0
    return y, lo, hi


def loss(y, predicted, factors):
    return math.fsum(abs(v - q) * a for v, q, a in zip(y, predicted, factors, strict=True))


def contrast_bounds(bounds, joint, plasma, factors):
    """The difference of two absolute losses is monotone on each coordinate."""
    left, right = [], []
    for (low_end, hi_end), j, g, a in zip(bounds, joint, plasma, factors, strict=True):
        one, two = [a * (abs(v - j) - abs(v - g)) for v in (low_end, hi_end)]
        left.append(min(one, two))
        right.append(max(one, two))
    return [math.fsum(left), math.fsum(right)]


def trace(source, outcome, paths):
    points = source["points"]
    times = [p[0] for p in points]
    w = weights(times)
    rate = outcome == RATE
    y, lo, hi = perturb(points, outcome)
    if rate:
        observed = shares(y, w)
        ranges = share_bounds(lo, hi, w)
        factors = [0.5] * len(times)
    else:
        if source["unit"] != "mmol/L":
            raise ValueError("Check plasma units")
        observed = changes(y)
        ranges = change_bounds(lo, hi)
        factors = [v / 120 for v in w]

    def peak(a):
        return times[a.index(max(a))]

    predictions = {}
    peaks = {"observed": peak(y)}
    for model, path in paths.items():
        if outcome not in path:
            continue
        values = [path[outcome][t] for t in times]
        predictions[model] = shares(values, w) if rate else values
        peaks[model] = peak(values)
    errors = {name: loss(observed, p, factors) for name, p in predictions.items()}
    limits = contrast_bounds(ranges, predictions["joint"], predictions["glucose"], factors)
    return dict(
        errors=errors,
        delta=errors["joint"] - errors["glucose"],
        bounds=limits,
        peaks=peaks,
        times=times,
        weights=w,
        raw=y,
        low=lo,
        high=hi,
        values=observed,
        intervals=ranges,
        unit=source["unit"],
        predictions=predictions,
    )


def mean(rows):
    errors = {model: fmean(row["errors"][model] for row in rows) for model in rows[0]["errors"]}
    return dict(
        errors=errors,
        delta=fmean(row["delta"] for row in rows),
        bounds=[fmean(row["bounds"][j] for row in rows) for j in (0, 1)],
    )


def evaluate(curves, paths):
    result = {}
    for outcome in (RATE, PLASMA):
        rows = {key: trace(c[outcome], outcome, paths) for key, c in curves.items()}
        for study, keys in GROUPS.items():
            rows[study] = mean([rows[k] for k in keys])
        rows["overall"] = mean([rows[k] for k in GROUPS])
        result[outcome] = rows
    return result


def scores(result):
    return {
        outcome: {
            group: {k: v for k, v in row.items() if k in ("errors", "peaks", "delta", "bounds")}
            for group, row in rows.items()
        }
        for outcome, rows in result.items()
    }


def report(result):
    for outcome, rows in result.items():
        print(outcome, " · ", ", ".join(rows["overall"]["errors"]))
        for key, row in rows.items():
            errors = " ".join(f"{n:.5f}" for n in row["errors"].values())
            limits = ", ".join(f"{n:+.5f}" for n in row["bounds"])
            print(f"{key:11} {errors}  Δ {row['delta']:+.5f} [{limits}]")


def rounded(x):
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    if isinstance(x, (tuple, list)):
        return [rounded(v) for v in x]
    return round(x, 10) if isinstance(x, float) else x


def bundle(data, paths):
    """Pinned trajectories, native marker times, raw units and plotting ranges only."""
    out = {}
    for arm, group in data.items():
        g = out[arm] = dict(n=group["n"], study=group["study"])
        for k in (RATE, PLASMA):
            series = group[k]
            y, lo, hi = perturb(series["points"], k)
            g[k] = dict(unit=series["unit"], times=[p[0] for p in series["points"]], y=y, lo=lo, hi=hi)
    signals = {model: {k: path[k] for k in (RATE, PLASMA) if k in path} for model, path in paths.items()}
    return dict(curves=out, paths=signals)


def artifacts(data, paths, result):
    record = dict(points_sha256=POINT_LOCK, paths_sha256=PATH_LOCK, scores=scores(result))
    yield HERE / "appearance_results.json", json.dumps(rounded(record), indent=2, allow_nan=False) + "\n"
    payload = json.dumps(
        rounded(bundle(data, paths)), separators=(",", ":"), ensure_ascii=False, allow_nan=False
    )
    yield (
        kernel.ASSETS / "hwm_appearance_data.js",
        (
            "/* Generated with tools/evidence/appearance_transfer.py. See APPEARANCE_POINTS.md.\n"
            " * Nichol et al. doi:10.3390/nu12010029 and Eelderink et al. doi:10.1093/ajcn/nqz017\n"
            " * Digitised group means, CC BY 4.0. Predictions from Bath 608. */\n"
            "(globalThis.HWMStudio ||= {}).AppearanceData = Object.freeze(" + payload + ");\n"
        ),
    )


REFERENCES = {"nichol": "10.3390/nu12010029", "eelderink": "10.1093/ajcn/nqz017"}


def csv_file(columns, rows):
    buf = io.StringIO(newline="")
    writer = csv.writer(buf, lineterminator="\n")
    writer.writerow(columns.split())
    for row in rows:
        assert len(row) == len(columns.split())
        writer.writerow([round(v, 9) if isinstance(v, float) else v for v in row])
    return buf.getvalue()


def tables(data, paths, result):
    summary, points = [], []
    for outcome, groups in result.items():
        for group, r in groups.items():
            rate = outcome == RATE
            is_arm = group in data
            s = data[group]["study"] if is_arm else group
            n = data[group]["n"][outcome] if is_arm else None
            fig = data[group][outcome]["figure"] if is_arm else None
            info = (s, group, REFERENCES.get(s), fig, n, outcome)
            for model, error in r["errors"].items():
                comp = (r["delta"], *r["bounds"]) if model == "joint" else (None, None, None)
                summary.append(
                    (
                        *info,
                        model,
                        "TV" if rate else "MAE_mg_dL",
                        error,
                        r.get("peaks", {}).get("observed"),
                        r.get("peaks", {}).get(model),
                        *comp,
                    )
                )
                if not is_arm:
                    continue
                for i, t in enumerate(r["times"]):
                    points.append(
                        (
                            *info,
                            model,
                            t,
                            r["weights"][i],
                            r["unit"],
                            r["raw"][i],
                            r["low"][i],
                            r["high"][i],
                            "g/min" if rate else "delta_mg/dL",
                            paths[model][outcome][t],
                            "share" if rate else "delta_mg/dL",
                            r["values"][i],
                            *r["intervals"][i],
                            r["predictions"][model][i],
                            "10.15125/bath-00608",
                            "CC BY 4.0",
                        )
                    )
    prefix = "study group source_doi figure group_n outcome model "
    return {
        "appearance-scores.csv": csv_file(
            prefix + "metric error observed_peak_min predicted_peak_min "
            "joint_minus_glucose bound_lo bound_hi",
            summary,
        ),
        "appearance-samples.csv": csv_file(
            prefix + "minute trapezoid_min observed_unit observed observed_lo "
            "observed_hi model_unit model_value scored_unit observed_scored score_lo score_hi "
            "predicted_scored training_doi data_license",
            points,
        ),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    parser.add_argument("--export", type=Path, help="Save public group results and scored samples as CSV")
    args = parser.parse_args()
    data, paths = inputs()
    result = evaluate(data, paths)
    for path, text in artifacts(data, paths, result):
        if args.write:
            path.write_text(text, encoding="utf-8")
        elif args.check and text != path.read_text(encoding="utf-8"):
            raise SystemExit(f"Rebuild {path.name}")
    if args.export:
        args.export.mkdir(parents=True, exist_ok=True)
        for name, text in tables(data, paths, result).items():
            (args.export / name).write_text(text, encoding="utf-8", newline="")
    report(result)


if __name__ == "__main__":
    main()
