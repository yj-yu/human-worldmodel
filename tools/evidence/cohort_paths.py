"""Audit public glucose figure blocks from Liu et al. in aggregate only."""

from __future__ import annotations

import argparse
import json
import statistics
from hashlib import sha256
from pathlib import Path

import numpy as np

from . import exposure_delay_score as reference
from . import exposure_ogtt_data as challenge
from . import exposure_update as update
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
PLAN = OUT.with_name("EXPOSURE_COHORT_PATHS_PLAN.md")
LOCK = "f26b7c30d996fece8b746237b64b2c74d2a32bfaf99db00d132a50f2d58fdda0"
CODE = "117c9b1449e9cedf2d3005133f082b76fd1a5c8a8206c72f999926e19421dd6e"
PARAMS = "d8c46d3df910ba8966161f6762bc1dabe2e4c11e10c2b5318c132738d8c3aed8"
SOURCE = "1a2736b2f835b1312edddeefbd2d4f2d85745a46c551d917ccfd4eb7feb99ea5"
N = 15
TIMES = (0, 30, 60, 90, 120, 150, 180, 240)
PERIODS = ("single", "combined", "partner")
CONTROLS = ("straight", "restart", "hold", "group")
TOL = 0.5


def frozen():
    for f, lock in [(PLAN, LOCK), (Path(update.__file__), CODE), (update.OUT, PARAMS)]:
        if sha256(f.read_bytes()).hexdigest() != lock:
            raise ValueError("Check the frozen assay plan and coefficients")
    return json.loads(update.OUT.read_bytes())["gain"]


def match_area(calculated, reported):
    """Minimum bottleneck error of unordered lists. Do not assign identifiers."""
    if len(calculated) - len(reported) not in [0, 1] or not len(reported):
        raise ValueError("Unexpected number of challenge areas")
    a, b = np.sort(calculated), np.sort(reported)
    if not (np.isfinite(a).all() and np.isfinite(b).all()):
        raise ValueError("Non-finite challenge areas")
    # Crossing a pair of sorted lists cannot improve the maximum error.
    subsets = [a] if len(a) == len(b) else [np.delete(a, i) for i in range(len(a))]
    loss = min((np.abs(x - b) for x in subsets), key=lambda y: (y.max(), y.mean()))
    return {
        "n": len(b),
        "within": int(np.count_nonzero(loss <= TOL)),
        "worst": float(loss.max()),
        "mae": float(loss.mean()),
    }


def compare_areas(grid, reported):
    if (
        grid.shape != (N, len(TIMES))
        or not np.isfinite(grid).all()
        or np.any(grid <= 0)
    ):
        raise ValueError("Expected complete positive blocks")

    def integral(v):
        return ((v[:, 1:] + v[:, :-1]) / 2) @ (np.diff(TIMES) / 60)

    increment = grid - grid[:, [0]]
    net = integral(increment)
    return {
        "net": match_area(net, reported),
        "positive_at_knots": match_area(integral(np.maximum(increment, 0)), reported),
        "all_mean": float(net.mean()),
        "all_sd": float(net.std(ddof=1)),
    }


def data(book):
    """Read two published figures only. Return candidate blocks and aggregate checks."""
    import openpyxl

    book = Path(book).resolve()
    if book.is_relative_to(OUT.resolve().parents[2]):
        raise ValueError("Keep public workbooks outside this repository")
    if sha256(book.read_bytes()).hexdigest() != SOURCE:
        raise ValueError("Check source workbook revision")
    reference.validate(book)
    wb = openpyxl.load_workbook(book, read_only=True, data_only=True)
    try:
        s = wb["Data in FigureS1"]
        fig = wb["Data in Figure 1"]
        panels = {}
        for i, (name, col) in enumerate(zip(PERIODS, [1, 7, 13], strict=True)):
            rows = list(
                s.iter_rows(
                    min_row=2,
                    max_row=122,
                    min_col=col,
                    max_col=col + 1,
                    values_only=True,
                )
            )
            if rows[0] != ("TIME", "DV") or [a for a, _ in rows[1:]] != list(TIMES) * N:
                raise ValueError("Check published time grid")
            grid = np.array([y for _, y in rows[1:]], float).reshape(N, len(TIMES))
            if not np.array_equal(np.median(grid, axis=0), reference.OBS[name]):
                raise ValueError("Glucose measurements disagree with observed medians")
            col = 2 * i + 1
            vals = [
                x
                for (x,) in fig.iter_rows(
                    min_row=3, max_row=17, min_col=col, max_col=col, values_only=True
                )
                if x is not None
            ]
            c = challenge.PD["glucose"]
            if (
                not all(isinstance(x, (float, int)) for x in vals)
                or len(vals) != c["n"][i]
                or abs(statistics.mean(vals) - c["mean"][i]) > 0.1
                or abs(statistics.stdev(vals) - c["sd"][i]) > 0.1
            ):
                raise ValueError("Check the area caption and figure values")
            panels[name] = (grid, compare_areas(grid, np.array(vals)))
        return panels
    finally:
        wb.close()


