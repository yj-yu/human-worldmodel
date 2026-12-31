"""Synthetic checks for power, held-out adaptation, donor and volume rules."""

import json
from collections import Counter
from dataclasses import replace

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import cycle_breath_data as data
from tools.evidence import cycle_breath_model as m
from tools.evidence import cycle_breath_score as score
from tools.evidence import cycle_breath_transfer as transfer


def stages(offset=0, duration=120):
    def series(start, n, phase, power):
        return [
            (i * 100, phase, power, [20 + i / 100 + offset, 18 + i / 200, 1, 1])
            for i in range(start, start + n, 2)
        ]

    return (
        series(2, 300, "WarmUp", 75)
        + series(302, 4, "Test", 250)
        + series(306, 120, "Test", 100)
        + series(426, duration, "Test", 130)
    )


def test_phase_and_timestamp_guard_with_transient_label():
    rows = stages(duration=104)
    c = Counter()
    person = data.select(rows, 30, 70, 45, c)
    assert c == {
        "initial_transient_dropped": 1,
        "short_stage": 1,
        "higher_candidates": 2,
        "retained": 1,
    }
    assert list(person.power) == [75, 100]
    assert person.readings[0, 0] == pytest.approx(20 + 278 / 100)
    assert data.centiseconds("01:03.25") == data.centiseconds("01:03,25") == 6325
    with pytest.raises(ValueError):
        data.select(rows[:3] + rows[2:], 30, 70, 45, c)
    with pytest.raises(ValueError):
        data.centiseconds("00:60.01")
    with pytest.raises(ValueError):
        data.select(rows, 30, 70, 90, c)
    c = Counter()
    assert (
        data.select([r for r in rows if not 26900 < r[0] < 28700], 30, 70, 45, c)
        is None
    )
    assert c["missing_anchor"] == 1


def test_stage_gaps_and_work_rate_holes_cannot_create_a_target():
    rows = stages()
    c = Counter()
    p = data.select([r for r in rows if not 38500 <= r[0] <= 41100], 36, 89, 45, c)
    assert list(p.power) == [75, 130] and c["incomplete_tail"] == 1
    for watts, label in [(0, "step_order_excluded"), (160, "step_order_excluded")]:
        q = [(at, phase, watts if at == 41000 else w, v) for at, phase, w, v in rows]
        assert data.select(q, 38, 60, 45, c) is None
        assert c[label] > 0
    assert data.select(rows[150:], 36, 89, 45, c) is None
    assert (
        data.select(
            [(at + 2900 * (phase == "Test"), phase, w, y) for at, phase, w, y in rows],
            36,
            89,
            45,
            c,
        )
        is None
    )
    assert c["transition_excluded"] == 1 and c["warmup_excluded"] == 1
    with pytest.raises(ValueError):
        m.Rider(30, 73, np.array([100, 100]), np.ones((2, 4)))


def riders():
    people = []
    for i in range(7):
        power = np.array([75, 100, 130, 160][: 2 + i % 3])
        ve = 13 + 0.2 * power + np.sin(i) * 2
        fr = 13 + 0.1 * power - i / 3
        y = np.column_stack([ve, fr, 0.35 + 0.01 * power + i / 50, ve / fr])
        people.append(m.Rider(23 + 2 * i, 52 + 6 * i, power, y))
    return people


def independent(train):
    x, y = [], []
    for p in train:
        w = 1 / np.sqrt(len(train) * len(p.power))
        x.extend(w * p.design())
        y.extend(w * p.readings[:, :3])
    add = np.eye(7)[1:] * np.sqrt(0.01)
    return np.linalg.lstsq(
        np.vstack([x, add]), np.vstack([y, np.zeros((6, 3))]), rcond=None
    )[0]


def test_equal_person_weight_and_nested_residual_calibration_match_direct_solve():
    people = riders()
    model = m.fit(people)
    np.testing.assert_allclose(model.beta, independent(people), atol=2e-11)
    old, new = [], []
    for i, p in enumerate(people):
        e = p.readings[:, :3] - p.design() @ independent(people[:i] + people[i + 1 :])
        old.append(e[0])
        new.append(e[1:].mean(axis=0))
    slope = (
        np.sum(np.multiply(old, new), axis=0) / np.sum(np.square(old), axis=0)
    ).clip(0, 1)
    np.testing.assert_allclose(model.alpha, slope, atol=2e-10)
    assert m.fit(list(reversed(people))).export(len(people)) == model.export(
        len(people)
    )


