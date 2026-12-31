"""Non-clinical fixtures for meal flow, grouped learning and timeline checks."""

import io
import json
from collections import Counter
from dataclasses import replace
from datetime import datetime, timedelta
from pathlib import Path

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import meal_flow as study
from tools.evidence import meal_flow_model as lab
from tools.evidence import meal_heart_data as read
from tools.evidence import meal_heart_memory as memory
from tools.evidence import meal_heart_model as model


def get(key):
    return json.loads(
        (Path("tools/evidence") / (key + ".json")).read_text(encoding="utf-8")
    )


def test_kernel_and_averaging_obey_meal_clock():
    a, b = lab.PARAMS.T
    assert not lab.kernel([-15, -1, 0]).any()
    assert np.allclose(lab.kernel(a * np.log1p(b / a)).diagonal(), 1)
    beta = lab.fit()
    assert (beta >= 0).all()
    assert np.allclose(beta, get("meal_flow_fit")["dose"], atol=1e-8)
    assert not lab.predict(beta, 0, 20).any()
    assert not lab.predict(beta, 600, 0, 5).any()
    for minute in (-1, 0, 1, 9, 25, 55, 115):
        expected = lab.predict(beta, 643, minute - 0.5 - np.arange(10)).mean(axis=0)
        assert np.allclose(expected, lab.predict(beta, 643, minute, 10))
    for invalid in [(1, -1), (-1, 0), (1, 2.5), (np.nan, 5)]:
        with pytest.raises(ValueError):
            lab.design(invalid[0], 20, invalid[1])


def test_study_weights_and_hr_windows():
    source = lab.observations()
    assert list(map(len, source.values())) == [17, 22, 15]
    assert [r.window for r in source["hr"][:5]] == [15, 15, 30, 30, 30]
    r = source["hr"][0]
    assert r.minute == 30
    assert np.allclose(
        r.basis(False), lab.design(r.kcal, np.arange(15, 30) + 0.5, 15).mean(axis=0)
    )
    for rows in source.values():
        w = lab.weights(rows)
        names = {r.study for r in rows}
        for name in names:
            assert sum(
                w[k] for k, r in enumerate(rows) if r.study == name
            ) == pytest.approx(1 / len(names))


def test_constrained_solver_handles_zero_and_negative_slopes():
    a = np.array([[1.0, 0, 1], [0, 1, 1], [2, 1, 1], [2, -1, 1]])
    w = np.ones(4) / 4
    for y in (np.ones(4) * -1, np.arange(4.0), a[:, 1] * -4, np.zeros(4)):
        v = lab.regress(a, y, w)
        gradient = a.T @ (w * (a @ v - y)) + lab.PENALTY * v
        assert (v >= 0).all()
        assert (gradient >= -1e-10).all()
        assert np.max(abs(gradient * v)) < 1e-9


def test_site_definitions_and_failures_are_preserved():
    beta = lab.fit()
    v = study.primary(beta, lab.fit(blind=True))
    assert all(not m["doseUseful"] for m in v.values())
    assert not v["hr"]["supported"] and v["sma"]["supported"]
    assert v["q"]["observed"][0] == pytest.approx((67.1 * 107.3 - 64.7 * 105.8) / 1000)
    for key, item in get("meal_flow_results")["primary"].items():
        predicted = item["models"]["dose"]["predicted"]
        assert np.allclose(v[key]["models"]["dose"]["predicted"], predicted)
    for row in study.sites([4, 1, 200]).values():
        hr, q, sv = row["start"] + row["predicted"]
        assert 1000 * q == pytest.approx(hr * sv)


def toy():
    items = []
    for person in range(6):
        for i, recipe in enumerate([0, 1, 2, 0, 1, 2]):
            base = 65 + 4 * person + 2 * i
            target = tuple(
                base + (person - 2) + np.arange(4) + recipe * (2 + person / 2)
            )
            items.append(
                read.Episode(
                    person, person * 37 + 1440 * i, recipe, base, base - 1, target
                )
            )
    return read.panel(items)


def test_input_minute_medians_coverage_and_isolation():
    t = datetime(2000, 1, 2, 8)
    columns = "Timestamp,HR,Meal Type,Calories,Carbs,Protein,Fat,Fiber,Amount Consumed"

    def check(extra="", amount=100):
        lines = [columns]
        for i in range(-20, 121):
            stamp = t + timedelta(minutes=i)
            v = 60 if i < 0 else 80 if 20 <= i < 30 else (102 if i == 30 else 61)
            row = f"breakfast,448,66,22,10.5,0,{amount}" if not i else ",,,,,,"
            lines.append(f"{stamp},{v},{row}")
        lines.extend([f"{t},128,,,,,,,", f"{t},333,,,,,,,"])
        c = Counter()
        entries = read.episodes_for(
            io.BytesIO(("\n".join(lines) + "\n" + extra).encode()), 0, c
        )
        return entries, c

    d, c = check()
    assert len(d) == 1 and c["duplicateValidMinutes"] == 1 and c["outsideHR"] == 1
    assert d[0].baseline == 60 and d[0].targets == (80, 61, 61, 61)
    assert not check(amount=1)[0]
    assert not check(f"{t + timedelta(minutes=120)},80,snack,,,,,,")[0]
    assert not check(f"{t - timedelta(minutes=180)},80,lunch,,,,,,")[0]
    assert np.isnan(read.window(dict.fromkeys(range(6), 89), 10, 10))
    assert read.window(dict.fromkeys(range(7), 89), 10, 10) == 89


