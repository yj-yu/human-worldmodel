"""Check fixed within-person oxygen contrasts on another wind-tunnel study.

External source: Yamashita, Ly, Smallcombe and Havenith (2024), CC BY-SA
4.0, 10.17028/rd.lboro.25895398.v1. The derived aggregate report carries
the same license. Only selected rows and complete contrasts are used.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import statistics
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import wind_train as fit
else:
    import wind_train as fit

DIGEST = "ea948595c5d67e0c404d9389c0de361e470060a354e81b9dc0318447488d3e7b"
RESULTS = fit.DIRECTORY / "wind_external.json"
WINDS = (2, 4, 6)
METHODS = ("ignored", "symmetric", "directed")
SEED = 1729
DRAWS = 10_000


@dataclass(frozen=True)
class Cell:
    person: int | str
    u: float
    speed: float
    change: float
    raw: float


def paired(rows, gait):
    fields = list(next(rows))
    reading = fields.index("VO2 (ml/kg/min)" if gait == "run" else "VO2_ml.kg.min")
    if [n.lower() for n in fields[1:4]] != [
        "id",
        "selected",
        "runningspeed" if gait == "run" else "walkingspeed",
    ]:
        raise ValueError("Unexpected subject columns")
    cells = {}
    speeds = {}
    selected = 0
    for row in rows:
        if row[2] != 1:
            continue
        selected += 1
        who, v, direction, u = row[1], row[3], row[5], row[6]
        if (
            who is None
            or not fit.finite(v)
            or v <= 0
            or direction not in (1, 2)
            or u not in (0, *WINDS)
            or row[7] != (u if direction == 1 else -u)
        ):
            raise ValueError("Unexpected test inputs")
        if speeds.setdefault(who, v) != v:
            raise ValueError("Treadmill speed changed within a test")
        key = who, direction, u
        if key in cells:
            raise ValueError("Duplicate selected measurement")
        cells[key] = row[reading]
    sides = {1: [], 2: []}
    pairs = []
    for who, v in speeds.items():
        for u in WINDS:
            matches = []
            for direction in (1, 2):
                y = cells.get((who, direction, u))
                base = cells.get((who, direction, 0))
                if not (fit.finite(y) and fit.finite(base)):
                    continue
                change = Cell(who, u if direction == 1 else -u, v / 3.6, y - base, y)
                sides[direction].append(change)
                matches.append(change)
            if len(matches) == 2:
                front, back = matches
                pairs.append(
                    Cell(
                        who,
                        u,
                        v / 3.6,
                        front.change - back.change,
                        front.raw - back.raw,
                    )
                )
    counts = {
        "people": len(speeds),
        "rows": selected,
        "finite": sum(fit.finite(y) for y in cells.values()),
        "matched_speeds": len(pairs),
    }
    return counts, pairs, sides


def predicted(cell, coefficients, method, paired_change, equivalent=fit.EQUIVALENT):
    if method == "ignored":
        return 0.0
    if method not in METHODS:
        raise ValueError("Unknown comparator")

    def one(u):
        return fit.oxygen(
            u, cell.speed, coefficients, method == "symmetric", equivalent
        )

    return one(cell.u) - (one(-cell.u) if paired_change else 0.0)


def by_person(rows, fn):
    groups = defaultdict(list)
    for cell in rows:
        groups[cell.person].append(fn(cell))
    return np.array([statistics.fmean(g) for g in groups.values()])


def score(rows, coefficients, paired_change=True, equivalent=fit.EQUIVALENT, raw=False):
    """First average over usable speeds within a person, then over people."""

    def outcome(r):
        return r.raw if raw else r.change

    truth = by_person(rows, outcome)
    if not len(truth):
        raise ValueError("No matched observations")
    fields = {
        "people": len(truth),
        "contrasts": len(rows),
        "observed": float(truth.mean()),
    }
    errors = {}
    for method in METHODS:

        def estimate(r, method=method):
            return predicted(r, coefficients, method, paired_change, equivalent)

        delta = by_person(rows, estimate) - truth
        absolute = by_person(rows, lambda r: abs(estimate(r) - outcome(r)))
        fields[method] = {
            "mean": float(truth.mean() + delta.mean()),
            "bias": float(delta.mean()),
            "mae": float(absolute.mean()),
        }
        errors[method] = absolute
    for ref in ("ignored", "symmetric"):
        diff = errors["directed"] - errors[ref]
        fields["directed-" + ref] = {
            "mae_difference": float(diff.mean()),
            "improved": int(np.sum(diff < 0)),
        }
    return fields


def complete(cells):
    records = defaultdict(set)
    for v in cells:
        records[v.person].add(v.u)
    return [v for v in cells if records[v.person] == set(WINDS)]


def bootstrap(contrasts, rows, coefficients, draws=DRAWS):
    """Refit only on Milan, vectorized over independent draws of participants."""
    groups = defaultdict(list)
    for r in rows:
        groups[r.person].append(r)
    if not groups or any(len(v) != len(WINDS) for v in groups.values()):
        raise ValueError("Bootstrap requires complete running contrasts")
    exposure = np.array(
        [
            [v.speed * v.u**2 * 60 / fit.EQUIVALENT for v in block]
            for block in groups.values()
        ]
    )
    observed = np.array([[v.change for v in block] for block in groups.values()])
    rng = np.random.default_rng(SEED)
    idx = rng.integers(len(groups), size=(draws, len(groups)))

    def interval(slope):
        prediction = exposure[idx] * np.reshape(slope, (-1, 1, 1))
        target = observed[idx]
        differences = (np.abs(prediction - target) - np.abs(target)).mean(axis=(1, 2))
        return np.quantile(differences, [0.025, 0.975]).tolist()

    fixed = interval(coefficients["front"] - coefficients["back"])
    stats = [fit.contributions(contrasts, k) for k in fit.DIRECTIONS]
    names = sorted({r.person for r in contrasts})
    xy = np.array([[s[k] for k in names] for s in stats])
    if not np.allclose(
        xy.sum(axis=1)[:, 0] / xy.sum(axis=1)[:, 1],
        [coefficients[k] for k in fit.DIRECTIONS],
        rtol=0,
        atol=1e-11,
    ):
        raise ValueError("Refit disagrees with locked coefficients")
    train_index = rng.integers(len(names), size=(draws, len(names)))
    totals = xy[:, train_index, :].sum(axis=2)
    b = totals[:, :, 0] / totals[:, :, 1]
    return {
        "draws": draws,
        "seed": SEED,
        "fixed": fixed,
        "two_sample": interval(b[0] - b[1]),
    }


def evaluate(conditions, coefficients, training=None):
    counts, pairs, sides = conditions
    primary = training is not None
    rows = complete(pairs) if primary else pairs
    out = {
        "screening": counts,
        "paired": score(rows, coefficients),
        "speeds": {
            str(u): score([r for r in pairs if r.u == u], coefficients) for u in WINDS
        },
        "sides": {
            k: score(sides[i], coefficients, paired_change=False)
            for i, k in enumerate(fit.DIRECTIONS, 1)
        },
    }
    if primary:
        out["paired"]["interval"] = bootstrap(training, rows, coefficients)
        out["sensitivity"] = {
            "unadjusted": score(rows, coefficients, raw=True),
            **{str(k): score(rows, coefficients, equivalent=k) for k in (19.6, 21.1)},
        }
    return out


def frozen():
    source = fit.MODEL.read_bytes()
    if hashlib.sha256(source).hexdigest() != DIGEST:
        raise ValueError("Model changed from the analysis version")
    return json.loads(source)["gaits"]


def run(root, download=False):
    model = frozen()
    training = fit.load_development(root, download)["run"]["cost"]
    book = fit.workbook(root, fit.LOUGHBOROUGH, download)
    try:
        return {
            "license": "CC BY-SA 4.0",
            "credit": "Yamashita, Ly, Smallcombe and Havenith (2024). Changes, predictions and aggregate comparisons.",
            "doi": fit.LOUGHBOROUGH,
            "paper": "10.1152/japplphysiol.00159.2024",
            "source_sha256": fit.FILES[fit.LOUGHBOROUGH][2],
            "trained_model": DIGEST,
            "unit": "mL/kg/min",
            "gaits": {
                g: evaluate(
                    paired(book[g.upper()].values, g),
                    model[g]["cost"]["coefficients"],
                    training if g == "run" else None,
                )
                for g in fit.GAITS
            },
        }
    finally:
        book.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument(
        "--download",
        action="store_true",
        help="Download the CC BY and CC BY-SA source files if absent",
    )
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = run(args.directory, args.download)
    text = fit.canonical(result)
    if args.check:
        if RESULTS.read_text(encoding="utf-8") != text:
            raise SystemExit("External results changed")
    else:
        RESULTS.write_text(text, encoding="utf-8")
    for g, report in result["gaits"].items():
        print(g, report["screening"], report["paired"])


if __name__ == "__main__":
    main()
