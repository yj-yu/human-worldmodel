"""Aggregate the locked, participant-weighted analysis in BEAT_TIMING_PLAN.md.

Run development first. The independent transfer entry point reads the saved
development decisions and never executes a tuning search.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path

import numpy as np

if __package__:
    from . import beat_model as model
    from . import beat_source
else:
    import beat_model as model
    import beat_source

HERE = Path(__file__).resolve().parent
DEVELOPMENT_DIGEST = "47bacc54868410a8fbc9c67f842992d2922e05da141ef80268f2815d45f11417"
DEVELOPMENT = HERE / "beat_development.json"
TRANSFER = HERE / "beat_transfer.json"
PLAN = "d0dc67419339794dc22df534f7a0f45fd5febc21"


def eligibility(train, test):
    if len(train) < model.CAL_ROWS:
        return "few_calibration"
    if len(test) < model.TEST_ROWS:
        return "few_test"
    return "eligible"


def coverage(records):
    """Count all available blocks, including records with too little support."""
    return {
        "people": len(records),
        "status": dict(Counter(eligibility(*pair) for pair in records)),
        **{
            label: {
                "triggers": sum(b[i].triggers for b in records),
                "available": sum(b[i].available for b in records),
                "complete": sum(len(b[i]) for b in records),
            }
            for i, label in enumerate(("calibration", "test"))
        },
    }


def supported(records):
    return [pair for pair in records if eligibility(*pair) == "eligible"]


def aggregate(scores, comparator):
    if not scores:
        return {"people": 0, "rows": 0}
    # One error per participant before any between-person operation.
    counts = [len(row["fresh"]) for row in scores]
    values = {k: np.array([r[k].mean() for r in scores]) for k in scores[0]}
    return {
        "people": len(scores),
        "rows": sum(counts),
        "min_rows": min(counts),
        "max_rows": max(counts),
        "mae_ms": {k: float(v.mean()) for k, v in values.items()},
        "comparator": comparator,
        "difference_ms": model.paired(values["fresh"], values[comparator]),
    }


def score(records, settings):
    people = supported(records)
    errors = [model.losses(fit, test, settings) for fit, test in people]
    regular = []
    for (_, test), row in zip(people, errors, strict=True):
        subset = test.regular()
        if subset.sum() >= model.TEST_ROWS:
            regular.append({key: a[subset] for key, a in row.items()})
    return {
        "coverage": coverage(records),
        "all": aggregate(errors, settings["comparator"]),
        "restricted": aggregate(regular, settings["comparator"]),
    }


def develop(folder, fetch=False):
    keys, read = beat_source.release(folder, "fantasia", fetch=fetch)
    records, fractions = [], []
    for key in keys:
        signal, beats, fs = read(key)
        train, test = model.rows(signal, beats, fs)
        records.append((train, test))
        fraction = model.descriptive_modulation(signal, fs, train)
        if fraction is not None:
            fractions.append(fraction)
    pairs = supported(records)
    hist, table_h = model.tune(pairs, "history")
    aug, table_a = model.tune(pairs, "fresh")
    persistence = np.mean([np.abs(test.target - test.last).mean() for _, test in pairs])
    best = min(r["mae"] for r in table_h)
    settings = {
        "history": hist,
        "augmented": aug,
        "comparator": "history" if best < persistence else "persistence",
    }
    return {
        "plan": PLAN,
        "manifest": beat_source.MANIFESTS["fantasia"],
        "settings": settings,
        "selection_mae_ms": {"history": table_h, "augmented": table_a},
        "development": score(records, settings),
        "descriptive": {
            "people": len(fractions),
            "omitted": len(keys) - len(fractions),
            "fraction_q25_q50_q75": np.quantile(fractions, [0.25, 0.5, 0.75]).tolist() if fractions else [],
        },
        "age_groups": {
            group: score(
                [record for k, record in zip(keys, records, strict=True) if k[2] == code], settings
            )
            for code, group in (("o", "older"), ("y", "younger"))
        },
    }


def gates(primary):
    if not primary["people"]:
        return {"eligible": False}
    effect = primary["difference_ms"]
    mae = primary["mae_ms"]
    return {
        "eligible": primary["people"] >= 18,
        "at_least_one_ms": effect["mean"] <= -1.0,
        "upper_below_zero": effect["ci95"][1] < 0,
        "win_at_least_twelve": effect["win"] >= 12,
        "beats_persistence": mae["fresh"] < mae["persistence"],
        "beats_delayed": mae["fresh"] < mae["delayed"],
    }


def score_lead(folder, settings, lead, fetch):
    keys, read = beat_source.release(folder, "cebsdb", lead=lead, fetch=fetch)
    basal, repeat = [], []
    for key in keys:
        if not key.startswith("b"):
            continue
        train, test = model.rows(*read(key))
        basal.append((train, test))
        _, later = model.rows(*read("p" + key[1:]))
        repeat.append((train, later))
    return {"basal": score(basal, settings), "later": score(repeat, settings)}


def transfer(folder, decisions, fetch=False):
    """No new model selection, signal tuning or participant-specific exclusions."""
    if decisions["plan"] != PLAN or decisions["manifest"] != beat_source.MANIFESTS["fantasia"]:
        raise ValueError("Wrong development lock")
    settings = decisions["settings"]
    primary = score_lead(folder, settings, 0, fetch)
    criteria = gates(primary["basal"]["all"])
    return {
        "plan": PLAN,
        "manifest": beat_source.MANIFESTS["cebsdb"],
        "settings": settings,
        "primary_lead": "I",
        **primary,
        "lead_ii": score_lead(folder, settings, 1, fetch),
        "criteria": criteria,
        "encouraging": all(criteria.values()),
    }


def rounded(obj):
    if isinstance(obj, float):
        return round(obj, 8)
    if isinstance(obj, list):
        return [rounded(v) for v in obj]
    if isinstance(obj, dict):
        return {k: rounded(v) for k, v in obj.items()}
    return obj


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=["develop", "transfer"])
    parser.add_argument("source", type=Path)
    parser.add_argument("--fetch", action="store_true")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.stage == "develop":
        path = DEVELOPMENT
        result = develop(args.source, args.fetch)
    else:
        path = TRANSFER
        document = DEVELOPMENT.read_text()
        if hashlib.sha256(document.encode("utf-8")).hexdigest() != DEVELOPMENT_DIGEST:
            raise SystemExit("The locked development report changed")
        result = transfer(args.source, json.loads(document), args.fetch)
    raw = json.dumps(rounded(result), indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    if args.check:
        if path.read_text() != raw:
            raise SystemExit("Aggregate mismatch in " + path.name)
        print("Verified", path.name)
    elif args.write:
        path.write_text(raw)
        print("Saved", path.name)
    else:
        print(raw, end="")


if __name__ == "__main__":
    main()
