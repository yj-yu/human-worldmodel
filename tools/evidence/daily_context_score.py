"""Apply the 30-second activity mixtures once to the reused HAR70+ sample."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import daily_context_model as c
    from . import daily_context_verify as v
    from .daily_posture_score import group_mean
else:
    import daily_context_model as c
    import daily_context_verify as v
    from daily_posture_score import group_mean

SHA = "c577de5332848f2a17fed521bebd318579697b52420e65a438ec1ed6c0637291"
FREEZE = "c6280731722c6610e53413d29d8eeca14ca66eaa"
SEED = 70101
METHODS = c.EXPERTS + c.VARIANTS
data = c.data
PAIRS = (
    ("context", "transition"),
    ("context", "current"),
    ("context", "fixed"),
    ("online", "context"),
)


def model():
    raw = c.FIT.read_bytes()
    if sha256(raw).hexdigest() != SHA:
        raise ValueError("Unfrozen combination parameters")
    return json.loads(raw)


def selection(confidence, hit, who):
    """Condition the original person-balanced measure on retained intervals."""
    weight = c.m.weights(who) / len(who)
    out = {}
    for cutoff in (0.6, 0.8):
        keep = confidence >= cutoff
        coverage = float(weight[keep].sum())
        people = len(np.unique(who[keep]))
        out[str(cutoff)] = {
            "people": people,
            "n": int(keep.sum()),
            "coverage": coverage,
            "accuracy": float(weight[keep] @ hit[keep] / coverage)
            if people >= 5
            else None,
        }
    return out


def stats(y, who, paths, gates):
    people = len(np.unique(who))
    if people < 5 or len(y) != len(who) or np.any((y < 0) | (y >= 9)):
        raise ValueError("Invalid sample or group size")
    truth = np.eye(9)[y]
    values = {}
    loss = {}
    for k in METHODS:
        prob = paths[k]
        if (
            prob.shape != truth.shape
            or np.min(prob) < 0
            or not np.isfinite(prob).all()
            or not np.allclose(prob.sum(axis=1), 1, rtol=0, atol=1e-10)
        ):
            raise ValueError("Invalid probability estimate")
        hit = prob.argmax(axis=1) == y
        top = prob.max(axis=1)
        surprise = -np.log(np.maximum(prob[np.arange(len(y)), y], 1e-15))
        loss[k] = group_mean(np.square(prob - truth).sum(axis=1), who)
        values[k] = {
            "accuracy": float(group_mean(hit, who).mean()),
            "confidence": float(group_mean(top, who).mean()),
            "brier": float(loss[k].mean()),
            "logloss": float(group_mean(surprise, who).mean()),
            "select": selection(top, hit, who),
        }
        if k in c.VARIANTS:
            values[k]["weights"] = group_mean(gates[k], who).mean(axis=0).tolist()
    contrasts = {
        f"{left}-{right}": data.paired(loss[left] - loss[right], SEED)
        for left, right in PAIRS
    }
    return {"n": len(y), "people": people, "methods": values, "comparisons": contrasts}


def evaluate(rows, paths, gates):
    eligible = rows.future >= 0
    same = rows.current == rows.future
    report = {}
    for k, mask in (
        ("next", eligible),
        ("same", eligible & same),
        ("changed", eligible & ~same),
    ):
        report[k] = stats(
            rows.future[mask],
            rows.person[mask],
            {n: v[mask] for n, v in paths.items()},
            {n: v[mask] for n, v in gates.items()},
        )
    return report


def persistence(paths, rows):
    """Post hoc error analysis. Uses video labels only after prediction."""
    review = {}
    for key in METHODS:
        p = paths[key]
        takes = (
            (p.max(axis=1) >= 0.8) & (rows.future >= 0) & (rows.current != rows.future)
        )
        if len(np.unique(rows.person[takes])) < 5:
            continue
        guess = p[takes].argmax(axis=1)
        review[key] = {
            "n": len(guess),
            "correct": int((guess == rows.future[takes]).sum()),
            "matchesVideoNow": int((guess == rows.current[takes]).sum()),
            "matchesCarry": int((guess == paths["carry"][takes].argmax(axis=1)).sum()),
        }
    return review


def report(rows, starts, clock):
    params = model()
    if not np.array_equal(
        np.unique(rows.person), np.arange(data.PEOPLE[data.EXTERNAL])
    ):
        raise ValueError("Incomplete evaluation sample")
    if not np.all(starts[1:] | (rows.person[1:] == rows.person[:-1])):
        raise ValueError("Unmarked participant boundary")
    prob = c.component(c.base(), rows.features)
    rms = c.movement(rows.features)
    paths, gates = c.mix(params, prob, rms, starts)
    v.check_input(params, prob, rms, starts)
    scores = evaluate(rows, paths, gates)
    ref = json.loads(c.m.RESULT.read_bytes())
    if ref["clock"] != clock or ref["digest"] != c.BASE:
        raise ValueError("Evaluation data or prior models have changed")
    for key, group in scores.items():
        original = ref[key]
        if group["n"] != original["n"] or group["people"] != original["people"]:
            raise ValueError("Unexpected evaluation group")
        for name in c.EXPERTS:
            for metric in ("brier", "accuracy", "confidence", "logloss"):
                np.testing.assert_allclose(
                    group["methods"][name][metric],
                    original["methods"][name][metric],
                    atol=1e-13,
                    rtol=0,
                )
    return {
        "format": "hwm.daily-context-results.v1",
        "plan": c.PLAN,
        "freeze": FREEZE,
        "base": c.BASE,
        "digest": SHA,
        "archive": data.SHA[data.EXTERNAL],
        "clock": clock,
        "postHocChangedAt80": persistence(paths, rows),
        "runsWithInputs": int(starts.sum()),
        "seed": SEED,
        **scores,
    }


def summary(result):
    for key in ("next", "same", "changed"):
        group = result[key]
        print(key, group["people"], group["n"])
        for k in METHODS:
            r = group["methods"][k]
            print(
                k,
                *(
                    f"{r[f]:.6f}"
                    for f in ("accuracy", "confidence", "brier", "logloss")
                ),
            )
        for key, score in group["comparisons"].items():
            print(
                key,
                *(f"{score[f]:.6f}" for f in ("delta", "low", "high")),
                score["improved"],
            )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    result = report(*c.read(args.source, data.EXTERNAL))
    summary(result)
    if args.write:
        c.RESULT.write_text(c.m.encode(result), encoding="utf-8")