def test_prediction_cannot_see_later_measurements():
    p, *training = riders()
    model = m.fit(training)
    changed = p.readings.copy()
    changed[1:] += 123
    other = replace(p, readings=changed)
    body = p.readings[:, :3] * 1.04
    before = score.predict(p, body, model)
    after = score.predict(other, body, model)
    for key in before:
        np.testing.assert_array_equal(before[key], after[key])
    with pytest.raises(ValueError):
        model.personal(30, 72, 50, 75, [30, 19, 1.2])
    with pytest.raises(ValueError):
        model.personal(30, 72, 150, 75, [30, 0, 1.2])
    with pytest.raises(ValueError):
        model.personal(30, 72, 150, 75, p.readings[0])
    x = m.ratio(np.array([[45, 30, 1.4], [45, 0, 1.4]]))
    assert x[0, 3] == 1.5 and np.isnan(x[1, 3])


def test_other_person_control_transfers_the_donor_residual_before_scoring():
    people = riders()
    rows = score.estimate(people, [s.readings[:, :3] for s in people])
    held = people[0]
    model = m.fit(people[1:])
    donors = np.asarray(
        [d.readings[0, :3] - d.design()[0] @ model.beta for d in people[1:]]
    )
    forecast = m.ratio(held.design()[1] @ model.beta + donors * model.alpha)
    assert rows[0].owner == 0 and rows[0].watts == 100
    np.testing.assert_allclose(
        rows[0].mae[-1], abs(forecast - held.readings[1]).mean(axis=0)
    )
    np.testing.assert_allclose(rows[0].mean[-1], forecast.mean(axis=0))
    # Place the synthetic target at the mean donor forecast so opposite
    # signs would cancel if averaged before computing absolute errors.
    changed = held.readings.copy()
    changed[1, 0] = forecast[:, 0].mean()
    people[0] = replace(held, readings=changed)
    center = score.estimate(people, [s.readings[:, :3] for s in people])[0]
    assert center.mean[-1, 0] == pytest.approx(changed[1, 0])
    assert center.mae[-1, 0] > 0.1
    assert score.summary(rows)["metrics"]["ventilation"]["methods"]["world"]["mae"] == 0


def test_participant_means_and_paired_intervals():
    np.testing.assert_allclose(
        score.average(np.array([[2], [4], [50]]), np.array([0, 0, 4])), [[3], [50]]
    )
    paired = score.paired(np.array([-1, 2, 0, -2, -2], dtype=float))
    assert paired["difference"] == pytest.approx(-0.6)
    assert (paired["improved"], paired["ties"], paired["worse"]) == (3, 1, 1)
    assert paired["delete_one"] == [-1.25, -0.25]
    assert (
        paired["interval"]
        == score.paired(np.array([-1, 2, 0, -2, -2], dtype=float))["interval"]
    )


def test_locked_fit_and_world_clock_without_health_files():
    model = transfer.frozen()
    assert model.beta.shape == (7, 3)
    raw = json.loads(m.INTERNAL.read_text())
    assert raw["plan"] == m.PLAN
    s = raw["primary"]
    assert s["flow"]["retained"] == 44 and s["all"]["stages"] == 166
    assert (
        s["flow"]["short_stage"] + s["all"]["stages"] == s["flow"]["higher_candidates"]
    )
    assert sum(x["stages"] for x in s["by_load"].values()) == 166
    assert s["all"]["metrics"]["ventilation"]["paired"]["shared"][
        "difference"
    ] == pytest.approx(-1.797, abs=0.00051)
    group = riders()
    values = score.simulate(group, 5)
    assert all(
        len(row) == len(p.power) and row[1, 2] > row[0, 2]
        for row, p in zip(values, group, strict=True)
    )
    assert "plan" in model.export(44)
    with pytest.raises(ValueError):
        m.Model.restore({**model.export(44), "ridge": 0})
    with pytest.raises(ValueError):
        data.external_path(m.INTERNAL)


def test_held_person_is_absent_from_both_coefficient_and_anchor_weight_fitting():
    group = riders()
    simulated = [s.readings[:, :3] for s in group]
    rows = score.estimate(group, simulated)
    i = 3
    new = group[i].readings.copy()
    new[1:, :] = new[1:, :] * 2
    changed = group.copy()
    changed[i] = replace(group[i], readings=new)
    for x, y in zip(rows, score.estimate(changed, simulated), strict=True):
        if x.owner == i:
            np.testing.assert_array_equal(x.mean, y.mean)
            assert not np.allclose(x.mae, y.mae)
    new[0, 0] += 5
    updated = score.estimate(changed, simulated)
    for x, y in zip(rows, updated, strict=True):
        if x.owner != i:
            continue
        for method in ("shared", "world", "donor"):
            k = m.ARMS.index(method)
            np.testing.assert_array_equal(x.mean[k], y.mean[k])
        k = m.ARMS.index("full")
        assert y.mean[k, 0] == pytest.approx(x.mean[k, 0] + 5)
        np.testing.assert_allclose(x.mean[k, 1:3], y.mean[k, 1:3])


