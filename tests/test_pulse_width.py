"""Adaptive pulse widths without personal files or a network."""

import json

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("scipy")
from tools.evidence import pulse_width_study as report

s = report.study
m = s.model
data = s.frozen.dose.d


def synthetic(seed=921):
    rng = np.random.default_rng(seed)
    ids = np.repeat(np.arange(10), np.arange(3, 13))
    n = len(ids)
    feature = rng.uniform(0, 0.1, (n, 48, 16))
    feature[:, :, 6:11] = 0
    feature[::4, 31:36, 6] = 0.25
    feature[:, 24, 2] = 1
    feature[:, :, 12:] = 1
    raw = rng.normal(size=(n, 48, 2)) * [15.0, 16.0] + [115.0, 75.0]
    position = rng.uniform(1.0, 20.0, (n, 1, 2))
    raw[:, 24:] += position
    raw[:10, 25:28, 1] = np.nan
    raw[12:21, 32, 0] = np.nan
    forecast = rng.normal(size=(n, 24, 2)) * 2 + [118.0, 75.0]
    return data.Windows(ids, feature, raw), forecast


def test_clock_features_and_missing_pairs():
    incoming = np.array(
        [
            [
                [110.0, 60.0],
                [None, 65],
                [200, 68],
                [195, 76],
                [180, 60],
                [135, 55],
                [130, 69],
            ]
        ],
        float,
    )
    x = m.summary(incoming, np.array([[110, 55.0]]))
    np.testing.assert_allclose(
        x[0], [1.0, 1.0, 45 / 20, 1.0, 9 / 15, 9 / 15, 16 / 15, 14 / 15]
    )
    incoming[0, 1, 0] = 800
    assert m.summary(incoming, np.array([[110.0, 55.0]]))[0, 2] == 4.0
    incoming[:, -1, 1] = np.nan
    with pytest.raises(ValueError):
        m.summary(incoming, np.array([[110.0, 55.0]]))


def test_plan_is_optional_and_timed():
    w, _ = synthetic()
    w.logs[:, :, :11] = 0
    w.logs[:, 29, 7] = 1
    w.logs[0, 30, 6:8] = 1
    w.logs[0, 36, 7] = 1
    w.logs[0, 37, 8] = 0.75
    np.testing.assert_array_equal(
        m.movement(w.logs, "index"), np.zeros((len(w.people), 2))
    )
    np.testing.assert_allclose(m.movement(w.logs, "recorded")[0], [1 / 6, 2.75 / 18])
    w.logs[:, :, 14] = 0
    assert not m.movement(w.logs, "recorded").any()


def test_profiled_newton_matches_full_stationary_equations():
    rng = np.random.default_rng(3)
    ids = np.repeat(np.arange(3), [2, 100, 3])
    weights = m.weights(ids)
    x = rng.standard_normal((105, 4))
    x[:, -1] = x[:, 0]
    y = abs(rng.standard_normal(105)) * np.exp(0.4 * x[:, 0])
    y[4:16] = 0
    p = m.solve(x, y, weights)
    a = np.column_stack((np.ones(105), x))
    np.testing.assert_allclose(report.audit.fit(a, weights, y), p, atol=1e-8)
    np.testing.assert_allclose(
        m.solve(x[:, :0], y, weights), np.log(weights @ (y * y)) / 2
    )
    for k in np.unique(ids):
        assert weights[k == ids].sum() == pytest.approx(1 / 3)
    with pytest.raises(ValueError):
        m.solve(x, np.zeros_like(y), weights)
    with pytest.raises(ValueError):
        m.solve(x, y, weights * 2)


@pytest.mark.parametrize("policy", ("index", "recorded"))
def test_out_of_person_fit_and_only_arrived_inputs(policy):
    w, f = synthetic()
    cal = w.people < 8
    a, b = w.subset(cal), w.subset(~cal)
    x, y = f[cal], f[~cal]
    train = s.calibrate(a, x, policy)
    fit = train.models(policy)
    curve = s.m.fit(a.people, a.future, x)[0]
    result = s.apply(b, y, curve, fit, policy)
    checks = report.audit.verify(a, x, train, fit, b, y, curve, result, policy)
    assert checks["inner_max"] < 1e-8
    assert checks["extra_max"] < 1e-8
    for key, est in result.items():
        if key not in s.LATE:
            np.testing.assert_array_equal(est.center, result[s.BASE].center)
    # All scored and intervening readings excluded. Prohibit channel leaks.
    b.future[:, 6:] = 808
    changed = s.apply(b, y, curve, fit, policy)
    for k in result:
        if k in s.LATE:
            assert not np.array_equal(result[k].center, changed[k].center)
        else:
            np.testing.assert_array_equal(result[k].center, changed[k].center)
            np.testing.assert_array_equal(result[k].half, changed[k].half)
    b.future[:, 8, 0] = 1.0
    b.future[:, 9:] = 100.0
    dirty = s.apply(b, y, curve, fit, policy)
    for name in set(changed).difference({"extra_pair"}):
        np.testing.assert_array_equal(dirty[name].center, changed[name].center)
        np.testing.assert_array_equal(dirty[name].half, changed[name].half)
    b.future[:, 8] = np.nan
    missing = s.apply(b, y, curve, fit, policy)
    for name in s.LATE:
        np.testing.assert_allclose(missing[name].center, result[s.BASE].center)
        np.testing.assert_allclose(missing[name].half, result[s.BASE].half)
    assert not np.intersect1d(a.people, b.people).size
    with pytest.raises(ValueError):
        s.calibrate(w, f, policy)