def test_history_never_uses_a_future_morning_or_another_person():
    d = toy()
    for matched in (False, True):
        target, history, n, seen = memory.earlier(d, matched=matched)
        assert len(target) == (18 if matched else 30)
        for name, rows in history.items():
            assert np.allclose(rows.sum(axis=1), 1)
            t, u = np.nonzero(rows)
            assert (d.person[target[t]] == d.person[u]).all()
            assert (d.start[target[t]] - d.start[u] >= 720).all()
            if name == "same":
                assert np.array_equal(d.recipe[target[t]], d.recipe[u])
            if name == "different":
                assert (d.recipe[target[t]] != d.recipe[u]).all()
        assert n.min() > 0 and np.sum(seen) == 18


def test_target_changes_cannot_leak_back_into_issued_predictions():
    d = toy()
    affected = d.person == 0
    idx = np.where(affected)[0][-1]
    y = d.targets.copy()
    y[idx] += 99
    d1 = replace(d, targets=y)
    a, b, g, _ = model.cross(d, full=False)
    c, e, h, _ = model.cross(d1, full=False)
    for key, val in a.items():
        assert np.allclose(val[affected], c[key][affected])
    assert g[0] == h[0]
    for key, val in b.items():
        assert np.allclose(val[:3], e[key][:3])

    def online(rows):
        base = memory.held_ridge(rows)
        return memory.forecast(rows, base, rows.y - base, False)[1]

    f1 = online(d1)
    for key, val in online(d).items():
        assert np.allclose(val[:5], f1[key][:5])


def test_person_mass_and_repeats_are_invariant_to_row_order():
    d = toy()
    d = d.subset(np.arange(len(d) - 3))
    weights = model.weights(d.person)
    assert np.allclose(np.bincount(d.person, weights), 1 / d.n)
    r = d.subset(np.arange(len(d))[::-1])
    assert np.allclose(model.ridge(d).predict(d.x), model.ridge(r).predict(d.x))
    assert model.memory(r) == pytest.approx(model.memory(d))
    first, later = r.pairs()
    assert (r.start[later] > r.start[first]).all()
    assert np.array_equal(r.recipe[later], r.recipe[first])
    assert np.array_equal(r.person[later], r.person[first])


def test_neural_derivative_matches_finite_difference():
    rng = np.random.default_rng(11)
    x = rng.normal(size=(5, 7))
    y = rng.normal(size=(5, 4))
    p = rng.normal(size=(7 + 1) * 8 + 9 * 4)
    w = model.weights(np.array([0, 0, 1, 2, 2]))
    _, g = model.objective(p, x, y, w)
    for v in np.eye(len(p)):
        diff = (
            model.objective(p + v * 1e-5, x, y, w)[0]
            - model.objective(p - v * 1e-5, x, y, w)[0]
        ) / 2e-5
        assert diff == pytest.approx(v @ g, abs=2e-8)


def test_outcomes_include_the_unfavorable_comparisons():
    ref = get("meal_heart_results")["main"]
    assert ref["all"]["n"] == 34 and ref["all"]["episodes"] == 228
    assert ref["repeat"]["n"] == 31 and ref["repeat"]["episodes"] == 102
    assert ref["primary"]["doseVsCarry"]["delta"] > 0
    assert not ref["primary"]["neuralVsRidge"]["passes"]
    assert ref["primary"]["memoryVsRidge"]["passes"]
    assert not get("meal_heart_memory_results")["main"]["matched"]["comparisons"][
        "same-different"
    ]["passes"]
    assert get("meal_heart_long")["foodConvergence"]["converged"] == 170
    for site in ("brno", "duke"):
        assert not get("meal_heart_transfer")[site]["main"]["tests"]["history-ridge"][
            "passes"
        ]


def test_transfer_filters_and_sensor_timestamp_alignment():
    pytest.importorskip("pandas")
    from tools.evidence import meal_heart_transfer_data as s

    daily = s.ecg(
        "x_2000-01-01_HR.csv",
        b"HR;RR;QRS\n60;1000;59500\n60;1000;60500\n60;500;61000\n",
    )
    assert list(daily.index) == [1]
    assert daily.loc[1, "median"] == 90
    assert daily.loc[1, "count"] == 2
    sample = s.watch(b"datetime, hr\n2000-01-01 00:01,60\n2000-01-01 00:01,120\n")
    assert list(sample.index) == [1]
    assert sample.loc[1, "median"] == 90
    groups = s.meal_groups(
        [(f"2000-01-01 00:{i:02d}", 10, 3, 1) for i in (0, 5, 6)], Counter()
    )
    assert list(groups) == [0, 6] and groups[0][0] == 20


def test_locked_rows_and_separate_sessions():
    from tools.evidence import meal_heart_transfer as t

    d = toy()
    j = np.arange(len(d)) // 3
    food = d.x[:, 3:]
    initial, use, out, sizes, gaps = t.predictions(d, j, food)
    assert np.allclose(initial["ridge"], t.apply(d.x, get("meal_heart_fit")["ridge"]))
    assert not use[::3].any() and use.sum() == 24
    assert np.array_equal(sizes, np.tile([1, 2], 12))
    assert np.allclose(gaps, 24)
    assert not np.array_equal(out["history"], out["ridge"])
    y = d.targets.copy()
    y[0] += 90
    _, _, new, _, _ = t.predictions(replace(d, targets=y), j, food)
    assert not np.allclose(out["history"][:2], new["history"][:2])
    assert np.allclose(out["history"][2:], new["history"][2:])