def test_no_person_keys_in_public_calibration_files():
    for path in (m.FIT, m.INTERNAL):
        raw = json.loads(path.read_text())

        def audit(x):
            if isinstance(x, dict):
                assert (
                    not {
                        "id",
                        "timestamp",
                        "subject",
                        "identity",
                        "owner",
                        "readings",
                        "rows",
                        "raw",
                    }
                    & x.keys()
                )
                for v in x.values():
                    audit(v)
            elif isinstance(x, list):
                assert len(x) <= 7
                for v in x:
                    audit(v)

        audit(raw)


@pytest.mark.parametrize("span", [30, 45])
def test_exact_window_boundary_and_ties(span):
    end = data.centiseconds("05:00.03")
    start = end - 100 * span
    stage = [
        (at, "WarmUp", 75, [20, 14, 1.5, 1.6])
        for at in range(start + 300, end + 1, 300)
    ]
    # A boundary breath is unavailable even when end minus span has
    # a different binary rounding error from the recorded start.
    row = (start, "WarmUp", 75, [40, 21, 1.8, 2.1])
    np.testing.assert_allclose(data.tail([row, *stage], span), [20, 14, 1.5, 1.6])
    assert data.tail([(start + 1, *row[1:]), *stage], span)[0] > 20
    error = score.paired(np.array([-1e-12, 0, 1e-12, -1.1e-10, 2e-10]))
    assert (error["improved"], error["ties"], error["worse"]) == (1, 3, 1)
    assert error["difference"] == pytest.approx(1.8e-11, abs=1e-21)


def test_external_results_match_the_clocks_and_declared_replication_rule():
    assert (
        m.checksum(m.EXTERNAL)
        == "f464d9da747647992e210e0451f89923db2d8da01fa50269f80d62f4937c8bb0"
    )
    s = json.loads(m.EXTERNAL.read_text())
    assert s["fit"] == transfer.FIT and s["development"] == transfer.DEV
    assert s["plan"] == m.PLAN and s["bootstrap"] == 10_000
    assert s["seed"] == m.SEED
    for site in (*data.PANELS, "toronto"):
        n = 20 if site == "toronto" else 13
        stages = 20 if site == "toronto" else 37
        record = s[site]
        assert (record["all"]["people"], record["all"]["stages"]) == (n, stages)
        assert record["by_load"]["100"]["people"] == n
        assert sum(g["stages"] for g in record["by_load"].values()) == stages
        assert record["anchor"]["watts"] == 50
        for h in m.METRICS:
            x = record["all"]["metrics"][h]
            baseline = x["methods"]["personal"]["mae"]
            for key, pair in x["paired"].items():
                assert baseline - x["methods"][key]["mae"] == pytest.approx(
                    pair["difference"], abs=2e-9
                )
                assert pair["improved"] + pair["ties"] + pair["worse"] == n

    def replicated(name):
        return all(
            s[k]["all"]["metrics"][name]["paired"][ref]["interval"][1] < 0
            for k in ("bag", "toronto")
            for ref in ("shared", "hold")
        )

    assert [h for h in m.METRICS if replicated(h)] == ["frequency"]
    for k in ("bag", "toronto"):
        contrasts = s[k]["all"]["metrics"]
        assert contrasts["ventilation"]["paired"]["anchored_world"]["interval"][0] > 0
        lo, hi = contrasts["frequency"]["paired"]["anchored_world"]["interval"]
        assert lo < 0 < hi
        assert contrasts["frequency"]["paired"]["donor"]["interval"][1] < 0
    assert (
        s["bag"]["all"]["metrics"]["frequency"]
        == s["breath"]["all"]["metrics"]["frequency"]
    )
    assert s["toronto"]["mean_tidal_discrepancy_liters"] < 0.04


def test_exercise_tables_use_unrounded_errors_in_endpoint_units():
    text = (m.ROOT / "CYCLE_BREATH.md").read_text()
    names = {
        "ventilation": "V̇E",
        "frequency": "frequency",
        "oxygen": "V̇O₂",
        "tidal": "tidal volume",
    }
    s = json.loads(m.EXTERNAL.read_text())
    s["primary"] = json.loads(m.INTERNAL.read_text())["primary"]
    for k, site in [("primary", "Brno"), ("bag", "Knoxville"), ("toronto", "Toronto")]:
        for key, word in names.items():
            if k == "primary" and key in ("oxygen", "tidal"):
                continue
            metrics = s[k]["all"]["metrics"][key]["methods"]
            row = " | ".join(f"{metrics[q]['mae']:.3f}" for q in m.ARMS)
            assert f"| {site} {word} | {row} |" in text


