"""Small, fully synthetic checks on the two meal transfer protocols."""

import io
import json
import csv

import numpy as np
import pytest

from tools.evidence import meal_pace as m, meal_pace_data as d


def test_local_ids_exclude_conflicting_duplicates_blanks_and_invalid_numbers():
    rows, audit = d.rows(
        csv.reader(
            io.StringIO(
                "ID,Age, Rate  (g/min) \n1,3,1.2\n1,3,1.2\n2,5,1\n2,5,11\n,6,3\n3,10,nan\n4,7,Inf\n5,3,NA\n"
            )
        ),
        (d.AGE, "Rate (g/min)"),
    )
    assert len(rows) == 4 and audit["no_id"] == audit["conflicts"] == audit["duplicate_rows"] == 1
    assert sum(d.valid(p, ("Rate (g/min)",)) for p in rows) == 1
    assert all("ID" not in p for p in rows)
    with pytest.raises(ValueError, match="column"):
        d.rows(iter([["ID", "Age", "Age"]]), (d.AGE,))


def test_mixed_sheet_rejects_leakage_and_changed_structure():
    def person(age, category, offset):
        return {d.AGE: age, d.CATEGORY: category, **{k: i + offset for i, k in enumerate(d.RATES)}}

    old = [person(74, 1, 3), person(82, 2, 4)]
    young = person(34, 0, 9)
    a, b, n = d.separate(old, [young, *old])
    assert (a.shape, b.shape, n) == ((2, 4), (1, 4), 2)
    for other in [[old[0], young], [*old, person(24, 0, 4)], [*old, person(26, 1, 6)], [*old, *old]]:
        with pytest.raises(ValueError):
            d.separate(old, other)


def test_changing_an_unobserved_food_never_updates_the_prediction():
    rng = np.random.default_rng(25)
    train = rng.normal(size=(14, 4))
    test = rng.normal(size=(11, 4))
    w = m.weights(len(train), 6, 213)
    for name, err in m.food_errors(train, test, w):
        for i in range(4):
            if name == "mean":
                baseline = (w @ train[:, i] / w.sum(1))[:, None]
                np.testing.assert_allclose((err + test)[:, :, i] - baseline, 0, atol=1e-10)
                continue
            ref = m.PAIRS[name.split("_")[0]][i]
            altered = test.copy()
            altered[:, np.arange(4) != ref] += 1.0
            other = dict(m.food_errors(train, altered, w))[name]
            np.testing.assert_allclose((other + altered)[:, :, i], (err + test)[:, :, i], atol=1.0e-12)
            for j, copies in enumerate(w.astype(int)):
                series = np.repeat(train, copies, axis=0)
                if name.endswith("_offset"):
                    expected = test[:, ref] + (series[:, i] - series[:, ref]).mean()
                else:
                    design = np.column_stack([series[:, ref], np.ones(len(series))])
                    slope, intercept = np.linalg.lstsq(design, series[:, i], rcond=None)[0]
                    expected = slope * test[:, ref] + intercept
                np.testing.assert_allclose(expected, (err + test)[j, :, i], atol=1e-12)


def test_within_food_loo_and_constant_reference():
    rng = np.random.default_rng(959)
    x = rng.normal(size=(16, 4))
    x[:, 2] = 2.0
    results = dict(m.food_errors(x, x, 1 - np.eye(len(x)), True))
    np.testing.assert_allclose(results["preparation"][:, 0], results["mean"][:, 0])
    for i in range(len(x)):
        single = dict(m.food_errors(np.delete(x, i, axis=0), x[i : i + 1], np.ones((1, len(x) - 1))))
        for k in results:
            np.testing.assert_allclose(results[k][i], single[k][0, 0], atol=1.0e-12)


def synthetic():
    r = np.random.default_rng(902)
    x = r.normal(size=(23, 6))
    x[:, 1] = 0
    x[0, 1] = 1
    x[:, 0] += 70
    y = 4 + r.normal(size=(23, 6)) + 0.8 * x[:, 5, None]
    c = r.integers(2, 20, size=(23, 2)).astype(float)
    c[0, 0] = np.nan
    c[1, 1] = 999
    return x, y, c


