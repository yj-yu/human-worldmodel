"""Reproduce the four-marker SUGAR evaluation. Only aggregate summaries leave RAM."""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from pathlib import Path

import numpy as np

from human_worldmodel.learning.blood_response import (
    MARKERS,
    METHODS,
    PENALTY,
    Response,
    changes,
)

if __package__:
    from . import challenge_data as source
else:
    import challenge_data as source

PLAN = "270adc0c32280c193672668ad788e0ab6884a036"
HERE = Path(__file__).resolve().parent
OUTPUT = HERE / "blood_response_results.json"
PANELS = {"sugar": source.TEST, "isaksen": source.TRAIN}
TIMES = (0, 30, 120)
COLUMNS = ("og", "oi", "ocpep", "glucagon")
SEED = 261226
REPEATS = 10000


def cohort(folder: Path) -> tuple[np.ndarray, np.ndarray, dict]:
    keys = [f"{key}.{time}" for time in TIMES for key in COLUMNS]
    table = source.materialize(
        source.external_bytes(folder),
        2,
        ["patient", "gfr_comb", *keys],
        "NA",
    )
    if (
        table.shape != (99, 14)
        or not np.isfinite(table[:, 0]).all()
        or len(np.unique(table[:, 0])) != 99
    ):
        raise ValueError("Incompatible person identifiers or signal panel")
    mask = np.isfinite(table[:, 2:]) & (table[:, 2:] > 0)
    keep = mask.all(axis=1)
    panel = table[keep, 2:].reshape(-1, 3, 4)
    filtration = table[keep, 1]
    sizes = {
        "source_rows": len(keep),
        "complete": len(panel),
        "excluded": int((~keep).sum()),
        "missing_or_nonpositive": dict(
            zip(keys, (~mask).sum(axis=0).tolist(), strict=True)
        ),
        "missing_filtration": int((~np.isfinite(filtration)).sum()),
    }
    return panel, filtration, sizes


def predict(train: np.ndarray, prefix: np.ndarray, *, anchor=0, paired=False) -> dict:
    # There is no argument for the held-out endpoint.
    fit = Response.fit(train, anchor=anchor)
    if prefix.shape[1:] != (2, train.shape[2]):
        raise ValueError("Prediction requires the observed prefix only")
    x = np.log(prefix[:, 1]) - np.log(prefix[:, 0])
    result = fit.predict_log(x)
    if paired:
        result["pair"] = Response.fit(train[:, :, :2], anchor=anchor).predict_log(
            x[:, :2]
        )["context"]
    return result


def held_out(panel, *, anchor=0, paired=False):
    rows = []
    for i in range(len(panel)):
        train = np.delete(panel, i, axis=0)
        rows.append(predict(train, panel[i : i + 1, :2], anchor=anchor, paired=paired))
    return {k: np.concatenate([f[k] for f in rows], axis=0) for k in rows[0]}


def compare(diff, indices):
    # All comparisons resample the same people across channels and methods.
    lo, hi = np.percentile(diff[indices].mean(axis=1), [2.5, 97.5])
    return {
        "change": diff.mean(),
        "interval": [lo, hi],
        "better": int((diff < -1e-12).sum()),
        "tie": int((np.abs(diff) <= 1e-12).sum()),
    }


def evaluate(panel, predictions):
    _, truth = changes(panel)
    errors = {k: v - truth[:, : v.shape[1]] for k, v in predictions.items()}
    n, p = truth.shape
    markers = MARKERS[:p]
    indices = np.random.Generator(np.random.PCG64(SEED)).integers(n, size=(REPEATS, n))

    def score(cols, methods):
        loss = {k: np.abs(errors[k][:, cols]).mean(axis=1) for k in methods}
        return {
            "mae": {k: v.mean() for k, v in loss.items()},
            "vs": {
                k: compare(loss["context"] - loss[k], indices)
                for k in methods
                if k != "context"
            },
        }

    out = {"n": n, "joint": score(slice(None), METHODS), "markers": {}}
    if "pair" in errors:
        out["first_two"] = score(slice(2), [*METHODS, "pair"])
    for j, key in enumerate(markers):
        available = [k for k, v in errors.items() if v.shape[1] > j]
        out["markers"][key] = {
            **score([j], available),
            "bias": {k: errors[k][:, j].mean() for k in available},
            "error_band": np.percentile(-errors["context"][:, j], [10, 90]),
        }
    return out


def aggregate(panel):
    fit = Response.fit(panel)
    x, y = changes(panel)
    # Enough training moments to reconstruct each fit without exporting rows.
    a = x - fit.center
    return {
        "model": asdict(fit),
        "cov_x": a.T @ a / len(x),
        "cov_xy": a.T @ (y - fit.common) / len(x),
        "early_log_percentiles": np.percentile(x, [5, 25, 50, 75, 95], axis=0),
    }


def run(folder):
    a, gfr, counts = cohort(folder)
    primary = evaluate(a, held_out(a, paired=True))
    reverse = evaluate(a, held_out(a, anchor=30))
    low, high = (np.isfinite(gfr) & (gfr < 60)), (np.isfinite(gfr) & (gfr >= 60))
    split = {}
    if min(low.sum(), high.sum()) >= 15:
        for key, train, test in [
            ("low_to_high", low, high),
            ("high_to_low", high, low),
        ]:
            split[key] = evaluate(a[test], predict(a[train], a[test, :2]))
    b = source.development(folder)[0][:, [source.TIMES.index(t) for t in TIMES]]
    external = evaluate(b, predict(a[:, :, :2], b[:, :2]))
    return rounded(
        {
            "plan": PLAN,
            "source": PANELS,
            "counts": counts,
            "times": TIMES,
            "markers": MARKERS,
            "penalty": PENALTY,
            "bootstrap": {"seed": SEED, "resamples": REPEATS},
            "primary": primary,
            "anchor_30": reverse,
            "filtration": split,
            "transfer": external,
            "training": aggregate(a),
        }
    )


def rounded(obj):
    if isinstance(obj, dict):
        return {k: rounded(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple, np.ndarray)):
        return [rounded(x) for x in obj]
    if isinstance(obj, (float, np.floating)):
        return round(float(obj), 10)
    return obj


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    choice = cli.add_mutually_exclusive_group()
    choice.add_argument("--write", action="store_true")
    choice.add_argument("--check", action="store_true")
    args = cli.parse_args()
    result = run(args.folder)
    raw = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.write:
        OUTPUT.write_text(raw, encoding="utf-8")
    if args.check and result != json.loads(OUTPUT.read_bytes()):
        raise SystemExit("Blood-panel results differ")
    print(result["counts"])
    for k in ["primary", "anchor_30", "transfer"]:
        row = result[k]
        print(k, row["n"], row["joint"]["mae"], row["joint"]["vs"]["common"])


if __name__ == "__main__":
    main()
