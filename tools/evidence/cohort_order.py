"""Relative future concentration ordering. Only aggregate diagnostics leave memory.

Protocol in EXPOSURE_COHORT_ORDER_PLAN.md. No real pair, code, membership,
visit vector or individual forecast may be saved by this module.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import levels as model
from human_worldmodel.trials import order

from . import cohort_levels as study
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
PLAN = OUT.with_name("EXPOSURE_COHORT_ORDER_PLAN.md")
HASH = "54adb630c122050b152992a6bfa6bcf2d44d00c3c42d4f5ea42a321cf3863233"
METHODS = ("prior", "scale6", "early", "latest", "both")
REFERENCES = ("prior", "scale6", "latest")
RUNS = {
    "primary": {},
    "noise": {"variance": model.ALTERNATIVE},
    "draws": {"n": 65536, "seed": 4937},
}


def verify():
    if sha256(PLAN.read_bytes()).hexdigest() != HASH:
        raise ValueError("Order plan has changed")
    return {"order": HASH, **study.frozen()}


def inputs(early, bank, v):
    """Predictions use early concentrations alone, separately per visit."""
    x = np.asarray(early)
    if x.ndim != 2 or x.shape[1] != 2 or not np.all(np.isfinite(x) & (x > 0)):
        raise ValueError("Only positive early readings")
    n = len(x)
    times = len(study.TARGETS)
    scale = np.broadcast_to(np.log(x[:, 1, None]), (n, times))
    delta = scale[:, None, :] - scale[None, :, :]
    p = model.normal(delta / np.sqrt(4 * v))
    first = {"prior": np.zeros_like(scale), "scale6": scale}
    prob = {
        "prior": np.full_like(delta, 0.5),
        "scale6": 0.5 + 0.5 * (p - p.transpose(1, 0, 2)),
    }
    for key in ("early", "latest", "both"):
        readings = x[:, model.SOURCES[key]]
        forecasts = [
            model.condition(bank, row, source=key, variance=v) for row in readings
        ]
        first[key] = np.stack([f.log_mean for f in forecasts])
        prob[key] = order.probabilities(forecasts)
    return first, prob


def losses(y, first, prob):
    """Evaluate on one period only. The row order cannot affect a score."""
    n = len(y)
    a, b = np.triu_indices(n, 1)
    truth = np.sign(y[a] - y[b])
    valid = truth != 0
    first_log = np.log(y)
    delta = first_log[a] - first_log[b]
    output = {}
    for key in METHODS:
        p = prob[key][a, b]
        if not np.all((p >= 0) & (p <= 1)) or not np.allclose(
            prob[key] + prob[key].transpose(1, 0, 2), 1, rtol=0, atol=2.0e-13
        ):
            raise ValueError("Not complementary order probabilities")
        hit = 0.5 + 0.5 * np.sign(p - 0.5) * truth
        squared = (first[key][a] - first[key][b] - delta) ** 2
        # Mean over all unordered pairs, including ties in concentration.
        expected = 2 * np.var(first[key] - first_log, axis=0, ddof=1)
        if not np.allclose(squared.mean(axis=0), expected, rtol=1.0e-11, atol=1.0e-13):
            raise ValueError("Pair error identity failed")
        output[key] = {
            "p": p,
            "confidence": np.maximum(p, 1 - p),
            "brier": (p - (truth > 0)) ** 2,
            "concordance": hit,
            "log_square": squared,
        }
    return a, b, valid, output


def summary(items, keep=None):
    a, _, valid, output = items
    subset = np.ones(len(a), bool) if keep is None else np.asarray(keep)
    valid = valid & subset[:, None]
    count = valid.sum(axis=0)
    if not np.all(count):
        raise ValueError("No unequal observations")

    def record(data):
        return {
            "brier": np.sum(data["brier"] * valid, axis=0) / count,
            "concordance": np.sum(data["concordance"] * valid, axis=0) / count,
            "log_square": np.mean(data["log_square"][subset], axis=0),
        }

    return {k: record(z) for k, z in output.items()}


def aggregate(rows):
    def values(key, metric):
        return np.mean([row[key][metric] for row in rows], axis=0)

    return {
        k: {m: values(k, m) for m in ("brier", "concordance", "log_square")}
        for k in METHODS
    }


def pool(row):
    return {
        k: {
            "brier": np.mean(v["brier"]),
            "concordance": np.mean(v["concordance"]),
            "ratio_log_rmse": np.sqrt(np.mean(v["log_square"])),
        }
        for k, v in row.items()
    }


def by_hour(row):
    return {
        str(t): pool({k: {m: vals[i] for m, vals in v.items()} for k, v in row.items()})
        for i, t in enumerate(study.TARGETS)
    }


def deletion(items):
    a, b, _, _ = items
    diffs = {k: [] for k in REFERENCES}
    for i in range(study.VISITS):
        m = pool(summary(items, (a != i) & (b != i)))
        for k in REFERENCES:
            diffs[k].append(m["both"]["brier"] - m[k]["brier"])
    return {k: [np.min(v), np.max(v)] for k, v in diffs.items()}


def reversals(items):
    _, _, valid, output = items
    x, y = (output[k] for k in ("both", "scale6"))
    a, b = (np.sign(v["p"] - 0.5) for v in (x, y))
    eligible = valid & (a != 0) & (b != 0)
    reverse = eligible & (a != b)
    return {
        "usable": int(eligible.sum()),
        "agree": int((eligible & ~reverse).sum()),
        "agree_right": int(np.sum(eligible & ~reverse & (x["concordance"] == 1))),
        "switch": int(reverse.sum()),
        "switch_right": int(np.sum(reverse & (x["concordance"] == 1))),
        "switch_wrong": int(np.sum(reverse & (y["concordance"] == 1))),
    }


def calibration(blocks):
    def score(k):
        def collect(metric):
            return np.concatenate([z[k][metric][valid] for _, _, valid, z in blocks])

        c = collect("confidence")
        hit = collect("concordance")
        bins = np.searchsorted([0.6, 0.7, 0.8, 0.9], c, side="right")
        out = []
        for i in range(5):
            ix = bins == i
            if int(ix.sum()) < 30:
                out.append(None)
                continue
            out.append(
                {
                    "n": int(ix.sum()),
                    "confidence": c[ix].mean(),
                    "frequency": hit[ix].mean(),
                }
            )
        return out

    return {k: score(k) for k in METHODS}


def gate(periods):
    return all(
        r["both"]["brier"] < r[key]["brier"]
        for r in periods.values()
        for key in REFERENCES
    )


def run(data, *, n=model.N, seed=1245, variance=model.VARIANCE):
    grid = study.bank(n=n, seed=seed)
    blocks = {k: losses(y, *inputs(x, grid, variance)) for k, (x, y, _) in data.items()}
    results = {k: summary(items) for k, items in blocks.items()}
    combined = aggregate(list(results.values()))
    periods = {k: pool(v) for k, v in results.items()}
    return {
        "draws": n,
        "seed": seed,
        "variance": variance,
        "passes": gate(periods),
        "periods": periods,
        "pooled": pool(combined),
        "by_hour": by_hour(combined),
        "period_hours": {k: by_hour(row) for k, row in results.items()},
        "ties": {
            k: [int(x) for x in (~items[2]).sum(axis=0)] for k, items in blocks.items()
        },
        "reversals": {k: reversals(items) for k, items in blocks.items()},
        "delete_one": {k: deletion(items) for k, items in blocks.items()},
        "calibration": calibration(list(blocks.values())),
    }


def evaluate(root):
    hashes = verify()
    data = {k: study.data(root, k) for k in study.WORKBOOKS}
    return simplify(
        {
            "hashes": hashes,
            "hours": list(study.TARGETS),
            "analysis": {k: run(data, **opts) for k, opts in RUNS.items()},
        },
        8,
    )


def read():
    obj = json.loads(OUT.read_text())
    if obj["hashes"] != verify() or obj["hours"] != list(study.TARGETS):
        raise ValueError("Stale analysis")
    for name in RUNS:
        block = obj["analysis"][name]
        if block["passes"] != gate(block["periods"]):
            raise ValueError("Inconsistent primary score")
    return obj


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if args.write and not args.folder:
        parser.error("--write requires --folder")
    record = evaluate(args.folder) if args.folder else read()
    if args.write:
        OUT.write_text(json.dumps(record, indent=2, allow_nan=False) + "\n")
    if read() != record:
        raise ValueError("Unexpected results")
    for name, block in record["analysis"].items():
        print(name, block["passes"])
        for k, z in block["pooled"].items():
            print(k, *(round(v, 5) for v in z.values()))


if __name__ == "__main__":
    main()