def test_stage_bundle_matches_locked_groups_and_contains_no_records():
    from tools.evidence import cycle_breath_assets as assets

    assert assets.DEST.read_text() == assets.render()
    released = assets.bundle()
    assert released["model"] == json.loads(m.FIT.read_bytes())
    assert released["sha256"] == transfer.FIT
    for k, site in assets.study()[1].items():
        slim = released["sites"][k]
        assert slim["anchor"] == site["anchor"]
        assert slim["minutes"] == (5 if k == "toronto" else 6)
        for name in m.METRICS:
            groups = [
                (slim["all"], site["all"]),
                *((slim["loads"][key], row) for key, row in site["by_load"].items()),
            ]
            for reduced, full in groups:
                assert reduced["people"] == full["people"]
                assert reduced["stages"] == full["stages"]
                metric = reduced["metrics"][name]
                original = full["metrics"][name]
                assert metric["measured"] == round(original["mean"], 6)
                assert set(metric) == {*m.ARMS[:-1], "measured"}
                for arm in m.ARMS[:-1]:
                    for stat in ("mae", "mean"):
                        assert metric[arm][stat] == round(
                            original["methods"][arm][stat], 6
                        )
                    if reduced is slim["all"] and arm != "personal":
                        paired = original["paired"][arm]
                        assert metric[arm]["delta"] == round(paired["difference"], 6)
                        assert metric[arm]["interval"] == [
                            round(x, 6) for x in paired["interval"]
                        ]
                        assert metric[arm]["improved"] == paired["improved"]


def test_stage_browser_and_scorer_agree_on_all_six_methods():
    import shutil
    import subprocess
    from pathlib import Path

    if not shutil.which("node"):
        pytest.skip("requires Node")
    test = Path(__file__).with_name("world_cycle_breath.cjs")
    records = json.loads(subprocess.check_output(["node", str(test)], timeout=75))
    fit = transfer.frozen()
    for duration in (5, 6):
        selection = [r for r in records if r["y"]["minutes"] == duration]
        assert selection
        cases = []
        for row in selection:
            p, y = row["p"], row["y"]
            low = [p[k] for k in m.METRICS[:3]]
            cases.append(
                m.Rider(
                    p["age"],
                    p["mass"],
                    np.array([y["earlier"], p["watts"]]),
                    np.array([[*low, low[0] / low[1]], [99, 99, 9, 1]]),
                )
            )
        sim = score.simulate(cases, duration)
        for case, world, item in zip(cases, sim, selection, strict=True):
            predictions = score.predict(case, world, fit)
            actual = item["y"]["stages"]
            assert set(actual) == set(m.ARMS[:-1])
            for key, estimated in predictions.items():
                expected = m.ratio(estimated)[0]
                assert [actual[key][k] for k in m.METRICS] == pytest.approx(
                    expected, abs=1e-10
                )


def test_cycle_paper_uses_reviewed_data_and_shows_negative_results():
    from tools.evidence import cycle_breath_paper as report

    page = report.render()
    assert page == report.PAGE.read_text()
    assert "<script" not in page and "default-src 'none'" in page
    assert "?lang=auto#world/cycle-breath" in page
    assert 'href="cycle-breath.html"' in report.PAGE.with_name("index.html").read_text()
    for rev in [
        m.PLAN,
        report.INITIAL,
        report.FIRST,
        report.assets.LOCK,
        report.RESULT,
    ]:
        assert rev in page
    assert all(
        value in page
        for value in [
            "10.13026/hv8f-3w60",
            "10.1371/journal.pone.0226290",
            "10.1113/EP092256",
            "+0.615",
            "−0.356",
            "−1.657",
            "−3.205",
            "3.757",
            "2.770",
            "5.975",
            "4.838",
            "3.937",
            "11 / 13",
            "15 / 20",
            "불확실",
            "inconclusive",
            "integer centiseconds",
            "개인의 운동 안전성",
            "CC BY 4.0",
        ]
    )
    assert list(report.LABELS) == list(m.METRICS)
    assert list(report.NAMES) == list(m.ARMS)
    for key in report.LABELS:
        assert f'for="{key}"' in page and f'id="{key}"' in page
        assert page.count(f'class="result r-{key}"') == 1
    assert page.count("<polyline ") == 6
    assert page.count("<article ") == 2
