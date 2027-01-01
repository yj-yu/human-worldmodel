"""Post hoc transfer diagnostics and exact learning curves for public plasma data.

No pairing across periods or imputation of missing study times. For analysis
scope see EXPOSURE_COHORT_RECALIBRATION_PLAN.md.
"""

from __future__ import annotations

import argparse
import csv
import json
from hashlib import sha256
from pathlib import Path
from statistics import mean

import numpy as np

from . import cohort_levels as original
from . import exposure_curated as studies
from . import exposure_recovery_inputs as recovery
from .exposure_train import simplify

PLAN = Path(__file__).with_name("EXPOSURE_COHORT_RECALIBRATION_PLAN.md")
OUT = Path(__file__).with_suffix(".json")
PRIMARY = "7e34204663e19ece4e7d186aa58966883fcb723f95550becb76e0ad199ce3a06"
LOCK = "8af635cc80f5b26b72b6759c67a5bea7adadcb9cf7a1831a2dabac53eb422a94"
PUBLICATIONS = {
    "Chen2020": ("chen_fast", "chen_fed"),
    "Li2020": ("li_fast", "li_fed"),
    "Macha2013d": ("vera0",),
    "Macha2014": ("shared",),
    "Seman2013": ("seman10", "seman25"),
}
HOURS = original.TARGETS
BENCHMARKS = ("scale6", "healthy6")
COUNTS = np.arange(1, 16)


def archive():
    saved = original.read()
    if (
        sha256(original.OUT.read_bytes()).hexdigest() != PRIMARY
        or sha256(PLAN.read_bytes()).hexdigest() != LOCK
        or saved["primary"]["passes"]
    ):
        raise ValueError("Unexpected exploratory protocol or primary result")
    return saved["primary"]


def fetch_means(curated, controls):
    """Download only the historical arm-mean TSVs after explicit opt-in."""
    keys = {k for group in PUBLICATIONS.values() for k in group} - {"shared"}
    keys.update(("rif0", "prob0"))
    base = {studies.FILES[k][0] + ".tsv" for k in keys if k in studies.FILES}
    extra = {
        recovery.ARMS[k].file(recovery.ARMS[k].plasma) + ".tsv"
        for k in keys
        if k in recovery.ARMS
    }
    if len(base) + len(extra) != len(keys):
        raise ValueError("Unknown historical reference")
    studies.fetch(curated, (q for q in studies.requests() if q[0] in base))
    studies.fetch(controls, (q for q in recovery.resources() if q[0] in extra))


def references(curated, other):
    """Only existing, hash-checked mean profiles in ng/mL at exact clocks."""

    def read(key):
        if key in studies.FILES:
            name, _ = studies.FILES[key]
            p = curated
            values = studies.read(curated, key)
        else:
            group = recovery.ARMS[key]
            name = group.file(group.plasma)
            p = other
            values = recovery.read(other, group, group.plasma, "concentration")
        with (p / (name + ".tsv")).open(encoding="utf-8") as stream:
            times = {float(r["time"]) for r in csv.DictReader(stream, delimiter="\t")}
        if not {6, 8, 12, 24} <= times or any(
            t not in times for t in HOURS if t in values
        ):
            raise ValueError("Expected exact sampling times")
        return values

    def curve(key):
        if key == "shared":
            a, b = read("rif0"), read("prob0")
            if a.keys() != b.keys():
                raise ValueError("Shared control schedule changed")
            return {t: (v + b[t]) * 0.5 for t, v in a.items()}
        return read(key)

    return {paper: [curve(k) for k in keys] for paper, keys in PUBLICATIONS.items()}


def study_shapes(records):
    """Average log concentration ratios in each publication."""
    return {
        paper: {
            t: mean(np.log(v[t] / v[6]) for v in series if t in v)
            for t in HOURS
            if any(t in v for v in series)
        }
        for paper, series in records.items()
    }


