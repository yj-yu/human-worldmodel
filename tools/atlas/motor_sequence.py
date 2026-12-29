"""Transfer frozen cue filters and test refits on people and orders held out together.

See MOTOR_SEQUENCE_PLAN.md. Run from the checkout with a cache directory outside it.
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from dataclasses import dataclass
import json
import math
from pathlib import Path

import numpy as np

if __package__:
    from . import motor_sequence_io as io
else:
    import motor_sequence_io as io

FRAMES, STEP, CUES = io.FRAMES, io.STEP, io.CUES
WINDOW = 12
STRENGTH = 10.0
TRANSFER = ("zero", "current", "clock", "swapped", "fixed", "learned")
REFITS = ("clock", "current", "pooled", "fixed", "learned")
TARGETS = ("handFoot", "leftRightHand", "leftRightFoot")
CONTRASTS = np.array([[0.5, 0.5, -0.5, -0.5], [1, -1, 0, 0], [0, 0, 1, -1]], dtype=float)
TIMES = np.arange(FRAMES, dtype=int) * STEP
PLAN = "f7c31eb38511ff8e844a6f09f820b6eebbf35c65"


def code(order, times, shift=0):
    """Assign zero outside blocks and 1 to 5 within. All inputs are integer tenths."""
    out = np.zeros_like(times, dtype=int)
    for start, length, cue in order:
        out[(times >= start + shift) & (times < start + length)] = CUES.index(cue) + 1
    return out


def eligible(order):
    keep = np.ones(FRAMES, dtype=bool)
    for start, length, cue in order:
        if cue == "Tongue":
            keep[(TIMES >= start) & (TIMES < start + length + 350)] = False
    return keep


def balanced(order):
    return Counter(event[2] for event in order) == Counter(dict.fromkeys(CUES, 2))


def legacy_inputs(order, shift=0):
    # Evaluate the original 2.5 s lags at actual times, even between MSC samples.
    codes = code(order, TIMES[:, None] - 25 * np.arange(14), shift)
    flat = np.array([0, 1, 1, 2, 2, 0])[codes]
    return np.eye(4)[flat][:, :, 1:]


def support(model):
    inputs = io.mt.history(np.array(model["indicators"]), 10)
    counts = Counter()
    for row, n in zip(inputs, model["visits"][0]["people"], strict=True):
        if n:
            counts[row.tobytes()] += int(n)
    if len(counts) != 40 or sum(counts.values()) != 1771:
        raise ValueError("Unexpected first-visit history counts")
    return counts


def old_predictions(model, x):
    weights = model["weights"]

    def apply(key, design):
        b = np.array(weights[key])
        return b[0] + design.reshape(FRAMES, -1) @ b[1:]

    # A pure timing baseline. Look up the *old* repeating schedule at MSC times.
    stamps = (TIMES[:, None] - 25 * np.arange(10)) // 25
    clock = np.array(model["indicators"])[np.maximum(0, stamps)] * (stamps >= 0)[:, :, None]
    return {
        "zero": np.zeros((FRAMES, 4)),
        "current": apply("current", x[:, 0]),
        "fixed": apply("fixed", np.einsum("tlc,l->tc", x, model["kernel"])),
        "learned": apply("learned", x[:, :10]),
        "clock": apply("learned", clock),
        "swapped": apply("learned", x[:, :10, [1, 0, 2]]),
    }


def people(values):
    return {"people": len(values), "quartiles": io.mt.quartiles(values) if len(values) else None}


def scores(scans, predictions, masks, methods, contrast=0, sensitivity=False):
    """Compute errors within subject. One participant is one summary unit."""
    field = "sensitivity" if sensitivity else "observed"
    y = np.stack([getattr(s, field) for s in scans]) @ CONTRASTS[contrast]
    yhat = {name: predictions[name] @ CONTRASTS[contrast] for name in methods}
    who = np.array([s.person for s in scans])
    errors = defaultdict(list)
    correlations = defaultdict(list)
    frames = []
    for i in sorted(set(who)):
        select = masks & (who == i)[:, None]
        if not select.any():
            continue
        obs = y[select]
        frames.append(int(obs.size))
        for method, pred in yhat.items():
            fit = pred[select]
            if not (np.isfinite(fit).all() and np.isfinite(obs).all()):
                raise ValueError("An eligible frame has a missing value")
            errors[method].append(io.mt.error(obs, fit))
            if np.ptp(fit) > 0 and np.ptp(obs) > 0:
                correlations[method].append(float(np.corrcoef(obs, fit)[0, 1]))

    def gain(k):
        diff = np.array(errors[k]) - np.array(errors["learned"])
        return {
            **people(diff),
            "improved": int((diff > 0).sum()),
            "worse": int((diff < 0).sum()),
            "tied": int((diff == 0).sum()),
        }

    return {
        "people": len(frames),
        "frames": sum(frames),
        "perPerson": [min(frames), max(frames)] if frames else None,
        "rmse": {k: people(errors[k])["quartiles"] for k in methods},
        "r": {k: people(correlations[k]) for k in methods},
        "paired": {k: gain(k) for k in methods if k != "learned"},
    }


def transfer(scans, model):
    orders = [s.order for s in scans]
    counts = support(model)
    seen = {
        order: np.array([counts[row.tobytes()] for row in legacy_inputs(order)[:, :10]])
        for order in set(orders)
    }
    present = np.stack([seen[k] > 0 for k in orders])
    valid = np.stack([s.keep & eligible(s.order) for s in scans])
    representative = np.array([balanced(k) for k in orders])[:, None]

    def predict(shift):
        forecasts = {k: old_predictions(model, legacy_inputs(k, shift)) for k in set(orders)}
        return {name: np.stack([forecasts[k][name] for k in orders]) for name in TRANSFER}

    fixed = predict(0)

    def score(mask):
        return scores(scans, fixed, mask, TRANSFER)

    results = {
        "main": score(valid),
        "support": {
            "histories": len(counts),
            "fractionOutside": round(float((valid & ~present).sum() / valid.sum()), 8),
            "inside": score(valid & present),
            "outside": score(valid & ~present),
        },
        "motionOnset": scores(scans, predict(STEP), valid, TRANSFER),
        "balanced": score(valid & representative),
        "withoutMotionRegressors": scores(scans, fixed, valid, TRANSFER, sensitivity=True),
    }
    return results, fixed, valid


def response():
    t = np.arange(16) * STEP / 10

    def gamma(k):
        return t ** (k - 1) * np.exp(-t) / math.factorial(k - 1)

    h = gamma(6) - gamma(16) / 6
    return h / h.sum()


def design(codes, method):
    if method == "pooled":
        cues = np.eye(4)[np.array([0, 1, 1, 2, 2, 3])[codes], 1:]
    else:
        cues = np.eye(6)[codes, 1:]
    if method == "current":
        x = cues
    elif method == "fixed":
        x = np.einsum("tlc,l->tc", io.mt.history(cues, 16), response())
    elif method in ("learned", "pooled"):
        x = io.mt.history(cues, WINDOW).reshape(len(cues), -1)
    else:
        raise ValueError("Unknown refit method")
    return np.column_stack([np.ones(len(codes)), x])


def blocks(scans, ignore_times=False):
    """Each test block includes all repeats by the person on that schedule."""

    def pattern(order):
        return tuple(x[2] for x in order) if ignore_times else order

    who = np.array([s.person for s in scans])
    indices = defaultdict(list)
    for i, s in enumerate(scans):
        indices[pattern(s.order)].append(i)
    for rows in indices.values():
        same = np.zeros(len(scans), dtype=bool)
        same[rows] = True
        for person in sorted(set(who[rows])):
            yield (who != person) & ~same, (who == person) & same


@dataclass
class Fit:
    weights: dict
    gram: np.ndarray
    cross: np.ndarray
    forecasts: dict
    folds: int
    training: list[int]


def solve(gram, cross, strength):
    if strength:
        regularized = gram + strength * np.diag([0.0] + [1.0] * (len(gram) - 1))
        return np.linalg.solve(regularized, cross)
    if np.linalg.matrix_rank(gram) != gram.shape[0]:
        raise ValueError("Expected full-rank fixed or current design")
    return np.linalg.solve(gram, cross)


def crossfit(scans, ignore_times=False):
    folds = list(blocks(scans, ignore_times))
    if not np.all(np.sum([test for _, test in folds], axis=0) == 1):
        raise ValueError("A held-out run must be predicted exactly once")
    keep = np.stack([s.keep for s in scans])
    y = np.stack([s.observed for s in scans])
    valid = np.where(keep[:, :, None], y, 0.0)
    out = {k: np.full_like(y, np.nan) for k in REFITS}
    weights = {}
    for train, test in folds:
        n = keep[train].sum(axis=0)
        if np.any(keep[test] & (n == 0)):
            raise ValueError("Clock model has an unsupported test index")
        out["clock"][test] = valid[train].sum(axis=0) / np.maximum(n[:, None], 1)
    for method in REFITS[1:]:
        designs = {order: design(code(order, TIMES), method) for order in {s.order for s in scans}}
        x = np.stack([designs[s.order] for s in scans])
        columns = x.transpose(0, 2, 1)
        # Per-run cross products allow exact exclusion of any set of runs.
        xx = columns @ (x * keep[:, :, None])
        xy = columns @ valid
        penalty = STRENGTH if method in ("learned", "pooled") else 0.0
        for train, test in folds:
            b = solve(xx[train].sum(axis=0), xy[train].sum(axis=0), penalty)
            out[method][test] = x[test] @ b
        weights[method] = solve(xx.sum(axis=0), xy.sum(axis=0), penalty)
        if method == "learned":
            gram = xx.sum(axis=0)
            cross = xy.sum(axis=0)
    return Fit(weights, gram, cross, out, len(folds), [int(train.sum()) for train, _ in folds])


def refit_scores(scans, fit):
    masks = np.stack([s.keep for s in scans])
    return {
        "folds": fit.folds,
        "trainingRuns": [min(fit.training), max(fit.training)],
        **{name: scores(scans, fit.forecasts, masks, REFITS, contrast=i) for i, name in enumerate(TARGETS)},
    }


def describe(scans):
    sites = np.array([s.sites for s in scans])
    retained = np.array([s.keep.sum() for s in scans])
    orders = defaultdict(set)
    for s in scans:
        orders[s.order].add(s.person)
    return {
        "people": len({s.person for s in scans}),
        "runs": len(scans),
        "schedules": len(orders),
        "cueOrders": len({tuple(c for _, _, c in k) for k in orders}),
        "timings": len({tuple(a for a, _, _ in k) for k in orders}),
        "shown": sum(len(g) >= 5 for g in orders.values()),
        "balanced": sum(balanced(s.order) for s in scans),
        "candidateFrames": len(scans) * FRAMES,
        "kept": int(retained.sum()),
        "perRun": [int(retained.min()), int(retained.max())],
        "minSites": sites.min(axis=0).tolist(),
        "maxSites": sites.max(axis=0).tolist(),
    }


def analysis(scans):
    primary, old, eligible_frames = transfer(scans, io.frozen())
    fit = crossfit(scans)
    summary = {
        "dataset": "OpenNeuro ds000224 1.0.3",
        "derivative": "fMRIPrep 22.0.2",
        "doi": "10.18112/openneuro.ds000224.v1.0.3",
        "plan": PLAN,
        "sourceSha256": io.MANIFEST,
        "frozenSha256": io.FROZEN,
        "unit": "adjusted BOLD contrast in percentage points",
        "quartiles": [25, 50, 75],
        "improvement": "comparator RMSE minus learned RMSE within person",
        "intervalSeconds": STEP / 10,
        "frames": FRAMES,
        "cueOrder": list(CUES),
        "sample": describe(scans),
        "frozen": primary,
        "refit": refit_scores(scans, fit),
        "exploratoryExcludingCueOrderIgnoringTiming": refit_scores(scans, crossfit(scans, True)),
    }
    return summary, fit, old, eligible_frames


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="External data cache, up to 35 GB of transfers")
    parser.add_argument(
        "--download", action="store_true", help="Allow public S3 downloads of missing files"
    )
    parser.add_argument(
        "--refresh", action="store_true", help="Read source BOLD files even if decoded samples exist"
    )
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    scans, screening = io.select(io.load(args.folder, args.download, args.refresh))
    summary, fit, forecasts, eligible_frames = analysis(scans)
    summary["sample"].update(screening)
    if __package__:
        from . import motor_sequence_browser as viewer
    else:
        import motor_sequence_browser as viewer
    files = {
        io.HERE / "motor_sequence_results.json": json.dumps(summary, indent=2, allow_nan=False) + "\n",
        **viewer.artifacts(scans, summary, fit, forecasts, eligible_frames),
    }
    for path, value in files.items():
        if args.write:
            path.write_text(value, encoding="utf8")
        elif value != path.read_text(encoding="utf8"):
            raise SystemExit(f"Update {path.name}")
    print("Checked the frozen comparison and participant/order exclusions", summary["sample"])
    for name, scoreset in (
        ("Frozen", summary["frozen"]["main"]),
        ("Refitted", summary["refit"]["handFoot"]),
    ):
        print(name, scoreset["frames"], scoreset["paired"]["fixed"])


if __name__ == "__main__":
    main()
