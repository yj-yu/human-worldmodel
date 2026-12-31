"""Participant-balanced results for current and future activity identification."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import daily_posture_model as m
    from .effort_score import group_mean
else:
    import daily_posture_model as m
    from effort_score import group_mean

d = m.d
data = m.data
SEED = 69101
NOW = ("back_raw", "back", "pair_raw", "pair")
NEXT = ("carry", "transition", "future_raw", "future")


def reliability(confidence, correct, who):
    """Combine adjacent bins without inspecting correctness."""
    edges = [0.0]
    for j in range(1, 11):
        right = j / 10
        take = (confidence >= edges[-1]) & ((confidence < right) | (j == 10))
        if len(np.unique(who[take])) >= 5:
            edges.append(right)
    if len(edges) == 1:
        raise ValueError("Too few people")
    edges[-1] = 1.0
    w = m.weights(who)
    out = []
    for i, hi in enumerate(edges[1:]):
        lo = edges[i]
        keep = (confidence >= lo) & ((confidence < hi) | (hi == 1))
        out.append(
            {
                "lo": lo,
                "hi": hi,
                "n": int(keep.sum()),
                "people": len(np.unique(who[keep])),
                "mass": float(w[keep].sum() / len(w)),
                "predicted": float(np.average(confidence[keep], weights=w[keep])),
                "observed": float(np.average(correct[keep], weights=w[keep])),
            }
        )
    return out


def supported(y, guess, who):
    counts = np.zeros((d.N, d.N), dtype=int)
    np.add.at(counts, (y, guess), 1)
    strata = []
    for j, activity in enumerate(d.ACTIVITY):
        keep = y == j
        n = len(np.unique(who[keep]))
        if n < 5:
            strata.append(None)
        else:
            strata.append(
                {
                    "class": activity,
                    "people": n,
                    "n": int(keep.sum()),
                    "predictions": counts[j].tolist(),
                    "recall": float(counts[j, j] / keep.sum()),
                }
            )
    return strata


def stats(y, who, paths):
    truth = np.eye(d.N)[y]
    if len(np.unique(who)) < 5:
        return None
    if not len(y) or (y < 0).any():
        raise ValueError("Unscored target")
    values = {}
    losses = {}
    for key, p in paths.items():
        if (
            p.shape != truth.shape
            or not np.isfinite(p).all()
            or (p < 0).any()
            or not np.allclose(p.sum(axis=1), 1, rtol=1e-10, atol=1e-10)
        ):
            raise ValueError("Invalid probability simplex")
        loss = group_mean(((p - truth) ** 2).sum(axis=1), who)
        losses[key] = loss
        chosen = p.argmax(axis=1)
        hits = chosen == y
        conf = p.max(axis=1)
        surprise = -np.log(np.maximum(p[np.arange(len(y)), y], 1e-15))
        table = reliability(conf, hits, who)
        values[key] = {
            "brier": float(loss.mean()),
            "logloss": float(group_mean(surprise, who).mean()),
            "accuracy": float(group_mean(hits, who).mean()),
            "confidence": float(group_mean(conf, who).mean()),
            "calibration": table,
            "ece": sum(abs(r["predicted"] - r["observed"]) * r["mass"] for r in table),
            "classes": supported(y, chosen, who),
            "extra": {
                "run": int((chosen == 1).sum()),
                "cycle": int((chosen == 8).sum()),
                "mass": float(group_mean(p[:, 1] + p[:, 8], who).mean()),
            },
        }
    for key, v in values.items():
        v["vs"] = {
            other: data.paired(losses[key] - losses[other], SEED)
            for other in paths
            if other != key
        }
    return {"n": len(y), "people": len(np.unique(who)), "methods": values}


def score(rows, out):
    now = stats(rows.current, rows.person, {key: out[key] for key in NOW})
    result = {"now": now}
    eligible = rows.future >= 0
    stay = rows.current == rows.future
    for label, mask in (
        ("next", eligible),
        ("same", eligible & stay),
        ("changed", eligible & ~stay),
    ):
        result[label] = stats(
            rows.future[mask], rows.person[mask], {key: out[key][mask] for key in NEXT}
        )
    return result


def report(external, raw, digest):
    params = json.loads(raw)
    if (
        sha256(raw).hexdigest() != digest
        or params["plan"] != data.PLAN
        or params["development"] != data.SHA[data.TRAIN]
        or params["activity"] != list(d.ACTIVITY)
    ):
        raise ValueError("Wrong model release")
    rows, detail = external
    if not np.array_equal(
        np.unique(rows.person), np.arange(data.PEOPLE[data.EXTERNAL])
    ):
        raise ValueError("Incomplete external cohort")
    return {
        "format": "hwm.daily-posture-results.v1",
        "plan": data.PLAN,
        "digest": digest,
        "seed": SEED,
        "clock": detail,
        "inverse": {key: params[key]["inverse"] for key in m.NAMES},
        **score(rows, m.predict(params, rows.features)),
    }


def summary(result):
    for group in ("now", "next", "same", "changed"):
        row = result[group]
        if row is None:
            continue
        print(group, row["people"], row["n"])
        for key, v in row["methods"].items():
            print(
                key,
                *(
                    f"{v[k]:.6f}"
                    for k in ("accuracy", "confidence", "brier", "logloss", "ece")
                ),
            )
        if group != "now":
            print("Future vs carry", row["methods"]["future"]["vs"]["carry"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--train", type=Path)
    parser.add_argument("--external", type=Path)
    parser.add_argument("--digest")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if args.train and not args.external and not args.digest:
        rows, _ = d.read(args.train, data.TRAIN)
        models = {key: m.fit(rows, key) for key in m.NAMES}
        raw = m.encode(m.population(rows, models)).encode()
        print("SHA-256", sha256(raw).hexdigest())
        if args.write:
            m.PATH.write_bytes(raw)
    elif args.external and args.digest and not args.train:
        raw = m.PATH.read_bytes()
        if sha256(raw).hexdigest() != args.digest:
            raise ValueError("Fit digest mismatch")
        result = report(d.read(args.external, data.EXTERNAL), raw, args.digest)
        summary(result)
        if args.write:
            m.RESULT.write_text(m.encode(result), encoding="utf-8")
    else:
        parser.error("Provide --train alone, or --external and --digest")


if __name__ == "__main__":
    main()
