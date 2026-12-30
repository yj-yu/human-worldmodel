"""Independent audit of the cross-visit results from raw paired observations.

Run from the repository root using the same optional workbook dependency
as the primary analysis. No participant records leave this process.
"""

from __future__ import annotations

from collections import defaultdict
from itertools import combinations
import json
from pathlib import Path
import sys

import numpy as np


def check(report, data):
    """Rebuild each prediction with ordinary least squares and named visits.

    This path uses neither the main fit nor its loss and pairing helpers.
    """
    names = ("BR", "FE", "BE")
    n, visits, points = data.shape
    assert (n, visits, points) == (12, 3, 12)
    times = np.arange(10, 121, 10)
    assert report["minutes"] == times.tolist()
    assert report["points"] == data.size and report["visits"] == 36 and report["people"] == n
    assert report["seed"] == 13147 and report["resamples"] == 10000
    choices = np.random.default_rng(13147).choice(n, size=(10000, n))
    people = range(n)
    known = [dict(zip(names, row)) for row in data]

    def eq(x, y, precision=7e-10):
        np.testing.assert_allclose(x, y, rtol=0, atol=precision)

    def mean(values):
        return np.average(list(values), axis=0)

    def regression(x, y, low=0):
        a = np.array(x).reshape((-1, 1))
        b = np.array(y).ravel()
        s = np.linalg.lstsq(a, b, rcond=None)[0][0]
        return min(1, max(low, s))

    def errs(truth, predicted):
        return np.average(np.abs(np.subtract(truth, predicted)), axis=-1)

    def span(seq):
        return np.percentile(seq, [0, 50, 100])

    def center(v):
        return np.average(times, weights=v)

    def summarize(dst, target, estimates, w):
        assert dst["folds"] == n
        eq(dst["observed_mean"], mean(target))
        eq(dst["weight"], span(w))
        assert set(estimates) == set(dst["mae"])
        scores = {}
        for name, v in estimates.items():
            eq(dst["mean_prediction"][name], mean(v))
            scores[name] = errs(target, v)
            eq(dst["mae"][name], sum(scores[name]) / n)
            if "center" in dst:
                assert all(np.sum(r) > 0 for r in [*target, *v])
                ts = dst["center"][name]
                assert ts["nonpositive_sums"] == ts["undefined"] == 0 and ts["available"] == n
                assert ts["negative_predictions"] == sum(np.count_nonzero(row < 0) for row in v)
                eq(ts["mae_min"], errs(list(map(center, target)), list(map(center, v))))
            else:
                y = [mean(q) for q in target]
                z = [mean(q) for q in v]
                eq(dst["average_contrast_mae"][name], errs(y, z))
                eq(dst["sign_matches"][name], sum(np.sign(a) == np.sign(b) for a, b in zip(y, z)))
        for name, r in dst["comparison"].items():
            d = scores["learned"] - scores[name]
            eq(d.mean(), r["delta"])
            assert r["improved"] == sum(x < -1e-12 for x in d)
            assert r["worse"] == sum(x > 1e-12 for x in d)
            assert sum(r[k] for k in ("improved", "ties", "worse")) == n
            eq(np.quantile(d[choices].mean(axis=1), [0.025, 0.975]), r["resampled"])
            loo = sorted(mean(np.delete(d, i)) for i in people)
            eq(r["omit_one_mean_interval"], [loo[0], loo[-1]])
            if name == "mean" and dst["held"] == "BE":
                eq(dst["omit_one_mean_deltas_sorted"], loo, 5.001e-5)
        return scores

    for aim in names:
        cal = sorted(set(names) - {aim})
        row = report["histories"][aim]
        assert row["held"] == aim and sorted(row["calibration"]) == cal
        target = [person[aim] for person in known]
        candidates = []
        guesses = defaultdict(list)
        weights = []

        def model(skip):
            subset = [v for i, v in enumerate(known) if i not in skip]
            expected = {a: mean(v[a] for v in subset) for a in names}

            def distance(v):
                return mean(v[a] for a in cal) - mean(expected[a] for a in cal)

            w = regression([distance(v) for v in subset], [v[aim] - expected[aim] for v in subset])
            return expected, w, distance

        for i, person in enumerate(known):
            mu, w, resid = model([i])
            weights.append(w)
            guesses["mean"].append(mu[aim])
            guesses["copy"].append(mean(person[a] for a in cal))
            guesses["transfer"].append(mu[aim] + resid(person))
            m = np.concatenate([mu[a] for a in cal])
            measured = np.concatenate([person[a] for a in cal])
            scale = np.linalg.lstsq(m[:, None], measured, rcond=None)[0][0]
            guesses["scale"].append(mu[aim] * scale)
            all_people = [mu[aim] + w * resid(v) for v in known]
            guesses["learned"].append(all_people[i])
            candidates.append(errs(target[i], all_people))
        score = summarize(row, target, guesses, weights)
        if aim != "BE":
            continue
        summary = row["matching"]
        mis = []
        ranks = []
        for i, values in enumerate(candidates):
            mis += list(np.delete(values, i))
            eq(score["learned"][i], values[i])
            match = values[i]
            ordered = sorted(values)
            ranks.append(mean(r + 1 for r, value in enumerate(ordered) if abs(match - value) <= 1e-12))
        assert len(mis) == summary["mismatches"] == 132
        eq(summary["mismatch_mae"], mean(mis))
        eq(summary["gap"], mean(score["learned"]) - mean(mis))
        eq(summary["mean_rank"], mean(ranks))
        eq(summary["rank_span"], span(ranks))
        assert summary["first"] == ranks.count(1)
        costs = []
        for pair in combinations(people, 2):
            mu, w, z = model(pair)
            terms = []
            for order in (pair, pair[::-1]):
                terms.append(mean(errs(target[a], mu[aim] + w * z(known[b])) for a, b in zip(pair, order)))
            costs.append(terms)
        assert summary["pairs"] == len(costs) == 66
        eq([summary["pair_matched_mae"], summary["pair_swapped_mae"]], mean(costs))
        delta = [a - b for a, b in costs]
        eq(summary["pair_gap"], mean(delta))
        assert summary["pair_wins"] == sum(v < -1e-12 for v in delta)
        assert summary["pair_ties"] == sum(abs(v) <= 1e-12 for v in delta)
    for kind, control, other in [("exercise", "BR", "FE"), ("breakfast", "FE", "BR")]:
        row = report["contrasts"][kind]
        assert row["held"] == ["BE", control] and row["calibration"] == other
        y = [v["BE"] - v[control] for v in known]
        x = [v[other] for v in known]
        pred = defaultdict(list)
        ws = []
        for i in people:
            mu = mean(x[j] for j in people if j != i)
            baseline = mean(y[j] for j in people if j != i)
            w = regression(
                [x[j] - mu for j in people if j != i], [y[j] - baseline for j in people if j != i], -1
            )
            ws.append(w)
            pred["learned"].append(baseline + w * (x[i] - mu))
            pred["mean"].append(baseline)
            pred["zero"].append(np.zeros(points))
        summarize(row, y, pred, ws)