def test_fast_ridge_matches_refits_with_all_copies_held_out_and_fold_scaling():
    x, y, _ = synthetic()
    w = m.weights(len(x), 7, 4502)
    stats = m.folds(x, y, w)
    for ids in m.FEATURES.values():
        preds = m.predict(stats, ids)
        for row, copies in enumerate(w.astype(int)):
            for i in np.flatnonzero(copies):
                ids_train = np.repeat(np.arange(len(x)), copies)
                train = ids_train[ids_train != i]
                tx = x[train][:, ids]
                ty = y[train]
                mu = tx.mean(0)
                scale = tx.std(0)
                scale[scale < 1e-9] = np.inf
                z = (tx - mu) / scale
                ybar = ty.mean(0)
                lhs = z.T @ z + len(train) * 0.1 * np.eye(z.shape[1])
                beta = np.linalg.solve(lhs, z.T @ (ty - ybar))
                pred = ybar + (x[i, ids] - mu) / scale @ beta
                np.testing.assert_allclose(pred, preds[row, i], atol=2.0e-10, rtol=0)


def test_no_future_observation_enters_own_fold_and_no_tuning_by_horizon():
    x, y, c = synthetic()
    w = m.weights(len(x), 6, 4502)
    base = m.folds(x, y, w)
    future = y.copy()
    future[4] += 8.0
    alt = m.folds(x, future, w)
    for k in m.FEATURES.values():
        np.testing.assert_allclose(m.predict(base, k)[:, 4], m.predict(alt, k)[:, 4], atol=1e-12)
    y2 = y.copy()
    y2[:, 1:] += np.arange(len(y))[:, None]
    np.testing.assert_allclose(
        m.predict(base, [3, 5])[:, :, 0], m.predict(m.folds(x, y2, w), [3, 5])[:, :, 0]
    )
    r = m.glucose(x, y, c, 21, batch=3)
    assert r["with_counts"]["n"] == 22 and r["without_999"]["n"] == 21 and r["failed"] == 0
    assert m.rounded(r) == m.rounded(m.glucose(x, y, c, 21, batch=32))
    assert r["contrasts"]["G_minus_D"]["estimate"] == pytest.approx(
        r["scores"]["G"]["mae"] - r["scores"]["D"]["mae"]
    )


def test_summary_is_aggregate_only_and_keeps_uncertain_contrasts():
    saved = json.loads(m.RESULT.read_text(encoding="utf-8"))
    assert saved["plan"] == m.PLAN and saved["sha256"] == d.HASHES
    assert saved["bootstrap"] == 2000 and saved["penalty"] == 0.1
    assert saved["food"]["audit"]["YA"]["older_tuples_excluded"] == 50
    assert saved["food"]["audit"]["YA"]["eligible"] == 19
    assert saved["breakfast"]["audit"]["change_checks"] == 9 * 88
    assert saved["food"]["failed"] == saved["breakfast"]["failed"] == 0
    for name, key in [("food", "preparation_minus_ingredient"), ("breakfast", "G_minus_B")]:
        a, b = saved[name]["contrasts"][key]["ci95"]
        assert a < 0 < b
    assert saved["breakfast"]["contrasts"]["G_minus_D"]["ci97_5"][1] < 0

    def audit(v):
        if isinstance(v, dict):
            assert not set(v).intersection({"ID", "names", "participants", "individuals", "predictions"})
            for entry in v.values():
                audit(entry)
        if isinstance(v, list):
            assert len(v) == 2 and all(isinstance(n, float) for n in v)

    audit(saved)


def test_meal_timing_ratios_are_computed_per_participant_before_quartiles():
    from tools.evidence import meal_timing as timing

    def member(i):
        return {
            d.COUNTS[0]: 10,
            d.COUNTS[1]: i * 20,
            "SwallowsN": i + 9,
            d.DURATION_PARTS[0]: 2,
            d.DURATION_PARTS[1]: 0.5,
            d.TOTAL: 2.5,
        }

    rows = [member(i) for i in range(1, 12)]
    r = timing.stats([*rows, member(0), {**member(4), d.COUNTS[0]: None}])
    assert r["n"] == 11
    assert r["grams"] == [11.57] * 3
    assert r["interval"] == [15.0] * 3
    assert r["pause"] == [3.0] * 3
    assert r["exposure"] == [12.0] * 3
    assert r["cycle"] == [0.70833, 1.0, 1.75]
    assert r["swallows"] == [1.25, 1.5, 1.75]
    with pytest.raises(ValueError, match="Insufficient meals"):
        timing.stats(rows[:9])
    with pytest.raises(ValueError, match="Check timing units"):
        timing.stats([*rows, {**member(5), d.TOTAL: 150}])
