"""Paired history comparisons at fixed endpoints and on matched trajectories."""

from __future__ import annotations

import json

import numpy as np

if __package__:
    from . import delay_score as protocol
    from . import history_match as match
    from . import history_train as train
else:
    import delay_score as protocol
    import history_match as match
    import history_train as train

m, d = train.m, train.d
FULL, LAST = train.FULL, train.LAST
scores = protocol.scores
SEED = 20261227
END = protocol.END
MODES = ("H", "F")
AXES = ("glucose", "pulse")
OLD = {FULL: "full", LAST: "recent"}
ABLATE = "test_only"
TOL = 1e-8


def contrast(cost, *, seed=SEED):
    """Summarize one paired vector, each entry a person's average MAE change."""
    n = len(cost)
    if n < 5 or cost.ndim != 1 or not np.isfinite(cost).all():
        raise ValueError("Need five people")
    rng = np.random.default_rng(seed)
    sample = cost[rng.integers(0, n, (10000, n))].mean(axis=1)
    removed = (cost.sum() - cost) / (n - 1)
    return {
        "change": cost.mean(),
        "limits": np.quantile(sample, [0.025, 0.975]),
        "improved": int((cost < -TOL).sum()),
        "tie": int((np.abs(cost) <= TOL).sum()),
        "omission": [removed.min(), removed.max()],
    }


def all_scores(people, truth, estimates, ref, against):
    """3 × 2 means, plus paired deltas for each prespecified comparator."""
    if len(np.unique(people)) < 5:
        return {"omitted": "Fewer than five people"}
    cost = protocol.errors(estimates, truth)

    def avg(x):
        return scores.person_mean(people, x)

    error = {k: avg(x) for k, x in cost.items()}
    table = {
        "people": len(np.unique(people)),
        "origins": len(people),
        "mae": {k: x.mean(axis=0) for k, x in error.items()},
        "distance": {
            k: avg(np.abs(estimates[ref] - estimates[k])).mean(axis=0) for k in against
        },
        "differences": {},
    }
    for k in against:
        diff = error[ref] - error[k]
        table["differences"][k] = {
            sensor: [contrast(diff[:, t, j]) for t in range(3)]
            for j, sensor in enumerate(AXES)
        }
    return table


def generate(net, x):
    return m.predict(net, x)[:, END]


def forecast(weights, linear, w, keys):
    out = {mode: {} for mode in MODES}
    for key in keys:
        limited = train.restrict(w, key)
        x = m.assemble(limited)
        for mode in MODES:
            u = x * m.policy(mode)
            if mode == "H" and key in OLD:
                separate = []
                for seed, model in zip(m.SEEDS, weights[key], strict=True):
                    pred = generate([model], u)
                    separate.append(pred)
                    out[mode][f"{OLD[key]}_{seed}"] = pred
                out[mode][key] = np.mean(separate, axis=0)
            else:
                out[mode][key] = generate(weights[key], u)
            out[mode]["ridge_" + key] = m.linear_predict(linear[key][mode], u)
            if key == LAST:
                out[mode][ABLATE] = generate(weights[FULL], u)
    hold = np.repeat(w.readings[:, d.HISTORY - 1 : d.HISTORY].astype(float), 3, axis=1)
    for mode in MODES:
        out[mode]["hold"] = hold
    return out


def transfer(weights, w, donors):
    indices, swaps, opposite = match.matched_inputs(w, donors)
    if len(indices) == 0:
        return indices, {}, opposite
    y = {}
    mask = m.policy("H")
    expected = None
    actual = swaps["actual"]
    for kind, view in swaps.items():
        x = m.assemble(view) * mask
        if not np.array_equal(
            x[:, d.HISTORY - 1 :], (m.assemble(actual) * mask)[:, d.HISTORY - 1 :]
        ):
            raise ArithmeticError("Origin changed")
        recent = m.assemble(train.restrict(view, LAST))
        if expected is None:
            expected = recent
        if not np.array_equal(expected, recent):
            raise ArithmeticError("Past leaked into last-only input")
        y[kind] = generate(weights[FULL], x)
    y[LAST] = generate(weights[LAST], expected * mask)
    return indices, y, opposite


def assess(people, truth, y, cases):
    out = {}
    for mode in MODES:
        preds = y[mode]
        for subset, mask in cases.items():
            comparisons = [
                LAST,
                ABLATE,
                "g15p120",
                "g30p120",
                "g60p120",
                "g120p5",
                "g5p5",
            ]
            if subset == "meal":
                comparisons = [LAST]
            available = [k for k in comparisons if k in preds]
            sub = {
                k: v[mask]
                for k, v in preds.items()
                if k in train.LENGTHS or k.startswith("ridge_") or k in ("hold", ABLATE)
            }
            out[mode + "_" + subset] = all_scores(
                people[mask], truth[mask], sub, FULL, available
            )
    return out