def raw(directory):
    """Read the verified archive again, by absolute Excel columns and condition."""
    from hashlib import sha256
    from io import BytesIO
    import openpyxl

    body = (directory / "bath.xlsx").read_bytes()
    if sha256(body).hexdigest() != "1aefb9f0e175bd73c5079936e38362bb39fb1b630d0e7b07cf7bb8afc3626983":
        raise ValueError("Unexpected workbook")
    book = openpyxl.load_workbook(BytesIO(body), read_only=True, data_only=True)
    try:
        sheet = book["Sheet1"]
        labels = [(c.value, m.value, u.value) for c, m, u in zip(*sheet["HI1:HT3"])]
        assert [m for _, m, _ in labels] == [f"OGTT {t}" for t in range(10, 121, 10)]
        assert all(u == "%" for _, _, u in labels)
        rows = {}
        for keys, values in zip(sheet["A5:B42"], sheet["HI5:HT42"]):
            key = tuple(c.value for c in keys)
            if key == (None, None):
                assert all(c.value is None for c in values)
                continue
            assert key not in rows
            rows[key] = [c.value for c in values]
    finally:
        book.close()
    arms = ["Breakfast-Rest", "Fasted-Exercise", "Breakfast-Exercise"]
    data = np.array([[rows[i, a] for a in arms] for i in range(1, 13)], dtype=float)
    assert np.isfinite(data).all()
    return data


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run the independent checks with assertions enabled")
    file = Path(__file__).with_name("oral_history_summary.json")
    check(json.loads(file.read_text(encoding="utf8")), raw(Path(sys.argv[1])))
    print("Independent workbook replay agrees on all targets, contrasts, swaps and resamples.")
