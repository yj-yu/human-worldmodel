"""Continuous input dynamics, eligibility, person weighting and information boundaries."""

from __future__ import annotations

import json
from collections import Counter
from dataclasses import replace
from datetime import datetime

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("scipy")
from tools.evidence import intake_fit as fit

d = fit.data
m = fit.m


def test_unit_impulse_peaks_at_the_named_scales():
    phi = m.drive(
        [m.Intake(3.125, 0, tuple(m.DOSE))], [3.125 + delay for delay in m.TAU]
    ).reshape(3, 3, 3)
    for j in range(3):
        np.testing.assert_allclose(phi[j, j], 1, atol=2e-14, rtol=0)
        assert np.all(np.delete(phi[:, j], j, axis=0) < 1)


def test_partial_overlapping_inputs_conserve_mass_and_split_exactly():
    meal = m.Intake(2.25, 21.25, (50, 22, 10))
    extra = m.Intake(8.75, 1.15, (10, 1, 1))
    tail = m.Intake(37.5, 150, (10, 5, 2))
    start = m.Intake(0, 0, (1, 1, 1))

    def audit(t, s):
        f = min(1, max(0, (t - meal.at) / meal.minutes))
        g = min(1, max(0, (t - extra.at) / extra.minutes))
        h = min(1, max(0, (t - tail.at) / tail.minutes))
        amount = (
            np.array(meal.grams) * f
            + np.array(extra.grams) * g
            + np.array(tail.grams) * h
            + np.array(start.grams)
        )
        np.testing.assert_allclose(s.delivered * m.DOSE, amount, atol=1e-12)
        np.testing.assert_allclose(s.balance(), 0, atol=5e-14)
        assert np.all(s.stores >= 0) and np.all(s.released >= 0)

    a = m.drive([meal, extra, tail, start], audit=audit)
    half = replace(meal, minutes=meal.minutes / 2, grams=(25, 11, 5))
    b = m.drive(
        [tail, start, replace(half, at=half.at + half.minutes), extra, half],
        audit=audit,
    )
    np.testing.assert_allclose(a, b, atol=1e-13, rtol=0)
    duplicate = m.drive([meal, meal])
    np.testing.assert_allclose(
        duplicate, m.drive([replace(meal, grams=(100, 44, 20))]), atol=1e-14
    )
    sparse = m.drive([meal, extra, tail, start], [25, 55, 120])
    np.testing.assert_allclose(sparse, a[[4, 10, 23]], atol=1e-13, rtol=0)


def test_future_intake_or_future_sensor_cannot_rewrite_an_earlier_output():
    x = sample(2)
    weights = np.asarray(json.loads(d.FIT.read_text())["readout"])
    a = m.forecast(weights, x.history, x.minute, x.items)
    future = replace(
        x, items=x.items + (m.Intake(44.25, 14, (24, 2, 1)),), target=x.target + 80
    )
    b = m.forecast(weights, future.history, future.minute, future.items)
    np.testing.assert_array_equal(a[:8], b[:8])
    assert not np.allclose(a[9:], b[9:])
    np.testing.assert_array_equal(replace(x, target=x.target * 5).design(), x.design())
    assert m.forecast(weights, x.history, x.minute, x.items, [0])[0] == x.history[-1]


def sample(i, shift=0):
    h = np.linspace(92, 95, 24) + i
    h[2] = h[-2] = np.nan
    y = np.linspace(105, 110, 24) + shift
    y[1] = np.nan
    return d.Episode(i, 370, h, y, (m.Intake(2.1, 15, (50 + i, 11, 10)),), True, None)


