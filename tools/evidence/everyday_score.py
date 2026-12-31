"""Compare frozen exercise and refitted HARTH detectors on unseen people.

Run fit without an external path, record the artifact hash, then evaluate.
No selected results or subject-level arrays are read from disk.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import effort_onset_score as earlier
    from . import everyday_model as m
else:
    import effort_onset_score as earlier
    import everyday_model as m

d = m.d
data = m.data
SEED = 68101
mean = earlier.base.group_mean
PERSONAL = ("now_back", "now_pair", "now_network")


def development(grids, models=None):
    """Every development score comes from a fit excluding its person."""
    values = {
        s: {name: np.full(len(t), np.nan) for name in m.KEYS} for s, t in grids.items()
    }
    for j in range(data.PEOPLE[data.TRAIN]):
        fit = m.train(grids[0], j) if models is None else models[str(j)]
        for shift, t in grids.items():
            take = t.person == j
            for key, z in m.predict(fit, t.bins[take]).items():
                values[shift][key][take] = z
    return values


def calibrated(rows, scores):
    """Past annotation only. Discard all windows straddling 600 seconds."""
    before = rows.stop <= 600_000_000
    after = rows.start >= 600_000_000
    selected = np.zeros(len(rows), bool)
    values = {name: np.full(len(rows), np.nan) for name in PERSONAL}
    for person in np.unique(rows.person):
        prior = before & (rows.person == person)
        test = after & (rows.person == person)
        if prior.sum() < 10 or test.sum() < 10:
            continue
        selected |= test
        for name in PERSONAL:
            raw = scores[name]
            adjustment = m.intercept(
                raw[prior], rows.event[prior], np.ones(prior.sum()), penalty=2.0
            )
            values[name][test] = raw[test] + adjustment
    if len(np.unique(rows.person[selected])) < 5:
        return None
    out = {}
    for name, logits in values.items():
        out[name] = scores[name][selected]
        out[name + "_adapted"] = logits[selected]
    return rows.select(selected), out


def subgroups(rows, p):
    out = {}
    for name, take in zip(d.GROUPS, rows.tags.T, strict=True):
        n = len(np.unique(rows.person[take]))
        if n < 5:
            out[name] = None
        else:
            out[name] = {
                "n": int(take.sum()),
                "people": n,
                "hits": int(np.sum(p[take] >= 0.5)),
                "predicted": float(mean(p[take], rows.person[take]).mean()),
            }
    return out


def metrics(rows, logits):
    y = rows.event
    who = rows.person
    loss = {}
    result = {}
    for key, z in logits.items():
        if z.shape != y.shape or not np.isfinite(z).all():
            raise ValueError("Missing predictions")
        p = m.sigmoid(z)
        loss[key] = mean((p - y) ** 2, who)
        result[key] = {
            "brier": float(loss[key].mean()),
            "logloss": float(mean(np.logaddexp(0, z) - y * z, who).mean()),
            "ap": earlier.ap(p, y),
            "predicted": float(mean(p, who).mean()),
            "calibration": earlier.previous.calibration(p, y, who),
            "call": earlier.decision(
                rows, p, 15 if key.startswith("later_") else 0, 0.5
            ),
            "groups": subgroups(rows, p),
        }
    for key, score in result.items():
        if key.endswith("_adapted"):
            comparators = [key.removesuffix("_adapted")]
        elif key.startswith("later_"):
            comparators = ["now_" + key[6:], "later_back", "later_pair"]
        else:
            comparators = [
                "constant",
                "now_frozen",
                "now_offset",
                "now_back",
                "now_pair",
            ]
        score["vs"] = {
            k: data.paired(loss[key] - loss[k], SEED)
            for k in comparators
            if k in loss and k != key
        }
    return {
        "n": len(rows),
        "people": len(np.unique(who)),
        "events": int(y.sum()),
        "observed": float(mean(y, who).mean()),
        "multiple": int(rows.tags[:, 0].sum()),
        "latency": earlier.latency(rows, y, 0),
        "methods": result,
    }


def report(develop, external, raw, digest, folds=None):
    train, info = develop
    test, check = external
    model = json.loads(raw)
    if (
        sha256(raw).hexdigest() != digest
        or model["plan"] != data.PLAN
        or model["development"] != data.SHA[data.TRAIN]
        or model["exercise"] != m.FROZEN
    ):
        raise ValueError("Unexpected frozen fit")
    fits = development(train, folds)
    trial = {k: m.predict(model, t.bins) for k, t in test.items()}
    out = {
        "format": "hwm.everyday-results.v1",
        "plan": data.PLAN,
        "seed": SEED,
        "digest": digest,
    }
    for name, grids, scores, detail in (
        ("development", train, fits, info),
        ("external", test, trial, check),
    ):
        out[name] = {
            "clock": detail,
            "base": metrics(grids[0], scores[0]),
            "shifted": metrics(grids[5], scores[5]),
        }
    subset = calibrated(test[0], trial[0])
    out["personal"] = metrics(*subset) if subset else None
    return out


def summary(result):
    for cohort in ("development", "external"):
        for grid in ("base", "shifted"):
            row = result[cohort][grid]
            print(
                cohort, grid, row["people"], row["events"], "of", row["n"], flush=True
            )
            for key, v in row["methods"].items():
                print(
                    key,
                    *(f"{v[k]:.6f}" for k in ("predicted", "brier", "logloss", "ap")),
                    v["call"]["tp"],
                    v["call"]["fp"],
                )
            print("Back vs frozen", row["methods"]["now_back"]["vs"]["now_frozen"])
    if result["personal"]:
        for key in PERSONAL:
            print(key, result["personal"]["methods"][key + "_adapted"]["vs"][key])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("train", type=Path)
    parser.add_argument("--external", type=Path)
    parser.add_argument(
        "--digest", help="SHA-256 of the fit saved before opening the external archive"
    )
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if bool(args.external) != bool(args.digest):
        parser.error("Give --external and --digest together")
    develop = d.read(args.train, data.TRAIN)
    if args.external is None:
        raw = m.encode(m.train(develop[0][0])).encode()
        if args.write:
            m.PATH.write_bytes(raw)
        print("SHA-256", sha256(raw).hexdigest())
    else:
        raw = m.PATH.read_bytes()
        if sha256(raw).hexdigest() != args.digest:
            raise ValueError("Fit digest mismatch")
        result = report(develop, d.read(args.external, data.EXTERNAL), raw, args.digest)
        summary(result)
        if args.write:
            m.RESULT.write_text(m.encode(result), encoding="utf-8")


if __name__ == "__main__":
    main()
