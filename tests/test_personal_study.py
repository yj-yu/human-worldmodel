"""Personalized prediction tests without recorded signals or network weights."""

from __future__ import annotations

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import personal_study as p

s, u = p.s, p.update


def record(seed=7, n=383):
    series = np.random.default_rng(seed).uniform([53, 42], [183, 147], (n, 2))
    series[48:56, 0] = np.nan
    series[75:80, 1] = np.nan
    series[142:151, 1] = np.nan
    return s.replay.Session(17, 265, series.astype("float32"))


def test_issue_times_and_no_label_before_its_endpoint():
    session = record()
    origins, history, _ = s.replay.issue(session, session.arrival(False))
    base = np.broadcast_to(history[:, -1:, :], (len(origins), 24, 2)).astype(float)
    out, counts = u.update(session, origins, base)
    assert not counts[0].any()
    assert (counts[1, :6] == 1).all()
    assert (counts[1, 6:] == 0).all()
    assert np.any(counts[:, :, 0] != counts[:, :, 1])
    for key in u.RULES:
        np.testing.assert_array_equal(out[key][counts == 0], base[counts == 0])
        assert (np.abs(out[key] - base) <= u.SCALE + 1e-10).all()
    for j in range(len(origins)):
        v, w, k = u.direct(session, origins[: j + 1], base[: j + 1], j)
        np.testing.assert_equal(k, counts[j])
        np.testing.assert_allclose(out["offset"][j], v, rtol=0, atol=2e-10)
        np.testing.assert_allclose(out["linear"][j], w, rtol=0, atol=2e-10)
    with pytest.raises(ValueError):
        u.update(session, origins[1:], base[1:])
    with pytest.raises(ValueError):
        u.update(session, origins, base[:, 1:])
    with pytest.raises(ValueError):
        u.direct(session, origins, base, -1)


def test_future_sensor_and_other_forecasts_cannot_revise_saved_predictions():
    row = record()
    t, h, _ = s.replay.issue(row, row.arrival(False))
    base = np.tile(h[:, -1:, :], (1, 24, 1)).astype(float)
    old, n = u.update(row, t, base)
    i = 16
    late = row.series[t[i] - row.start :]
    late[np.isfinite(late)] = 70
    base[i + 1 :] = 130.0
    now, m = u.update(row, t, base)
    np.testing.assert_array_equal(n, m)
    for rule in u.RULES:
        np.testing.assert_array_equal(now[rule][: i + 1], old[rule][: i + 1])
    base[:i, 12, 0] = 370.0
    change, _ = u.update(row, t, base)
    for rule in u.RULES:
        np.testing.assert_array_equal(now[rule][:, :, 1], change[rule][:, :, 1])
        np.testing.assert_array_equal(now[rule][:, :12], change[rule][:, :12])
        np.testing.assert_array_equal(now[rule][:, 13:], change[rule][:, 13:])
    assert not np.array_equal(change["linear"][i:, 12, 0], now["linear"][i:, 12, 0])


def test_repeated_visits_have_independent_priors_and_unequal_bases():
    sessions = [record(2), record(42)]
    idx = s.locations(sessions, False)
    shape = (len(idx), 24, 2)
    fits = {k: np.full(shape, 88.0 + 11 * i) for i, k in enumerate(u.BASES)}
    out, counts, checks = u.corrections(sessions, idx, fits)
    assert checks["scalars"] == 2 * 3 * 4 * 24 * 2 * 2
    assert checks["max_error_x1e12"] < 100
    first = np.flatnonzero(idx.session == 1)[0]
    assert not counts[first].any() and counts[first - 1].max() > 0
    np.testing.assert_array_equal(out["summary_linear"][first], fits["summary"][first])
    assert not np.allclose(
        out["stream_linear"] - fits["stream"], out["window_linear"] - fits["window"]
    )
    with pytest.raises(ValueError):
        u.corrections(sessions, idx, {"fixed": fits["fixed"]})


@pytest.mark.parametrize("h", [2, 3])
def test_within_unit_contrasts_pair_corrected_models_and_initial_levels(h):
    ids = np.repeat(np.arange(8), np.arange(1, 9))
    y = np.zeros((len(ids), h, 2))
    y[ids == 0, -1, 0] = np.nan
    pred = {
        u.name(k, m): (np.ones_like(y) * (2 + i + j * i + ids[:, None, None])) * u.SCALE
        for i, k in enumerate(u.BASES)
        for j, m in enumerate(u.RULES)
    }
    active = np.ones(len(ids), bool)
    result = p.summarize(ids, y, pred, active, np.zeros_like(y, int))
    assert result["people"] == 7
    assert result["mae"]["fixed_raw"]["scaled"] == 6
    assert result["changes"][p.PRIMARY]["scaled"]["change"] == 3
    assert result["changes"]["contrast_change"]["scaled"]["change"] == 2
    assert result["changes"]["summary_raw_minus_window_raw"]["pulse"]["change"] == 15
    assert len(result["changes"]) == 31
    assert "mae" not in p.summarize(ids, y, pred, ids < 5, np.ones_like(y, int))
    with pytest.raises(ValueError):
        p.summarize(ids, y, pred, active, np.full_like(y, -1, int))