def test_whole_person_exclusion_and_balanced_repeated_starts():
    series = [sample(2), sample(5), sample(9), sample(5, 8)]
    t = fit.training(series)
    more = fit.training(series + [series[1], series[3]])
    np.testing.assert_allclose(t.solve(), more.solve(), atol=2e-13)
    np.testing.assert_allclose(
        t.held_out(5), fit.training([sample(2), sample(9)]).solve(), atol=2e-13
    )
    changed = fit.training([series[0], sample(5, 99), series[2]])
    np.testing.assert_allclose(
        t.held_out(5, [1, 3, 2]), changed.held_out(5, [1, 3, 2]), atol=2e-13
    )
    assert not np.allclose(t.solve(), changed.solve())
    with pytest.raises(ValueError):
        t.held_out(5, [0, 2, 0])
    with pytest.raises(ValueError):
        fit.training([replace(series[0], quiet=False)])
    with pytest.raises(ValueError):
        fit.training(
            [
                replace(
                    series[0], items=series[0].items + (m.Intake(35, 15, (10, 1, 2)),)
                )
            ]
        )


def test_time_only_offsets_require_agreement_and_do_not_change_start_selection():
    x = np.full(120, 100.0)
    a = ["2001-05-05 10:14:10", "10:22:40", ("22", "0", "2")]
    b = [a[0], "10:22:40", ("15", "2", "3")]
    j = d.d.index(datetime(2001, 5, 5, 10, 14, 10)) - 36
    for end, gap in [
        ("10:22:40", 8.5),
        ("", ""),
        ("10:23:40", None),
        ("09:11", None),
        ("2001-05-06 10:22:40", None),
    ]:
        groups = d.align([a, [b[0], end, b[2]]], j, len(x))
        (e,) = d.session(0, j, x, groups, Counter())
        assert e.single and e.quiet and e.reported == (gap or None)
        assert e.items[0].at == pytest.approx(4 + 1 / 6)
        assert e.actions("merged")[0].grams == (37, 2, 5)
    groups = d.align([a, ["2001-05-05 10:14:11", *b[1:]]], j, len(x))
    assert not list(d.session(0, j, x, groups, Counter()))


def test_combination_filters_use_bins_not_food_names():
    x = np.full(90, 100.0)
    valid = [(1, (20, 2, 1), None)]
    g = {24: valid, 36: valid, 48: valid, 60: valid}
    e, *others = d.session(0, 0, x, g, Counter())
    assert e.quiet and not e.single and e.second == 61
    assert not e.later_ten and len(e.items) == 2
    assert not any(w.quiet for w in others)
    g[35] = [(3, (5, 0, 0), None), (4, (5, 0, 0), None)]
    e, *_ = d.session(0, 0, x, g, Counter())
    assert e.later_ten and e.second == 58
    for bad in ([(0, (200, 0, 0), None)], [(0, (None, 0, 0), None)]):
        assert not list(d.session(0, 0, x, {24: valid, 26: bad}, Counter()))


@pytest.mark.parametrize("times", [[2, 1], [1, 1], [-3], [np.nan], [np.inf], []])
def test_invalid_queries_fail_closed(times):
    with pytest.raises(ValueError):
        m.drive([], times)


def test_invalid_actions_and_unknown_history():
    with pytest.raises(ValueError):
        m.Intake(0, -5, (25, 1, 0))
    with pytest.raises(ValueError):
        m.Intake(0, 3, (25, np.nan, 0))
    with pytest.raises(ValueError):
        m.Intake(0, 3, (25, -1, 0))
    with pytest.raises(ValueError):
        m.drift([np.nan] * 24, 0)
    with pytest.raises(ValueError):
        m.drift([60] * 23 + [np.nan], 0)
    with pytest.raises(ValueError):
        m.schedule(sample(1).items, "reported", None)


def test_aggregating_errors_weights_people_then_starts_then_available_bins():
    from tools.evidence import intake_score as score

    ok = np.ones((4, 8), dtype=bool)
    ok[0, 1:] = False
    ok[3] = False
    w = score.weights(np.array([2, 7, 2, 7]), ok)
    np.testing.assert_allclose(w.sum(1), [0.5, 1, 0.5, 0])
    assert w[0, 0] == 0.5 and w[1, 0] == 0.125


