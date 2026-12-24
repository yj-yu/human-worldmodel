"""Test the pulse detector, training split and published count identities offline."""

import json

import numpy as np
import pytest

from tools.evidence import room_moisture as m
from tools.evidence.room_moisture_check import detect, l2


def columns(n=900, points=(30, 340, 630)):
    ticks = np.arange(n, dtype=np.int64)
    minute = ticks.astype(float)
    water = np.full(n, 42.0)
    for t in points:
        water[t : t + 4] += 14
    return (
        ticks * m.ridge.DELTA_NS,
        19 + minute / 500,
        40 + 2 * np.sin(minute / 30),
        20 + minute / 1000,
        44 + 2 * np.sin(minute / 25),
        23 + minute / 300,
        water,
    )


def test_only_contemporaneous_and_previous_readings_enter_the_forecast():
    c = columns()
    events, report = m.samples(*c)
    assert events.tick.tolist() == [30, 340, 630]
    assert report["marked"] == 9 and report["within_hour"] == 6
    c[2][36] += 7
    c[4][36] = np.nan
    c[6][31:45] = np.nan
    after, _ = m.samples(*c)
    assert events.y[0] != after.y[0]
    for k, before in events.x.items():
        np.testing.assert_array_equal(before[0], after.x[k][0])
    assert m.samples(*c, matching=True)[0].tick.tolist() == [340, 630]


def test_guard_includes_exactly_one_hour_and_counts_missing_targets():
    c = columns(points=(19, 33, 48))
    events, a = m.samples(*c)
    # Marks at 19 through 21 suppress 33. Marks at 33 through 35 suppress through 47.
    assert events.tick.tolist() == [19, 48]
    assert a["marked"] == 9
    c = columns(points=(19, 33))
    c[2][25] = np.nan
    data, a = m.samples(*c)
    assert a["invalid_target"] == 1 and not len(data.y)
    pulse = m.mark(
        np.array([5.0, 5.0, 5.0, 7.0, 7.0, 7.0]),
        np.array([5.0, 5.0, 5.0, 5.5, 5.51, 5.0]),
    )
    assert pulse.tolist() == [False, False, False, True, False, True]


@pytest.mark.parametrize(
    "case", ["gap", "duplicate", "history", "out_of_range", "target", "off_grid"]
)
def test_rejects_incomplete_event_windows(case):
    c = columns()
    if case == "gap":
        c[0][20] += 1
    if case == "duplicate":
        c[0][68] = c[0][36]
    if case == "history":
        c[4][15] = np.nan
    if case == "out_of_range":
        c[5][29] = 51
    if case == "target":
        c[2][36] = 0
    if case == "off_grid":
        c[0][:78] += 1
    assert m.samples(*c)[0].tick.tolist() == [340, 630]


def test_prior_day_uses_two_exact_labels_and_no_neighbor_substitution():
    c = columns()
    data, a = m.samples(*c, matching=True)
    assert a["missing_prior"] == 1
    assert data.tick.tolist() == [340, 630]
    now = m.pressure(c[5][52], c[6][52])
    prev = m.pressure(c[5][49], c[6][49])
    assert data.x["prior_day"][0, -1] == pytest.approx(now - prev)
    c[0][49] += m.ridge.DELTA_NS
    assert m.samples(*c, matching=True)[0].tick.tolist() == [630]
    assert m.samples(*c)[0].tick.tolist() == [30, 340, 630]


def test_clock_scan_and_independent_regularized_solution():
    c = columns(n=1100, points=range(15, 1048, 18))
    for matched in (False, True):
        events, _ = m.samples(*c, matching=matched)
        reference = detect(c, matched)
        alt = "prior_day" if matched else "fixed"
        np.testing.assert_allclose(events.x["pulse"], reference[:, :9], atol=1e-12)
        np.testing.assert_allclose(
            events.x[alt][:, -2:], reference[:, 9:11], atol=1e-12
        )
        np.testing.assert_allclose(events.y, reference[:, -1], atol=1e-12)
        homes = np.split(reference, [15, 32])
        beta = m.ridge.fit_ridge(
            [d[:, :-1] for d in homes[:2]], [d[:, -1] for d in homes[:2]]
        )
        np.testing.assert_allclose(
            beta[0] + homes[2][:, :-1] @ beta[1:], l2(homes[:2], homes[2]), atol=2e-11
        )


def test_withheld_outcomes_cannot_change_training_or_other_features():
    homes = {
        k: m.samples(*columns(points=(30 + k, 360 + k, 660 + k)))[0]
        for k in range(1, 6)
    }
    before = m.evaluate(homes)
    homes[1].y[:] += 3
    after = m.evaluate(homes)
    assert before["folds"][1]["coefficients"] == after["folds"][1]["coefficients"]
    assert before["folds"][2]["coefficients"] != after["folds"][2]["coefficients"]
    assert before["folds"][1]["metrics"] != after["folds"][1]["metrics"]
    assert "local_vs_pulse" not in m.evaluate(dict(list(homes.items())[:4]))


def test_report_balances_counts_and_uses_strict_pressure_threshold():
    threshold = m.pressure(12.0, 100.0)
    assert m.matrix(
        np.array([threshold, threshold + 1]), np.array([threshold + 1, threshold])
    ) == {"hit": 0, "miss": 1, "false_alarm": 1, "correct_negative": 0}
    report = json.loads(m.OUTPUT.read_text())
    assert report["plan"] == m.PLAN
    for name, total in (("primary", 1596), ("timing", 1592)):
        panel = report[name]
        assert sum(a["used"] for a in panel["coverage"].values()) == total
        for h, a in panel["coverage"].items():
            assert (
                a["origins"]
                == a["incomplete_clock"]
                + a["invalid_history"]
                + a["no_mark"]
                + a["marked"]
            )
            assert (
                a["marked"]
                == a["within_hour"]
                + a["invalid_target"]
                + a["missing_prior"]
                + a["used"]
            )
            for table in panel["folds"][h]["above_12C"].values():
                assert sum(table.values()) == a["used"]
        overall = m.ridge.summary(panel["folds"], "local", "pulse")
        assert overall["avg_gain"] == pytest.approx(
            panel["local_vs_pulse"]["avg_gain"], abs=2e-7
        )
        assert not overall["consistent"] and overall["positive"] == 4
    assert report["primary"]["fixed_vs_pulse"]["consistent"]