def seeds(w, estimates):
    table = {}
    for seed in m.SEEDS:
        names = [f"{k}_{seed}" for k in ("full", "recent")]
        a, b = [
            scores.person_mean(
                w.people, np.abs(estimates[k][:, 1, 0] - w.targets[:, 1, 0])
            )
            for k in names
        ]
        table[str(seed)] = {
            "full": a.mean(),
            "recent": b.mean(),
            "paired": contrast(a - b),
        }
    return table


def check_old(out, external):
    old = json.loads((scores.TRANSFER if external else scores.INTERNAL).read_text())
    if old["fit_sha256"] != train.BASE:
        raise ValueError("Different reference")
    for mode in MODES:
        group = out[mode + "_all"]
        if group["origins"] != old["counts"]["windows"]:
            raise ValueError("Different cohort")
        for k, name in [
            (mode, FULL),
            ("ridge_" + mode, "ridge_" + FULL),
            ("hold", "hold"),
        ]:
            np.testing.assert_allclose(
                group["mae"][name], old["methods"][k]["by_horizon"], atol=1e-5, rtol=0
            )


def assign(out, positions, predictions, size):
    for k, v in predictions.items():
        if k not in out:
            out[k] = np.full((size, 3, 2), np.nan)
        if np.isfinite(out[k][positions]).any():
            raise AssertionError("Overlapping test folds")
        out[k][positions] = v


def run(group, root, baseline, external, small=False):
    w = group.w
    size = len(w.people)
    keys = (FULL, LAST) if small else tuple(train.LENGTHS)
    if (
        external
        and train.control.digest(train.file(root, baseline, FULL, 7)) != train.BASE
    ):
        raise ValueError("Baseline digest")
    stamp = {
        k: None if external else train.original.signature(train.restrict(w, k))
        for k in keys
    }
    out = {mode: {} for mode in MODES}
    matched = {tag: {} for tag in ("near", "exact")}
    paired = {tag: np.zeros(size, bool) for tag in matched}
    opposite = {tag: np.zeros(size, bool) for tag in matched}
    for fold in (7,) if external else range(7):
        positions = np.where(
            np.ones(size, dtype=bool) if external else m.split(w.people, fold)[2]
        )[0]
        test = group.subset(positions)
        net, linear = {}, {}
        for key in keys:
            net[key], linear[key] = train.load(
                train.file(root, baseline, key, fold), fold, stamp[key]
            )
        y = forecast(net, linear, test.w, keys)
        for mode in MODES:
            assign(out[mode], positions, y[mode], size)
        for tag, destination in matched.items():
            exact = tag == "exact"
            donors = match.previous(test, exact=exact)
            match.verify(test, donors, exact)
            q, changed, trend = transfer(net, test.w, donors)
            if len(q):
                np.testing.assert_allclose(
                    changed["actual"], y["H"][FULL][q], rtol=0, atol=0.0001
                )
                np.testing.assert_allclose(
                    changed[LAST], y["H"][LAST][q], rtol=0, atol=0.0001
                )
                # Reuse the exact all-window predictions in both comparisons.
                changed["actual"] = y["H"][FULL][q]
                changed[LAST] = y["H"][LAST][q]
                assign(destination, positions[q], changed, size)
                paired[tag][positions[q]] = True
                opposite[tag][positions[q]] = trend
    cases = group.selection()
    results = assess(w.people, w.targets, out, {k: cases[k] for k in ("all", "meal")})
    results["seeds"] = seeds(w, out["H"])
    check_old(results, external)
    complete = np.isfinite(w.readings[:, : d.HISTORY, 0]).all(axis=1)
    results["complete_cgm"] = int(complete.sum())
    if (paired["exact"] & ~paired["near"]).any():
        raise AssertionError("Exact but no approximate match")
    for tag, mask in paired.items():
        for key, select in [("matches", mask), ("opposite", opposite[tag])]:
            if (select & ~complete).any():
                raise ArithmeticError("Matched with gap")
            comp = {k: v[select] for k, v in matched[tag].items()}
            results[tag + "_" + key] = all_scores(
                w.people[select],
                w.targets[select],
                comp,
                "actual",
                ["exchanged", "flat", LAST],
            )
    return results
