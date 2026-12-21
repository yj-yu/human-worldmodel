"""How much older history survives the artificial outage as a small summary?

Runs all five refits and the two earlier controls. No participant predictions
or state vectors are written. See STATE_PROTOCOL.md for the fixed contrasts.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import state_forward as q
    from . import state_review as review
    from . import state_train as train
    from . import stream_score as score
else:
    import state_forward as q
    import state_review as review
    import state_train as train
    import stream_score as score

s, h, f, t = q.s, q.h, q.f, train.t
S, W = s.STREAM, s.WINDOW
TARGET = s.HERE / "state_results.json"
PREVIOUS = s.HERE / "stream_results.json"
PRIMARY = "stream_minus_summary"
SEEDS = [str(j) for j in s.m.SEEDS]


def verify_training(brno, original, fits):
    if json.loads(s.MANIFEST.read_bytes()) != t.describe(brno, original):
        raise ValueError("Original fits changed")
    if json.loads(h.MANIFEST.read_bytes()) != train.describe(brno, fits):
        raise ValueError("Summary fits changed")


def folds(cohort, external):
    for k in [7] if external else range(7):
        group = [ss for ss in cohort if k == 7 or ss.person % 7 == k]
        yield k, group


def group_predictions(training, sessions, original, fits, k, index, checks):
    mask = f.recoverable(sessions, index)
    issue = index.subset(mask)
    window = h.window(sessions, index)
    masked = q.subset(window, mask)

    direct = review.verify(sessions, index, window.prefix)
    for key, delta in direct.items():
        checks[key] = max(checks.get(key, 0.0), delta)
    # Enforce equality of all input channels (including hidden diary,
    # ages and missingness), independently of model predictions.
    stream, last = s.history(sessions, index, True)
    x, summary = window.history("summary")
    np.testing.assert_array_equal(last, summary)
    np.testing.assert_array_equal(
        x, stream[index.session[:, None], index.step[:, None] + np.arange(-s.STEP, 0)]
    )

    result = {name: {} for name in ["ordinary", *f.RESTORE, *SEEDS]}
    for key in q.ARMS:
        weights = (
            t.restore(training, original, key, k)
            if key in (S, W)
            else train.restore(training, fits, key, k)
        )
        enc = q.encoder(sessions, index, key, weights)
        plain = enc.branch(sessions, index, window)
        mean = plain.mean(0)
        result["ordinary"][key] = mean[:, score.END]
        fork = enc.subset(mask)
        for count in f.RESTORE:
            raw = fork.branch(sessions, issue, masked, count)
            result[count][key] = raw.mean(0)[:, score.END]
            if count == 12:
                np.testing.assert_allclose(raw, plain[:, mask], rtol=0, atol=2e-4)
            if count == 0 and key in (S, "summary"):
                for seed, pred in zip(SEEDS, raw, strict=True):
                    result[seed][key] = pred[:, score.END]
    return result


def predictions(training, cohort, original, fits, external):
    index = s.locations(cohort, False)
    support = f.recoverable(cohort, index)
    checks = {}
    values = {}
    visits = np.zeros(len(index), int)
    for k, group in folds(cohort, external):
        where = (index.people % 7 == k) if k != 7 else np.ones(len(index), bool)
        local = s.locations(group, False)
        np.testing.assert_array_equal(local.people, index.people[where])
        np.testing.assert_array_equal(local.step, index.step[where])
        np.testing.assert_array_equal(f.recoverable(group, local), support[where])
        visits[where] += 1
        out = group_predictions(training, group, original, fits, k, local, checks)
        for case, arms in out.items():
            selected = where if case == "ordinary" else where[support]
            target = values.setdefault(case, {})
            for arm, pred in arms.items():
                if arm not in target:
                    target[arm] = np.full((len(selected), 3, 2), np.nan)
                target[arm][selected] = pred
        print("Fold", k, len(local), int(support[where].sum()), flush=True)
    if not (visits == 1).all():
        raise ValueError("Missing or repeated issue")
    return index, support, values, checks


def summarize(ids, truth, methods, *, use=None):
    if use is None:
        use = np.ones(len(ids), bool)
    result, errors = score.person_errors(ids, truth, methods, use)
    if result["people"] < 5:
        return result
    result["mae"] = {
        k: {"scaled": (loss / s.d.SCALE).mean(), "horizons": loss.mean(0)}
        for k, loss in errors.items()
    }
    pairs = [(S, key) for key in methods if key != S]
    if tuple(methods) == q.ARMS:
        pairs.extend(zip(q.ARMS[1:], q.ARMS[:-1], strict=True))
        pairs.append(("mean", W))
    elif set(methods) != {S, "summary"}:
        raise ValueError("Incomplete comparison")
    result["changes"] = {
        f"{a}_minus_{b}": score.paired_summary(errors[a] - errors[b])
        for a, b in dict.fromkeys(pairs)
    }
    return result


def crosscheck(row, previous):
    for key in ("issued", "people", "people_issued", "available", "used"):
        np.testing.assert_array_equal(row[key], previous[key])
    for key in (S, W):
        for field in ("scaled", "horizons"):
            np.testing.assert_allclose(
                row["mae"][key][field], previous["mae"][key][field], rtol=0, atol=2e-6
            )


def analyze(cohort, earlier, index, support, values, checks):
    if s.stamp(cohort) != earlier["recording_hash"]:
        raise ValueError("Changed cohort")
    y = s.gather(cohort, index, 0, s.STEP)[:, score.END].astype(float)
    ids = index.people[support]
    ordinary = summarize(index.people, y, values["ordinary"], use=index.step >= s.DAY)
    crosscheck(ordinary, earlier["timing"]["primary"])
    recovery = {}
    for n in f.RESTORE:
        row = summarize(ids, y[support], values[n])
        crosscheck(row, earlier["restore"][str(n)])
        recovery[str(n)] = row
    return {
        "recording_hash": earlier["recording_hash"],
        "checks": {
            "issues": len(index),
            "scalars_per_control": len(index) * 10,
            "max_absolute_error_x1e12": {
                k: round(v * 1e12, 4) for k, v in checks.items()
            },
        },
        "ordinary": ordinary,
        "restore": recovery,
        "seeds": {key: summarize(ids, y[support], values[key]) for key in SEEDS},
    }


def run(directory, duke, original, fits):
    cohort, _ = s.load(directory)
    verify_training(cohort, original, fits)
    earlier = json.loads(PREVIOUS.read_bytes())
    if earlier["fits"] != s.digest(s.MANIFEST):
        raise ValueError("Different control experiment")
    out = {
        "plan": h.PLAN,
        "original_fits": earlier["fits"],
        "refits": s.digest(h.MANIFEST),
        "seed": score.SEED,
        "minutes": [30, 60, 120],
        "signals": list(score.SIGNALS),
        "arms": list(q.ARMS),
    }
    for site in ("brno", "duke"):
        test = cohort if site == "brno" else s.load(duke, True)[0]
        rows = predictions(cohort, test, original, fits, site == "duke")
        out[site] = analyze(test, earlier[site], *rows)
        print(site, out[site]["restore"]["0"]["changes"][PRIMARY]["scaled"], flush=True)
    return s.replay.score.clean(out)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("brno", "duke", "original", "fits"):
        p.add_argument(name, type=Path)
    flags = p.add_mutually_exclusive_group()
    flags.add_argument("--check", action="store_true")
    flags.add_argument("--write", action="store_true")
    args = p.parse_args()
    doc = run(args.brno, args.duke, args.original, args.fits)
    raw = json.dumps(doc, indent=2, allow_nan=False) + "\n"
    if args.check and raw != TARGET.read_text():
        raise ValueError("Summary scores changed")
    if args.write:
        TARGET.write_text(raw)


if __name__ == "__main__":
    main()
