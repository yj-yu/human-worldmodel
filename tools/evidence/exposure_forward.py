"""Forecast future adult study means after three exposure updates.

The model receives only the pre-agreed prefix. The denominator of the
normalized error uses the actual profile peak only in the scoring stage.
"""

from __future__ import annotations

import argparse
import itertools
import json
from pathlib import Path

import numpy as np

from . import exposure_filter as f
from . import exposure_model as m
from . import exposure_profiles as read
from . import exposure_transfer as transfer
from .exposure_train import simplify

LOCK = "7056423da127ceac0ca18929b08d20e35002265b"
OUTPUT = Path(__file__).with_name("exposure_forward.json")
SETTINGS = {
    "8089085": ("fast", 25.0, 5),
    "13171293": ("fed", 10.0, 1),
    "10432875": ("fast", 25.0, 5),
    "10079507": ("fast", 25.0, 5),
    "10377562": ("fast", 25.0, 1),
    "5451423": ("fast", 25.0, 1),
    "8167502": ("fed", 10.0, 1),
}
HOURS = (1, 2, 4)


def metrics(target, estimate, peak):
    return {
        "mae": np.mean(abs(estimate - target)),
        "normalized": np.mean(abs(estimate - target)) / peak,
        "log": np.mean(abs(np.log(estimate / target))),
        "last_ratio": estimate[-1] / target[-1],
    }


def score(bank, t, x, stage, raw, full=True):
    history = [float(x[t == h].item()) for h in HOURS[:stage]]
    if not np.all(np.isfinite(history)):
        return None
    origin = HOURS[stage - 1]
    future = (t > origin) & (t <= 24.0) & np.isfinite(x)
    forecast = bank.comparators(t, history, raw)
    y = x[future]
    if not y.size or np.any(y <= 0.0):
        raise ValueError("Missing outcome")
    peak = np.nanmax(x)
    # Strong exploratory naive baseline. Match the last revealed point
    # exactly, then carry the prior's time shape forward.
    baseline = forecast["prior"]
    forecast["latest"] = baseline * history[-1] / baseline[t == origin].item()
    errors = {k: metrics(y, estimate[future], peak) for k, estimate in forecast.items()}
    if not full:
        return errors
    post = bank.update(history)
    low, high = (post.quantile(raw[:, future], q) for q in [0.05, 0.95])
    return {
        "history": history,
        "time": t[future],
        "observed": y,
        "predicted": forecast["filter"][future],
        "low": low,
        "high": high,
        "hit": int(np.sum((low <= y) & (y <= high))),
        "auc": post.mean(bank.area if bank.events == 5 else bank.total),
        "effective_components": 1.0 / sum(post.weights**2),
        "errors": errors,
    }


def mean_across(scores):
    def pool(rows):
        return {
            "mae": np.mean([r["mae"] for r in rows]),
            "normalized": np.mean([r["normalized"] for r in rows]),
            "aafe": np.exp(np.mean([r["log"] for r in rows])),
        }

    return {k: pool([row[k] for row in scores]) for k in scores[0]}


def graph_stress(bank, t, raw, i):
    # Independently perturb the two early readings and shift the
    # subsequent observations together. Do not retrain any profile.
    out = []
    for s1, s2, s3 in itertools.product([-1.0, 0.0, 1.0], repeat=3):
        x = read.series(i, s3)[1]
        for h, s in [(1, s1), (2, s2)]:
            x[t == h] = read.series(i, s)[1][t == h]
        out.append(score(bank, t, x, 2, raw, False))
    ans = {}
    for k in out[0]:
        ans[k] = {}
        for metric in ("normalized", "log"):
            values = [case[k][metric] for case in out]
            ans[k][metric] = [min(values), max(values)]
    return ans


def evaluate(folder):
    read.verify(folder)
    reported = read.comparison(folder)
    pairs = []
    for k, entry in reported.items():
        _, mg, n = SETTINGS[k]
        pairs.append(
            {
                "trial": "PMC" + k,
                "agent": entry["agent"],
                "mg": mg,
                "doses": n,
                "auc": entry["auc_ratio"],
                "peak": entry["peak_ratio"],
            }
        )
    trials = {}
    stress = {}
    unclear = {}
    for key, (meal, mg, count) in SETTINGS.items():
        i = read.IDS.index(key)
        t, x = read.series(i)
        if key == "8167502":
            for food in ("fast", "fed"):
                bank = f.Bank(food, mg, count)
                pred = bank.update().mean(bank.design(t))
                for morning in (False, True):
                    c = read.series(i, morning=morning)[1]
                    ok = np.isfinite(c)
                    unclear[food + ("_am" if morning else "_pm")] = {
                        "time": t[ok],
                        "observed": c[ok],
                        "prior": pred[ok],
                        "mae": np.mean(abs(pred[ok] - c[ok])),
                    }
            continue
        for condition in [meal, "fed"] if key == "10079507" else [meal]:
            bank = f.Bank(condition, mg, count)
            raw = bank.design(t)
            prior = bank.update()
            rows = {str(h): score(bank, t, x, j + 1, raw) for j, h in enumerate(HOURS)}
            name = key if condition == meal else key + "_fed"
            trials[name] = {
                "meal": condition,
                "mg": mg,
                "events": count,
                "time": t,
                "observed": x,
                "prior": prior.mean(raw),
                "prior_auc": prior.mean(bank.area if count == 5 else bank.total),
                "rows": rows,
            }
            if key in read.PRIMARY:
                stress[key] = graph_stress(bank, t, raw, i)

    primary = {}
    for h in HOURS:
        per = [trials[k]["rows"][str(h)] for k in read.PRIMARY]
        metrics = mean_across([r["errors"] for r in per])
        primary[str(h)] = {
            "n": sum(len(r["time"]) for r in per),
            "hit": sum(r["hit"] for r in per),
            "metrics": metrics,
        }
    bounds = {}
    for k in stress[read.PRIMARY[0]]:
        bounds[k] = {
            s: np.mean([v[k][s] for v in stress.values()], axis=0)
            for s in ("normalized", "log")
        }

    return simplify(
        {
            "lock": LOCK,
            "primary": primary,
            "trials": trials,
            "stress": bounds,
            "excluded_prefix": unclear,
            "reported": reported,
            "interaction": transfer.interaction(pairs, m.load()[1]),
        },
        n=8,
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--out", type=Path, default=OUTPUT)
    args = p.parse_args()
    result = evaluate(args.folder)
    args.out.write_text(json.dumps(result, allow_nan=False, indent=2) + "\n")
    for h, v in result["primary"].items():
        print(
            h,
            v["hit"],
            v["n"],
            [(k, round(a["normalized"], 4)) for k, a in v["metrics"].items()],
        )
    print(
        "Peak ratio MAPE",
        {k: v["mape_pct"] for k, v in result["interaction"]["all"].items()},
    )


if __name__ == "__main__":
    main()