def test_inner_held_person_and_calibration_people_are_disjoint():
    w, f = synthetic()
    rows = w.people < 8
    train = w.subset(rows)
    forecast = f[rows]
    out = s.calibrate(train, forecast, "index")
    for person in np.unique(train.people):
        other = train.people != person
        fit = s.m.fit(train.people[other], train.future[other], forecast[other])[0]
        estimate = s.predict(fit, forecast[~other], train.future[~other, :6])
        np.testing.assert_allclose(
            out.relative[~other],
            m.Z
            * abs(train.future[~other][:, s.m.LEADS] - estimate.center)
            / estimate.half,
        )
    train.logs[:, 24:, 6:12] = 1.0
    train.logs[:, 25:, 2:6] = 0.2
    np.testing.assert_array_equal(out.features, s.factors(train, forecast, "index"))
    np.testing.assert_array_equal(
        s.frozen.inputs(train, "first", "index"),
        s.frozen.inputs(w.subset(rows), "first", "index"),
    )
    mask = w.people % 7 == 0
    with pytest.raises(ValueError):
        s.frozen.partition(w.people, mask)


def test_movement_strata_only_for_scoring():
    w, _ = synthetic()
    w.logs[:, :, 6:11] = 0
    for idx, start, end in [
        (1, 24, 26),
        (2, 30, 31),
        (3, 29, 31),
        (4, 24, 25),
        (4, 35, 36),
        (5, 36, 37),
    ]:
        w.logs[idx, start:end, 6] = 0.01
    masks = report.score.groups(w, "brno")
    for name, expected in [
        ("active", [1, 2, 3, 4]),
        ("touching", [3]),
        ("apart", [4]),
        ("past_only", [1]),
        ("later_only", [2]),
        ("both", [3, 4]),
    ]:
        assert np.flatnonzero(masks[name]).tolist() == expected
    assert set(report.score.groups(w, "duke")) == {"all"}
    assert (
        np.sum(
            [masks[k] for k in ("neither", "past_only", "later_only", "both")], axis=0
        )
        == 1
    ).all()


def test_all_bins_scored_and_no_optimization_in_external_application():
    summary = json.loads(report.REPORT.read_text())
    weights = json.loads(report.FITS.read_text())
    assert weights["prior_fit"] == report.prior.digest(report.prior.FITS)
    assert summary["baseline"] == report.prior.digest(report.prior.REPORT)
    assert summary["protocol"] == weights["protocol"] == report.PLAN
    assert set(weights["fits"]) == {"index", "recorded"}
    for site, n, count in [("brno", 3074, 56), ("duke", 392, 14)]:
        for policy in s.frozen.POLICIES:
            table = summary["sites"][site][policy]
            checks = table["audit"]
            assert table["reproduced"] and len(checks) == (7 if site == "brno" else 0)
            values = table["groups"]
            assert values["all"]["people"] == count and values["all"]["bins"] == n
            for group in values.values():
                if group["people"] < 10:
                    assert set(group) == {"bins", "people"}
                    continue
                refs = group["methods"]
                for key, row in refs.items():
                    if key not in s.LATE:
                        assert row["mae"] == refs[s.BASE]["mae"]
                    total = (
                        np.array(row["coverage"])
                        + row["below"]
                        + np.array(row["above"])
                    )
                    np.testing.assert_allclose(total, 1, rtol=0, atol=2e-9)
                diff = np.array(refs["pulse"]["score"]) - np.array(
                    refs["constant"]["score"]
                )
                np.testing.assert_allclose(
                    group["paired"]["pulse_minus_constant"]["score"]["mean"],
                    diff,
                    rtol=0,
                    atol=2e-9,
                )
