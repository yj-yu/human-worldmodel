"""History available at prediction, training score and conditional risk checks."""

import numpy as np
import pytest

from tools.evidence import destination_model as model
from tools.evidence import destination_study as study
from tools.evidence import time_use_data as data
from tools.evidence import time_use_model as base


def test_predecessor_is_a_distinct_observed_class_even_between_grid_points():
    v = np.zeros((3, 1440), dtype=np.uint8)
    v[:, 12:13] = 2
    v[:, 13:30] = 1
    v[:, 30:61] = 4
    v[1, 61:] = 5
    v[2, 12:13] = 3
    d = data.Diaries(v, np.array([False, False, True]), np.array([1.0, 1.25, 0.75]))
    g, p = data.with_history(d)
    assert p[0, :6].tolist() == [data.N, 2, 1, 1, 1, 4]
    assert p[2, :3].tolist() == [data.N, 3, 1]
    assert g.future[0, 4] != g.future[1, 4]
    for x in (p, g.current, g.age, g.clock):
        np.testing.assert_array_equal(x[0, :5], x[1, :5])
    seen = data.with_history(d, 7)[1]
    assert seen[0, 4] == 4
    stats = model.changed_counts(g, p)
    assert stats[1, 1, 0, 2, 4] == 2.25
    assert stats[1, 96, 0, 3, 4] == 0.75
    assert stats.sum() == pytest.approx(
        np.sum(d.weight[:, None] * ((g.current != g.future) & (p < data.N)))
    )
    with pytest.raises(ValueError, match="onset"):
        model.changed_counts(g, g.current)


def test_regularised_conditional_fit_and_binary_switch_invariance():
    rng = np.random.default_rng(72)
    joint = base.fit(rng.gamma(2.0, size=base.SHAPE))
    table = np.zeros(model.SHAPE)
    # A is eight times as common just after A was interrupted.
    i = 2
    for j in [1, 4]:
        table[i, :, 0, j, 1] = 1
        table[i, :, 0, j, 4] = 1
        table[i, :, 0, j, j] = 8
    x = study.probabilities(joint)
    adjusted = model.estimate(joint, table, True)
    hist = study.probabilities(joint, adjusted)
    age = study.probabilities(joint, model.estimate(joint, table, False))
    for t in [x, hist, age]:
        np.testing.assert_allclose(t.full.sum(-1), 1, atol=1e-14)
        np.testing.assert_allclose(t.destination.sum(-1), 1, atol=1e-14)
        np.testing.assert_array_equal(t.switch, x.switch)
        np.testing.assert_array_equal(
            t.full[:, :, model.A, data.N], x.full[:, :, model.A, data.N]
        )
        idx = np.arange(model.N)
        np.testing.assert_allclose(
            t.full[idx, :, :, :, idx],
            np.broadcast_to((1 - t.switch)[..., None], t.full.shape[:-1]),
        )
        assert (t.full > 0).all()
    np.testing.assert_allclose(x.full[:, :, :, 0], joint.probabilities())
    np.testing.assert_array_equal(
        age.destination[:, :, :, 1], age.destination[:, :, :, 4]
    )
    assert np.all(hist.destination[i, :, 0, 1, 1] > hist.destination[i, :, 0, 4, 1])
    assert np.all(hist.destination[i, :, 0, 4, 4] > hist.destination[i, :, 0, 1, 4])
    # Gradient of the objective at the solution, independent of the
    # Newton implementation. The residual on each offset equals -ridge * offset.
    fitted = (
        table[i].sum(-1)[..., None] * hist.destination[i, :, : model.A, : model.N, :]
    )
    err = fitted - table[i]
    for derivative, coef in [
        (err.sum((0, 2)), adjusted.age[i]),
        (err.sum((0, 1)), adjusted.prior[i]),
        (np.trace(err, axis1=2, axis2=3).sum(0), adjusted.back[i]),
    ]:
        np.testing.assert_allclose(derivative + base.RIDGE * coef, 0, atol=1e-7)


def test_bootstrap_keeps_years_paired_and_counts_only_switches(monkeypatch):
    monkeypatch.setattr(study, "REPLICATES", 201)
    difference = np.array([[0.5, 0], [0.1, -0.1]])
    changed = np.array([[True, False], [True, True]])
    weights = np.array([1.0, 2.0])
    # One diary per year forces the draws to be exactly the original pair.
    assert study.interval(difference, changed, weights, [1, 1]) == pytest.approx(
        [0.1, 0.1]
    )
    difference[0, 1] = 0.9
    with pytest.raises(ValueError, match="switched"):
        study.interval(difference, changed, weights, [1, 1])


def test_unknown_survey_archive_is_rejected_before_read(tmp_path):
    with pytest.raises(ValueError, match="Unpinned"):
        data.files(tmp_path, False, (2000,))
