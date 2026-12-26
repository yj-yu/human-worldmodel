"""Unlabelled adaptation. Only the scoring layer can see target outcomes."""

from __future__ import annotations

import json

import pytest

np = pytest.importorskip("numpy")

from human_worldmodel.learning.blood_shift import EarlyGlucose, ReferenceRisk
from tools.evidence import blood_shift as study
from tools.evidence import blood_shift_check as independent


def sample(n=17, seed=33):
    rng = np.random.default_rng(seed)
    return np.exp(rng.normal(size=(n, 5, 2)) * 0.35) * [120, 20]


def test_frozen_rule_matches_prior_and_nested_ratio_identity():
    x = sample()
    y = sample(14, 26)
    model = study.fit(x)
    expected = study.study.transfer(x, y[:, :2])
    estimates = model.predict_log(y[:, :2])
    for name in estimates:
        np.testing.assert_allclose(expected[name][:, :, 0], estimates[name])
    for table in model.offsets(x[:, :2]).values():
        np.testing.assert_allclose(table.mean(axis=0), 0, atol=1e-14)
    d = model.offsets(y[:, :2])["conditional"]
    np.testing.assert_allclose(estimates["joint"] - estimates["own"], d, atol=1e-14)


def test_future_outcomes_cannot_become_unlabelled_references():
    x = sample()
    y = sample(14, 26)
    model = study.fit(x)
    ref = y[1:9, :2]
    earlier = model.predict_log(y[:1, :2], ref)
    with pytest.raises(ValueError):
        model.predict_log(y[:1, :2], y[1:9])
    y[:, 2:] *= 25
    after = model.predict_log(y[:1, :2], y[1:9, :2])
    for method in earlier:
        np.testing.assert_array_equal(earlier[method], after[method])
    joint = model.predict_log(ref)["joint"]
    own = model.predict_log(ref)["own"]
    np.testing.assert_allclose(
        earlier["conditional"],
        earlier["joint"] - (joint - own).mean(axis=0),
        atol=1e-14,
    )
    # A common additive shift of all log insulin ratios in the target
    # cancels from each adjusted rule but changes the frozen joint prediction.
    y[:, 1, 1] *= 2
    shifted = model.predict_log(y[:1, :2], y[1:9, :2])
    assert not np.allclose(earlier["joint"], shifted["joint"])
    for key in ("own", "conditional", "ratio_only"):
        np.testing.assert_allclose(earlier[key], shifted[key], atol=1e-14)


def test_constant_insulin_ratio_and_invariance_to_assay_unit_changes():
    x = sample()
    x[:, 1, 1] = 2 * x[:, 0, 1]
    y = sample(13, 45)
    model = study.fit(x)
    assert not model.slope.any()
    predictions = model.predict_log(y[:1, :2], y[1:, :2])
    for method in ("conditional", "joint", "ratio_only"):
        np.testing.assert_allclose(predictions[method], predictions["own"])
    model = study.fit(sample())
    other = study.fit(sample() * [1, 6])
    ref = y[1:, :2]
    a = model.predict_log(y[:1, :2], ref)
    b = other.predict_log(y[:1, :2] * [1, 8], ref * [1, 4])
    for k in a:
        np.testing.assert_allclose(a[k], b[k])


@pytest.mark.parametrize("n", [3, 4, 6, 9])
def test_risks_match_disjoint_enumeration_and_sample_covariance(n):
    a = np.random.default_rng(n).normal(size=(n, 3))
    for b in (a, np.zeros_like(a), -2 * a, np.roll(a, 1, axis=0)):
        risk = ReferenceRisk.from_rows(a, b)
        exact, _ = independent.direct(a, b)
        cov = independent.finite(a, b)
        np.testing.assert_allclose(risk.bias, (a - b).mean(axis=0), atol=1e-14)
        for k in range(1, n):
            np.testing.assert_allclose(risk.mse(k), exact[k - 1], atol=1e-14)
            np.testing.assert_allclose(risk.mse(k), cov[k - 1], atol=1e-14)
        np.testing.assert_array_equal(risk.sampling(n - 1), 0)


@pytest.mark.parametrize("bad", [0, -1, np.nan, np.inf, -np.inf])
def test_invalid_measurements_or_reference_counts_fail_closed(bad):
    q = sample()
    p = q[:, :2].copy()
    p[0, 1, 0] = bad
    with pytest.raises(ValueError):
        EarlyGlucose.fit(p, q[:, 2:, 0])
    with pytest.raises(ValueError):
        EarlyGlucose.fit(q[:, :2], q[:, 2:, 1:2])
    with pytest.raises(ValueError):
        study.fit(q).predict_log(p)
    for value in (p, q[:, :2], q[:2, :, 0]):
        with pytest.raises(ValueError):
            ReferenceRisk.from_rows(value, value)
    risk = ReferenceRisk.from_rows(q[:, :, 0], q[:, :, 1])
    for k in (0, 17, 2.5, True):
        with pytest.raises(ValueError):
            risk.mse(k)


def test_report_recovers_primary_and_paired_visit_population():
    r = json.loads(study.OUTPUT.read_text())
    assert r["plan"] == study.PLAN
    assert r["k"] == 8
    assert len(r["routes"]) == 6
    primary = r["routes"]["sugar_to_norway"]
    methods = primary["methods"]
    assert r["primary"]["delta"] == pytest.approx(
        methods["conditional"]["by_k"][7] - methods["own"]["mean"]
    )
    assert r["primary"]["normal_95"][0] < 0 < r["primary"]["normal_95"][1]
    assert r["primary"]["source"]["n"] == 91
    assert r["primary"]["target"]["n"] == 57
    for path, study_scores in r["routes"].items():
        m = study_scores["methods"]
        np.testing.assert_allclose(
            m["conditional"]["bias"], m["own"]["bias"], atol=1e-14
        )
        for method in ("conditional", "ratio_only"):
            assert len(m[method]["by_k"]) == study_scores["n"] - 1
            assert np.all(np.diff(m[method]["by_k"]) <= 1e-14)
        if path in r["paired"]:
            draws = r["paired"][path]
            assert study_scores["n"] == 10
            assert draws["exercise"]["n"] == draws["rest"]["n"] == 9
