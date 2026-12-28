"""Participant holdout for plasma enrichment. See ORAL_LABEL_PROTOCOL.md.

After the oral dose only the archived plasma enrichment (%) enters this
experiment. A paired person is the unit of exclusion and resampling.
Participant data and per-fold predictions never leave this process.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from collections import Counter
from pathlib import Path

import numpy as np

BASE = Path(__file__).resolve().parent
OUTPUT = BASE / "oral_label_summary.json"
PROTOCOL = "fc477ebc9574cd5b1d7e8b1cb39a7ab5b15c0f09"
SHA = "eaaa4b8bfc46941cfd54bca2e01ec1a889c17efcfe8919cecb75e4aa1f51037f"
ARMS = ("BR", "FE", "BE")
TIMES = list(range(10, 121, 10))
DOSE = 100 * (2 / 186.11) / (73 / 180.156 + 2 / 186.11)
SCALES = {"nominal": DOSE, "x94": DOSE * 0.94, "x99": DOSE * 0.99, "mass": 100 * 2 / 75}
GRID = np.arange(101) / 20
ANCHOR = TIMES.index(30)
AFTER = ANCHOR + 1
TRIALS = (("pooled", ("r0", "r2", "history_mean")), ("transport", ("history_mean", "offset", "carry")))


def observations(directory):
    # Optional dependencies are only needed for a replay of the raw workbook.
    if __package__:
        from . import glucose_flux as g
    else:
        import glucose_flux as g
    visits = g.load(directory)
    i, j = g.col("HH"), g.col("HT") + 1
    book = g.openpyxl.load_workbook(directory / "bath.xlsx", data_only=True, read_only=True)
    try:
        title, minutes, units = book["Sheet1"].iter_rows(
            min_col=i + 1, max_col=j, max_row=3, values_only=True
        )
    finally:
        book.close()
    if (
        title[0] != "[U13C]-glucose plasma enrichment (Mole Percent Excess)"
        or list(minutes) != [f"OGTT {m}" for m in [0, *TIMES]]
        or set(units) != {"%"}
    ):
        raise ValueError("Enrichment columns changed")
    y = np.stack([[g.numeric(row[i:j]) for row in visits[a]] for a in ARMS], axis=1)
    if y.shape != (12, 3, 13) or np.any(y[:, :, 0] != 0):
        raise ValueError("Check pairing or enrichment origin")
    return y[:, :, 1:]


def curves():
    raw = json.loads(subprocess.check_output(["node", str(BASE / "oral_label_sweep.cjs")], text=True))
    if tuple(x["key"] for x in raw) != ARMS:
        raise ValueError("Visit order")

    def extract(name, n):
        v = np.stack([[r[name] for r in x["grid"]] for x in raw], axis=1)
        if v.shape != (len(GRID), len(ARMS), n) or not np.all((0 <= v) & (v <= 1)):
            raise ValueError("Invalid simulated fractions")
        return v

    return extract("fraction", len(TIMES)), extract("memory", len(TIMES) - AFTER)


def predict(training, one_reading, fit, memory, scale):
    """Only three visit-specific anchor values can be passed for the test person."""
    loss = np.abs(fit[:, None] - training[None]).mean(axis=(1, 3))
    pooled = int(np.argmin(loss.mean(axis=1)))
    separate = loss.argmin(axis=0)
    mu = training.mean(axis=0)
    cold = {
        "zero": np.zeros_like(mu),
        "r0": fit[0],
        "r2": fit[40],
        "pooled": fit[pooled],
        "separate": fit[separate, np.arange(len(ARMS))],
        "mean": np.broadcast_to(mu.mean(axis=0), mu.shape),
        "history_mean": mu,
    }
    # Residual slopes estimated after centering within history, pooled
    # across the three histories, one coefficient per *future* time.
    u = training - mu
    x = u[:, :, ANCHOR, None]
    xy = (u[:, :, AFTER:] * x).sum(axis=(0, 1))
    xx = np.square(x).sum()
    beta = xy / xx if xx > 1e-24 else np.zeros_like(xy)
    forecast = mu[:, AFTER:]
    gap = (one_reading - mu[:, ANCHOR])[:, None]

    def shift(weight):
        return np.clip(forecast + gap * weight, 0, scale)

    updated = {
        "history_mean": forecast,
        "transport": shift(memory[pooled]),
        "offset": shift(1),
        "carry": np.broadcast_to(one_reading[:, None], forecast.shape),
        "regression": shift(beta),
    }
    return (pooled, *map(int, separate)), cold, updated


def crossfit(y, model, scale):
    f, memory = model
    fit = f * scale
    folds = [predict(np.delete(y, k, axis=0), y[k, :, ANCHOR], fit, memory, scale) for k in range(len(y))]
    return np.asarray([r[0] for r in folds]), *(
        {name: np.stack([r[j][name] for r in folds]) for name in folds[0][j]} for j in (1, 2)
    )


def diagnostics(obs, predictions, test, bootstrap):
    # One mean difference per person, keeping all visits together.
    arm_scores = {}
    method, refs = test
    for index, arm in enumerate(("all", *ARMS)):

        def select(x):
            return x if not index else x[:, index - 1 : index]

        errors = {k: select(p - obs) for k, p in predictions.items()}
        absolute = {k: np.abs(v).mean(axis=(1, 2)) for k, v in errors.items()}
        diffs = {}
        for k, other in absolute.items():
            if k == method:
                continue
            diff = absolute[method] - other
            limits = np.quantile(diff[bootstrap].mean(axis=1), [0.025, 0.975])
            diffs[k] = dict(mean=diff.mean(), better=int((diff < 0).sum()), limits=limits.tolist())
        arm_scores[arm] = dict(
            mae={k: v.mean() for k, v in absolute.items()},
            bias={k: v.mean() for k, v in errors.items()},
            versus=diffs,
        )
    success = all(
        all(arm_scores[a]["versus"][ref]["mean"] < 0 for a in ARMS)
        and arm_scores["all"]["versus"][ref]["limits"][1] < 0
        for ref in refs
    )
    if method == "transport":
        success &= arm_scores["all"]["versus"]["regression"]["mean"] <= 0
    return {"passes": bool(success), "scores": arm_scores}


def analyze(y, model):
    if y.shape != (12, 3, 12) or not np.isfinite(y).all():
        raise ValueError("Expected 12 paired, complete enrichment series")
    indices = np.random.default_rng(23).integers(0, len(y), size=(10000, len(y)))
    runs = {}
    for key, scale in SCALES.items():
        choices, cold, updated = crossfit(y, model, scale)

        def counts(v):
            return {str(GRID[k]): int(n) for k, n in sorted(Counter(v).items())}

        runs[key] = dict(
            dose_pct=scale,
            fits={a: counts(v) for a, v in zip(("pooled", *ARMS), choices.T, strict=True)},
            cold=diagnostics(y, cold, TRIALS[0], indices),
            updated=diagnostics(y[:, :, AFTER:], updated, TRIALS[1], indices),
        )
        # Equal-weight, out-of-fold curves by visit type. No subject-level rows.
        if key == "nominal":

            def means(v):
                return dict(zip(ARMS, v.mean(axis=0).tolist(), strict=True))

            runs[key]["curves"] = {
                "observed": means(y),
                "cold": {k: means(p) for k, p in cold.items()},
                "updated": {k: means(p) for k, p in updated.items()},
            }
    return {
        "protocol": PROTOCOL,
        "study": "10.15125/bath-00608",
        "units": "plasma MPE (%)",
        "participants": len(y),
        "histories": list(ARMS),
        "post_dose_minutes": TIMES,
        "anchor_minute": TIMES[ANCHOR],
        "cold_count": int(y.size),
        "conditional_count": int(y[:, :, AFTER:].size),
        "resamples": 10000,
        "seed": 23,
        "experiments": runs,
    }


def render(y, model):
    if hashlib.sha256((BASE / "ORAL_LABEL_PROTOCOL.md").read_bytes()).hexdigest() != SHA:
        raise ValueError("Check against the committed protocol")

    def tidy(v):
        if isinstance(v, dict):
            return {k: tidy(x) for k, x in v.items()}
        if isinstance(v, list):
            return [tidy(x) for x in v]
        if isinstance(v, (float, np.floating)):
            value = round(float(v), 9)
            return value if value else 0.0
        return v

    return json.dumps(tidy(analyze(y, model)), indent=2, allow_nan=False) + "\n"


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path, help="Local bath.xlsx and readme.docx")
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = p.parse_args()
    text = render(observations(args.directory), curves())
    if args.check:
        if OUTPUT.read_text(encoding="utf-8") != text:
            raise SystemExit("Enrichment summary changed")
        print("Summary reproduced")
    elif args.write:
        OUTPUT.write_text(text, encoding="utf-8")
    else:
        print(text, end="")


if __name__ == "__main__":
    main()