def transfer(figures, grid):
    shapes = study_shapes(figures)

    def typical(omitted=None):
        return {
            t: mean(v[t] for k, v in shapes.items() if k != omitted and t in v)
            for t in HOURS
        }

    pop = np.log(grid).mean(axis=0)
    alt = np.log(original.healthy_shape())
    controls = {
        k: dict(zip(HOURS, row[2:] - row[1], strict=True))
        for k, row in zip(BENCHMARKS, (pop, alt), strict=True)
    }
    folds = {}
    for paper, values in shapes.items():
        fits = {**controls, "historical": typical(paper)}
        folds[paper] = {
            "times": list(values),
            "ratio": [float(np.exp(v)) for v in values.values()],
            "errors": {},
        }
        for key, path in fits.items():
            diff = np.array([path[t] - v for t, v in values.items()])
            folds[paper]["errors"][key] = {
                "mse": np.mean(diff**2),
                "last": np.exp(path[24] - values[24]),
            }
    all_studies = {
        k: np.sqrt(mean(a["errors"][k]["mse"] for a in folds.values()))
        for k in (*BENCHMARKS, "historical")
    }
    return {
        "studies": folds,
        "rms_log": all_studies,
        "ratio": {
            k: np.exp(list(path.values()))
            for k, path in {**controls, "historical": typical()}.items()
        },
    }


def learning(residual):
    """Risk averaged over held visits, then all k-subsets of their other visits.

    For a simple random sample of k from m, the conditional variance of the
    mean is (1/k - 1/m) times the unbiased finite population variance.
    """
    r = np.asarray(residual, float)
    if r.ndim != 2 or r.shape[0] < 3 or r.shape[1] == 0 or not np.isfinite(r).all():
        raise ValueError("Expected at least three complete artificial or public visits")
    m = len(r) - 1
    exclude = ~np.eye(len(r), dtype=bool)
    others = np.broadcast_to(r, (len(r), *r.shape))[exclude].reshape(len(r), m, -1)
    drift = r - others.mean(axis=1)
    v = others.var(axis=1, ddof=1)
    inflation = 1 / np.arange(1, m + 1) - 1 / m
    return np.mean(drift**2, axis=0)[None, :] + np.outer(inflation, v.mean(axis=0))


def leave_one(base, y):
    """Intercept-only correction to log predictions. Intervals use other residuals."""
    estimates = []
    interval = []
    for i, b in enumerate(base):
        j = np.arange(len(y)) != i
        errors = y[j] - base[j]
        estimates.append(b + errors.mean(axis=0))
        interval.append(b + np.sort(errors, axis=0)[[1, -2]])
    return np.array(estimates), np.array(interval)


def slopes(x, y):
    """LOO ridge on log levels, with training-only centering."""
    estimate = []
    for i, row in enumerate(x):
        j = np.arange(len(y)) != i
        mean_x = x[j].mean(axis=0)
        mean_y = y[j].mean(axis=0)
        z = x[j] - mean_x
        slope = np.linalg.solve(
            z.T @ z + 0.01 * len(z) * np.eye(z.shape[1]), z.T @ (y[j] - mean_y)
        )
        estimate.append(mean_y + (row - mean_x) @ slope)
    return np.array(estimate)


def interval_score(bounds, y):
    lo, hi = np.moveaxis(bounds, 1, 0)
    width = hi - lo
    error = np.maximum(0, np.maximum(lo - y, y - hi))
    return {
        "covered": int((error == 0).sum()),
        "n": int(y.size),
        "coverage": np.mean(error == 0),
        "width_factor": np.exp(width.mean()),
        "interval_score": np.mean(width + 8 * error),
    }


def displaced(anchor, y):
    """Average over every other early value at the original training intercept."""
    diffs = []
    for i in range(len(y)):
        j = np.arange(len(y)) != i
        intercept = (y[j] - anchor[j]).mean(axis=0)
        diffs.append(anchor[j] + intercept - y[i])
    return np.sqrt(np.mean(np.square(diffs)))


def measurements(pred, y):
    return {name: original.score(a, y) for name, a in pred.items()}


def calibrated(early, late, point):
    y = np.log(late)
    q = np.log(early)
    pair = q[:, 1:2]
    bases = {
        "constant": np.zeros_like(y),
        "anchor": np.broadcast_to(pair, y.shape),
        "average": np.broadcast_to(q.mean(axis=1, keepdims=True), y.shape),
        "latest": np.log(point["latest"]),
        "both": np.log(point["both"]),
    }
    estimates = {}
    intervals = {}
    risk = {}
    for key, b in bases.items():
        out, interval = leave_one(b, y)
        if key != "average":
            intervals[key] = interval_score(interval, y)
        estimates[key] = np.exp(out)
        mse = learning(y - b)
        np.testing.assert_allclose(mse[-1], np.mean((out - y) ** 2, axis=0), atol=1e-12)
        risk[key] = np.sqrt(mse.mean(axis=1))
    estimates["ridge6"] = np.exp(slopes(pair, y))
    estimates["ridge26"] = np.exp(slopes(np.column_stack([pair, q[:, 0] - q[:, 1]]), y))
    return {
        "rms_curve": risk,
        "all": measurements(estimates, late),
        "ranges": intervals,
        "by_hour": {
            str(t): measurements(
                {k: a[:, [i]] for k, a in estimates.items()}, late[:, [i]]
            )
            for i, t in enumerate(HOURS)
        },
        "another_input": displaced(pair, y),
    }