def test_later_or_earlier_delivery_uses_same_amount_with_different_information():
    x = sample(2)
    y = replace(
        x,
        items=x.items
        + (m.Intake(59.9, 15, (23, 1, 1)), m.Intake(61.5, 15, (15, 0, 8))),
    )
    assert y.later_ten and y.second == 59.9
    for name in ("merged", "spread", "midpoint", "timed"):
        grams = np.sum([a.grams for a in y.actions(name)], axis=0)
        np.testing.assert_array_equal(grams, [90, 12, 19])
    np.testing.assert_array_equal(y.design()[:11], y.design("first")[:11])
    assert np.any(y.design()[:11] != y.design("merged")[:11])
    assert y.actions("first") == x.items


def test_sufficient_statistic_estimates_match_augmented_least_squares():
    from tools.evidence import intake_check as check
    from tools.evidence import intake_score as score

    singles = [sample(i, i) for i in range(16)] + [sample(0, 3)]
    train = fit.training(singles)
    matrices = check.matrices(singles)
    np.testing.assert_allclose(check.solve(matrices), train.solve(), atol=2e-12)
    seq = [
        replace(e, items=e.items + (m.Intake(40.125, 15, (22, 3, 5)),)) for e in singles
    ]
    v = score.Evaluation.make(seq, m.MODES, train, False)
    for state, items in zip(seq, v.designs["timed"], strict=True):
        np.testing.assert_allclose(
            items, check.independent(state, "timed"), rtol=0, atol=2e-12
        )
    r = score.interval(train, v, False, reps=43)
    assert r["refits"] == 43 and r["percentile95"][0] < r["percentile95"][1]
    assert r == score.interval(train, v, False, reps=43)


def sequence(*times):
    return replace(
        sample(3),
        items=sample(3).items + tuple(m.Intake(t, 15, (20, 3, 2)) for t in times),
    )


def test_second_entry_has_an_exact_timestamp_and_a_preceding_measurement():
    from tools.evidence import intake_update as u

    assert u.subset(sequence(10)) == "missing_at_issue"  # Bin ending at +10 is absent.
    assert u.subset(sequence(12.9)) == "missing_at_issue"
    assert u.subset(sequence(94.9)) == "use"
    assert u.subset(sequence(95)) == "late"
    assert u.subset(sequence(39.4, 39.4, 65)) == "use"
    assert u.subset(sequence(39.4, 39.5, 65)) == "third"
    assert u.subset(sequence(39.4, 64.99)) == "third"
    x = sequence(37)
    x.target[7:9] = np.nan
    assert u.subset(x) == "sparse"


def test_later_entry_estimates_ignore_events_after_the_evaluation_horizon():
    from tools.evidence import intake_update as u

    w = np.array(json.loads(d.FIT.read_text())["readout"])[None, :]

    def compare(e):
        return u.Panel.prepare([e]).errors(w)

    a = compare(sequence(40))
    b = compare(sequence(40, 70, 83, 90))
    for key, value in a.items():
        if "/" in key:
            np.testing.assert_array_equal(value, b[key])
    assert a["full"] != b["full"]
    for out in (a, b):
        assert out["full"] == pytest.approx(
            out["avoid_early_before"]
            + out["avoid_early_after"]
            + out["add_later_after"],
            abs=1e-12,
        )
        assert out["30/shift/revised_logged-revised_first"] == pytest.approx(
            out["30/shift/logged-first"], abs=1e-12
        )
        assert np.all(out["30/shift/logged-first"] > 0)


def test_future_cgm_is_not_used_to_correct_prior_forecasts():
    from tools.evidence import intake_update as u

    w = np.array(json.loads(d.FIT.read_text())["readout"])[None, :]
    x = sequence(25.23)
    a = u.Panel.prepare([x]).errors(w)
    x.target[8:] = 250
    b = u.Panel.prepare([x]).errors(w)
    for key, value in a.items():
        if key.startswith("early/") or "/shift/" in key:
            np.testing.assert_array_equal(value, b[key])
    assert a["30/mae/revised_logged"] != b["30/mae/revised_logged"]
