"""Synthetic time-order windows. No source records needed."""

from __future__ import annotations

import json
import shutil

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import motion_order_plot as plot
from tools.evidence import motion_order_study as study

m = study.m


def raw(n=6):
    logs = np.zeros((n, 36, 16), np.float32)
    logs[:, :, 12:] = 1
    logs[:, 23, 2:6] = [1, 1.5, 1.2, 1.2]
    logs[:, 25:29, 6] = 1
    logs[:, 34:36, 7] = 1
    pairs = np.broadcast_to([90.0, 72.0], (n, 36, 2)).copy()
    pairs[:, 25:29, 1] += 30
    pairs[:, 34:36, 1] += 65
    pairs[:, 5, 0] = np.nan
    pairs[:, 19, 1] = np.nan
    return np.arange(n), np.full(n, 120), logs, pairs


def test_selection_timing_missingness_fractional_exposure_and_unfinished_meal():
    ids, time, logs, pairs = raw(11)
    time[1] = 150
    pairs[2, 23, 1] = np.nan
    pairs[3, 28, 1] = np.nan
    logs[4, 27, 11] = 0.1
    logs[5, 26, 7] = 0.001
    logs[6, 24:, 6:8] = 0
    logs[7, 24:, 6:8] = 0
    logs[7, 29:31, 6] = 1
    pairs[8, :7, 1] = np.nan
    pairs[9, :, 0] = np.nan
    logs[9, 23, 13] = 0
    logs[10, 21, 11] = 0.01
    logs[10, 24:, 6:8] = 0
    logs[10, 24:28, 8] = 0.5
    z, c = m.exposures(ids, time, logs, pairs)
    assert c["displaced"] == 3
    assert list(z.person) == [0, 9, 10]
    assert list(z.quiet) == [True, True, False]
    np.testing.assert_allclose(z.delivered[0, 23:26], [[25, 8, 10]] * 3, atol=1e-6)
    assert not z.delivered[1].any()
    assert np.isnan(z.previous[1, :, 0]).all()
    path = z.paths()
    assert np.array_equal(path["clock"], path["reverse"][:, ::-1])
    for other in ("reverse", "spread"):
        np.testing.assert_allclose(path[other].sum(1), path["clock"].sum(1))
    assert not path["still"].any()


def test_external_uses_only_pulse_and_steps():
    ids, time, logs, pairs = raw(4)
    steps = np.full((4, 36), 299.0)
    steps[:, 24:26] = 300
    steps[1, 0] = np.nan
    steps[2, -1] = np.nan
    steps[3, 31] = 700
    z, _ = m.exposures(ids, time, logs, pairs, steps)
    assert list(z.person) == [0, 3]
    assert not z.motion[:, :, 1:].any() and z.motion.sum() == 5
    assert not z.delivered.any() and np.isnan(z.previous[:, :, 0]).all()
    assert not z.supplied[:, :, 0].any() and z.supplied[:, :, 1].all()


def test_future_pulse_changes_only_score_and_browser_has_no_target():
    raw_data = raw()
    before, _ = m.exposures(*raw_data)
    raw_data[3][:, 24:, 1] = 175
    after, _ = m.exposures(*raw_data)
    engine = study.Observer.public()
    first = study.project(before, engine)
    assert np.array_equal(first, study.project(after, engine))
    # First different movement at bin 1 for clock vs still.
    assert np.array_equal(first[:, 0, 0], first[:, 3, 0])
    assert not np.array_equal(first[:, 0, 1], first[:, 3, 1])
    if shutil.which("node"):
        np.testing.assert_allclose(
            first, study.javascript(before, before.paths(), None), atol=1e-6, rtol=0
        )


def test_centered_baseline_lags_and_pair_weights():
    ids, time, logs, pairs = raw(10)
    ids[5:] = 0
    logs[:, 22:24, 10] = 1
    z, _ = m.exposures(ids, time, logs, pairs)
    x = study.ridge_design(z)
    assert x.shape == (10, 12, 15)
    np.testing.assert_allclose(x.mean(axis=1), 0, atol=1e-14)
    assert x[0, 0, 9] > 0 and x[0, 1, 9] < 0
    assert x[0, 1, 14] > 0 and x[0, 2, 14] < 0
    one = z.subset(np.arange(5))
    np.testing.assert_allclose(study.fit_linear(z), study.fit_linear(one), atol=1e-9)
    y = z.target
    flip = y.copy()
    flip[z.person == 0, 0] += 12
    stats = study.summarize(z, {"clock": y + 2, "reverse": flip}, 316)
    assert stats["people"] == 5
    d = stats["centeredClockMinus"]["reverse"]
    assert d["mean"] == pytest.approx(-11 / 5)
    assert d["tied"] == 4 and d["better"] == 1
    assert stats["clockMinusReverse"]["rawMSE"]["mean"] == pytest.approx(4 - 12 / 5)
    assert set(study.summarize(z.subset(slice(3)), {}, 316)) == {"people", "hours"}


def test_reports_are_pinned_and_decompose_by_site():
    data = json.loads(study.OUTPUT.read_bytes())
    assert plot.render(data) == plot.FIG.read_text(encoding="utf8")
    assert data["plan"] == study.PLAN
    assert data["fits"] == m.stream.digest(study.trained.MANIFEST)
    assert data["public"] == study.PUBLIC_SHA256
    for site, n, hours in [("brno", 56, 526), ("hupa", 25, 1273)]:
        all_hours = data[site]["all"]
        assert (all_hours["people"], all_hours["hours"]) == (n, hours)
        assert data[site]["armsScored"] == hours * 4
        for part in ("all", "quiet"):
            result = data[site][part]
            z = result["clockMinusReverse"]
            assert z["rawMSE"]["mean"] == pytest.approx(
                result["centeredClockMinus"]["reverse"]["mean"]
                + z["meanErrorSquared"]["mean"],
                abs=1e-6,
            )
            assert set(result["errors"]) == {*m.ARMS, "last", "linear"}