def analysis(data, grid, shape, previous):
    periods = {}
    for label, (x, y, _) in data.items():
        pred = original.predict(x, grid)[0]
        replay = simplify(measurements(pred, y), 7)
        if replay != previous["periods"][label]["all"]["point"]:
            raise ValueError("Reproduce the original result before calibration")
        score = calibrated(x, y, pred)
        t = measurements(
            {"historical": x[:, [1]] * shape, **{k: pred[k] for k in BENCHMARKS}}, y
        )
        loss = np.square(np.log(pred["both"] / y))
        score.update(
            {
                "fixed": t,
                "mean_ratio": y.mean(axis=0) / x[:, 1].mean(),
                "geo_ratio": np.exp(np.mean(np.log(y / x[:, [1]]), axis=0)),
                "last_share": loss[:, -1].sum() / loss.sum(),
            }
        )
        periods[label] = score
    parts = list(periods.values())
    curves = {
        k: np.sqrt(np.mean([p["rms_curve"][k] ** 2 for p in parts], axis=0))
        for k in parts[0]["rms_curve"]
    }

    def first_win(key, refs):
        for i, n in enumerate(COUNTS):
            if all(
                p["rms_curve"][key][i] < p["fixed"][ref]["rms_log"]
                for p in parts
                for ref in refs
            ):
                return int(n)
        return None

    return {
        "periods": periods,
        "pooled": {
            **{
                k: original.pool([p[k] for p in parts])
                for k in ("fixed", "all", "ranges")
            },
            "rms_curve": curves,
            "by_hour": {
                str(t): original.pool([p["by_hour"][str(t)] for p in parts])
                for t in HOURS
            },
            "first_win": {
                k: {
                    "both_shapes": first_win(k, BENCHMARKS),
                    **{r: first_win(k, (r,)) for r in BENCHMARKS},
                }
                for k in curves
            },
            "another_input": np.sqrt(mean(p["another_input"] ** 2 for p in parts)),
            "last_share": previous["by_hour"]["24"]["point"]["both"]["rms_log"] ** 2
            / (4 * previous["point"]["both"]["rms_log"] ** 2),
        },
    }


def stability(groups):
    result = {}
    for seed in (1245, 4937, 2103):
        grid = original.bank(n=65536, seed=seed)
        blocks = []
        for x, y, _ in groups.values():
            v = [original.model.condition(grid, early, source="both") for early in x]
            pred = np.array([q.point for q in v])
            blocks.append(original.score(pred, y))
        result[str(seed)] = original.pool_scores(blocks)
    return result


def evaluate(visits, curated, controls):
    baseline = archive()
    data = {k: original.data(visits, k) for k in original.WORKBOOKS}
    grid = original.bank()
    external = transfer(references(curated, controls), grid)
    study = analysis(data, grid, external["ratio"]["historical"], baseline)
    return simplify(
        {
            "original": PRIMARY,
            "plan": LOCK,
            "reference": external,
            "stability": stability(data),
            **study,
        },
        7,
    )


def read():
    archive()
    d = json.loads(OUT.read_bytes())
    if d["original"] != PRIMARY or d["plan"] != LOCK:
        raise ValueError("Stale calibration check")
    return d


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    for name in ("visits", "curated", "controls"):
        cli.add_argument(name, type=Path)
    cli.add_argument("--write", action="store_true")
    cli.add_argument(
        "--fetch-means",
        action="store_true",
        help="Fetch checksum-verified historical means only",
    )
    cfg = cli.parse_args()
    if cfg.fetch_means:
        fetch_means(cfg.curated, cfg.controls)
    result = evaluate(cfg.visits, cfg.curated, cfg.controls)
    if cfg.write:
        OUT.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    if read() != result:
        raise ValueError("Pooled findings changed")
    for key in ("fixed", "all"):
        for k, v in result["pooled"][key].items():
            print(k, v["rms_log"], v["mae"])
