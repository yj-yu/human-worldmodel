"""The same wall-clock targets, with zero or partial information updates."""

from collections import Counter
from dataclasses import replace

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import recovery_forecast as r
from tools.evidence import recovery_review as review
from tools.evidence import recovery_score as score

s = r.s


def record(n=323, person=0):
    x = np.random.default_rng(person).normal(size=(n, 2)) * [20.0, 15.0] + s.d.CENTER
    logs = s.d.logs(6, n, [], [], Counter())
    return s.replay.Session(person, 6, x.astype("float32"), logs)


def models():
    torch = pytest.importorskip("torch")
    torch.manual_seed(29)
    result = {}
    for key in (s.STREAM, s.WINDOW):
        nets = result[key] = []
        for _ in range(2):
            net = s.m.torch_model(6)
            with torch.no_grad():
                net.state.weight_ih_l0[:, 22:].normal_(std=0.15)
            nets.append(
                {name: a.detach().numpy() for name, a in net.state_dict().items()}
            )
    return result


def test_current_eligibility_does_not_determine_earlier_forecast_or_target():
    rows = [record(300, j) for j in range(5)]
    rows[1].series[276:288, 0] = np.nan
    rows[2].series[287, 1] = np.nan
    rows[3].series[276:288] = np.nan
    rows[4].series[275] = np.nan
    rows[0].series[299, 1] = np.nan
    v, idx, ok = r.visits(rows)
    np.testing.assert_equal(v.anchor.step, idx.step[ok])
    first = v.current.step == 288
    np.testing.assert_equal(v.current.people[first], [0, 1, 2, 3])
    groups = v.groups()
    for name, which in (
        ("complete", 0),
        ("glucose_missing", 1),
        ("pulse_missing", 2),
        ("silent", 3),
    ):
        assert np.flatnonzero(groups[name][first]).tolist() == [which]
    np.testing.assert_equal(groups["natural"][first], [False, True, True, True])
    np.testing.assert_equal(v.targets[first][0], rows[0].series[[293, 299]])
    assert (
        v.targets[v.current.step == 300].size
        and np.isnan(v.targets[v.current.step == 300]).all()
    )
    assert (v.anchor.step >= 276).all() and (v.current.step <= 300).all()


def test_partial_recovery_starts_at_the_right_bin_of_each_sensor():
    x = np.arange(48).reshape(1, 24, 2).astype(float)
    for key, n in zip(r.CONDITIONS[:5], [0, 1, 3, 6, 12], strict=True):
        visible = r.reveal(x, key)
        assert np.isfinite(visible).sum() == 2 * (12 + n)
        np.testing.assert_equal(visible[:, :12], x[:, :12])
        np.testing.assert_equal(visible[:, 24 - n :], x[:, 24 - n :])
    g = r.reveal(x, "glucose")
    p = r.reveal(x, "pulse")
    np.testing.assert_equal(r.last_pair(g)[0, 0], [46, 23])
    np.testing.assert_equal(r.last_pair(p)[0, 0], [22, 47])
    assert np.isfinite(x).all()
    with pytest.raises(ValueError):
        r.reveal(x, "invent")


def test_archived_predictions_are_time_consistent_but_reissuance_can_move():
    rows = [record(), record(330, 1)]
    rows[0].series[299:304, 1] = np.nan
    rows[1].series[276:288] = np.nan
    weights = models()
    v, _, _ = r.visits(rows)
    paths, errors = r.branches(rows, v, weights)
    assert max(errors.values()) < r.TOL
    assert (
        max(x["max"] for x in review.compare(rows, v, weights, paths).values()) < r.TOL
    )
    gap = paths["none"]
    np.testing.assert_allclose(gap["archive"], gap["continue"], atol=r.TOL, rtol=0)
    np.testing.assert_allclose(gap["prior_stream"], gap["stream"], atol=r.TOL, rtol=0)
    assert abs(gap["archive"] - gap["restart"]).max() > 0.05
    for arm in paths.values():
        for name in ("archive", "prior_stream", "last_anchor"):
            np.testing.assert_equal(arm[name], gap[name])
    for ss in rows:
        ss.diary[:, 2:] = 1.0
        ss.series[276:] = [128.0, 102.0]
    other, _, _ = r.visits(rows)
    changes, _ = r.branches(rows, replace(other, targets=None), weights)
    for case in r.CONDITIONS:
        for key in paths[case]:
            if key in ("archive", "prior_stream", "last_anchor") or case == "none":
                # First issue at each recording is unchanged by any of these readings.
                a = paths[case][key][v.current.step == 288]
                b = changes[case][key][other.current.step == 288]
                np.testing.assert_allclose(a, b, atol=r.TOL, rtol=0)


def test_decomposition_uses_people_once_and_revision_includes_unscored_rows():
    ids = np.repeat(np.arange(7), np.arange(1, 8))
    use = np.ones(len(ids), bool)
    outcome = np.zeros((len(ids), 2, 2))
    paths = {
        k: np.ones_like(outcome) * s.d.SCALE * (j + 1) for j, k in enumerate(r.METHODS)
    }
    outcome[ids == 6, 0, 1] = np.nan
    paths["restart"][ids == 6] += 14
    result = score.report(ids, outcome, use, paths, empty=True)
    assert result["people"] == 6 and result["people_issued"] == 7
    assert result["changes"]["stream_minus_restart"]["scaled"]["change"] == -1
    assert result["changes"]["stream_minus_archive"]["scaled"]["change"] == -2
    assert result["changes"]["archive_minus_restart"]["scaled"]["change"] == 1
    np.testing.assert_allclose(result["revision"]["restart"][0], [18, 13])
    small = score.report(ids, outcome, ids < 4, paths)
    assert "mae" not in small and small["people"] == 4
    empty = score.report(ids, outcome, ids < 0, paths)
    assert empty["issued"] == 0
    paths["continue"][0, 0, 0] = np.inf
    with pytest.raises(ValueError):
        score.report(ids, outcome, use, paths)
