"""First-point/later-error tradeoff, independent tiny paths and public means."""

import json
import shutil
from itertools import product

import numpy as np
import pytest

from tools.evidence import oral_frontier as f


def test_closed_form_frontier_for_two_readings():
    # The maximal first reading is 0.25 C. The second is at least
    # 0.5 x1 + 0.375 C, hence at least twice the first.
    times = [1, 2]
    maps = np.array([[[0.7, 0.25], [0.51, 0.42]], [[0.6, 0.2], [0.5, 0.375]]])
    y = np.array([2.0, 2.0])
    cert = f.frontier(y, maps, times)
    assert cert[0] == 0.25
    np.testing.assert_allclose(cert[1], [2])
    assert cert[2] == pytest.approx(2 / 3)
    for s in np.linspace(0, 2 / 3, 17):
        q = f.profile(y, cert, s, times)
        assert q["max_later"] == pytest.approx(2 - 2 * s)
        assert q["gain"] == pytest.approx(4 * (2 - s))
        assert q["fit"] == pytest.approx([2 - s, 4 - 2 * s])
    for s in [-0.1, 0.7, float("nan")]:
        with pytest.raises(ValueError):
            f.profile(y, cert, s, times)
    with pytest.raises(ValueError, match="certified"):
        f.frontier(np.array([2.0, 7.0]), maps, times)
    with pytest.raises(ValueError, match="certified"):
        # The second point is too high for the all-lower path even
        # though the third requires a large downward correction.
        f.frontier(np.array([2.0, 19.0, 1.0]), maps[:, [0, 1, 1]], [1, 2, 3])


def test_frontier_attained_over_short_discrete_paths_and_continuous_gains():
    rng = np.random.default_rng(2301)
    times = [2, 4, 6]
    for _ in range(5):
        maps = np.sort(rng.uniform([0.5, 0.07], [0.88, 0.12], (2, 6, 2)), axis=0)[::-1]
        y = np.array([2.0, 1.1, 1.0])
        cert = f.frontier(y, maps, times)
        paths = np.array(list(product((0.0, 0.37, 1.0), repeat=6)))
        states = np.zeros((len(paths), 7))
        for t in range(6):
            u = paths[:, t, None]
            a, b = ((1 - u) * maps[0, t] + u * maps[1, t]).T
            states[:, t + 1] = a * states[:, t] + b
        for s in np.linspace(0, cert[-1], 19):
            profile = f.profile(y, cert, s, times)
            # Evaluate each path's minimum gain satisfying the first band.
            # Increasing it can only increase the worst signed excess.
            z = states[:, times] * ((y[0] - s) / states[:, times[0]])[:, None]
            assert np.min(np.max(z[:, 1:] - y[1:], axis=1)) == pytest.approx(profile["max_later"])
            assert np.min(np.max(abs(z[:, 1:] - y[1:]), axis=1)) == pytest.approx(profile["max_later"])
            assert np.min(np.max(abs(z - profile["fit"]), axis=1)) < 1e-11


@pytest.mark.skipif(not shutil.which("node"), reason="Node required")
def test_mean_frontiers_use_only_published_curves_and_reproduce_rounded_balances():
    raw = f.OUTPUT.read_text(encoding="utf-8")
    assert raw == f.render()
    data = json.loads(raw)
    assert data["post_hoc"] and data["minutes"] == f.r.m.TIMES
    groups = json.loads(f.r.OUTPUT.read_text(encoding="utf-8"))["histories"]
    for key, row in data["means"].items():
        measured = groups[key]["mean_curve"]
        assert row["balanced"]["max_later"] == pytest.approx(measured["max_abs_error"])
        assert row["exact_first"]["at_min"] == 110
        x = np.asarray(measured["observed"])
        for mode in ["exact_first", "halfway", "balanced"]:
            q = row[mode]
            gap = np.asarray(q["fit"]) - x
            assert abs(gap[0] + q["tolerance"]) < 2e-9
            assert np.max(abs(gap[1:])) == pytest.approx(q["max_later"])
            assert q["at_min"] == (2 + np.argmax(abs(gap[1:]))) * 10