def predict(early, gains):
    """Only 0, 120, 150 minutes are inputs. One forecast per block and a group control."""
    if early.shape != (N, 3):
        raise ValueError("Expected only the three early readings")
    proposals = [update.forecast(x, gains) for x in early]
    group = update.forecast(np.median(early, axis=0), gains)[update.KEY]
    return {
        **{k: np.array([d[k] for d in proposals]) for k in proposals[0]},
        "group": np.broadcast_to(group, (N, 2)),
    }


def rearrange(p, y):
    """Exact endpoint-wise extrema over within-period permutations of late targets."""
    x, z = np.sort(p, axis=0), np.sort(y, axis=0)
    return {
        "minimum": float(np.mean(np.abs(x - z))),
        "maximum": float(np.mean(np.abs(x - z[::-1]))),
        "random": float(np.mean(np.abs(x[:, None, :] - z[None, :, :]))),
    }


def stats(pred, y, median):
    error = pred - y
    absolute = np.abs(error)
    return {
        "mae": float(np.mean(absolute)),
        "bias": float(np.mean(error)),
        "rmse": float(np.sqrt(np.mean(error**2))),
        "p50": float(np.median(absolute)),
        "p90": float(np.quantile(absolute, 0.9)),
        "median_curve_mae": float(np.mean(np.abs(median - np.median(y, axis=0)))),
        "outside": int(np.sum((pred < 70) | (pred > 400))),
        **rearrange(pred, y),
    }


def score(grid, gains):
    x = grid[:, [0, 4, 5]]
    predictions = predict(x, gains)
    aggregate = update.forecast(np.median(x, axis=0), gains)
    aggregate["group"] = aggregate[update.KEY]
    y = grid[:, 6:]
    methods = {}
    for k, r in predictions.items():
        median = np.array(aggregate[k])
        methods[k] = {
            "both": stats(r, y, median),
            **{
                str(t): stats(r[:, [j]], y[:, [j]], median[[j]])
                for j, t in enumerate(update.TARGET)
            },
        }
    loss = {k: np.abs(v - y).mean(axis=1) for k, v in predictions.items()}
    changes = {}
    for k in CONTROLS:
        diff = loss[update.KEY] - loss[k]
        changes[k] = {
            "wins": int(np.count_nonzero(diff < -1e-10)),
            "ties": int(np.count_nonzero(np.abs(diff) <= 1e-10)),
            "fraction": float(np.mean(diff < -1e-10)),
            "mae_difference": float(np.mean(diff)),
        }
    return {"n": len(grid), "methods": methods, "vs": changes}


def evaluate(panels, gains):
    by = {name: score(grid, gains) for name, (grid, _) in panels.items()}
    checks = {name: d for name, (_, d) in panels.items()}
    valid = all(c["net"]["worst"] <= TOL for c in checks.values())

    def pool(method):
        groups = [d["methods"][method]["both"] for d in by.values()]
        return {
            k: statistics.mean(d[k] for d in groups)
            for k in ["mae", "bias", "minimum", "maximum", "random", "median_curve_mae"]
        } | {"outside": sum(d["outside"] for d in groups)}

    pooled = {method: pool(method) for method in by["single"]["methods"]}
    passed = valid and all(
        pooled[update.KEY]["mae"] < pooled[k]["mae"] for k in CONTROLS
    )
    return simplify(
        {
            "plan": LOCK,
            "source": SOURCE,
            "code": CODE,
            "params": PARAMS,
            "area_check": valid,
            "passes": passed,
            "checks": checks,
            "pooled": pooled,
            "periods": by,
        },
        7,
    )


def read():
    frozen()
    d = json.loads(OUT.read_bytes())
    if [d[k] for k in ("plan", "source", "code", "params")] != [
        LOCK,
        SOURCE,
        CODE,
        PARAMS,
    ]:
        raise ValueError("Unexpected path evaluation")
    return d


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("book", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    gains = frozen()
    results = evaluate(data(args.book), gains)
    if args.write:
        OUT.write_text(json.dumps(results, indent=2, allow_nan=False) + "\n")
    if read() != results:
        raise ValueError("Challenge summary differs from the archive")
    print("Area check", results["area_check"], "passes", results["passes"])
    for key, record in results["checks"].items():
        print(key, record["net"])
    for key, record in results["pooled"].items():
        print(key, record["mae"], record["median_curve_mae"])
