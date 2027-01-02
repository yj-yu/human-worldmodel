# SPDX-License-Identifier: MIT
"""Brute-force screens and ranks on constructed examples."""

from itertools import combinations_with_replacement, permutations, product

import numpy as np

import paired_display as pd
import panel_coverage as pc


def direct(x, t, order):
    codes = x @ (1 << np.arange(x.shape[1]))
    eye = np.eye(1 << x.shape[1])
    y = eye[t @ (1 << np.arange(len(t)))]
    f = eye[codes]
    a = (x + x[order]) / 2
    b = (f + f[order]) / 2
    return np.array([((a - t) ** 2).mean(), ((b - y) ** 2).sum(1).mean()])


def test_integer_program_on_small_banks():
    # All multisets of sizes 2 to 5 over the complete two-field support.
    profiles = np.array(list(product((0, 1), repeat=2)))
    checked = 0
    for n in range(2, 6):
        orders = np.array(list(permutations(range(n))))
        for indices in combinations_with_replacement(range(len(profiles)), n):
            x = profiles[list(indices)]
            t = profiles[checked % 4]
            checked += 1
            paired = pd.partner(x)
            np.testing.assert_array_equal(np.sort(paired), np.arange(n))
            base, one, floor, gaps, v, _, _ = pd.screen(x, t)
            brute = np.array([direct(x, t, order) for order in orders])
            np.testing.assert_allclose(direct(x, t, paired), brute.min(0), atol=2e-15)
            np.testing.assert_allclose(base + v[-1], brute.min(0), atol=2e-15)
            np.testing.assert_allclose(base + v[1], brute.mean(0), atol=2e-15)
            distinct = (orders != np.arange(n)).all(axis=1)
            np.testing.assert_allclose(base + v[2], brute[distinct].mean(0), atol=2e-15)
            np.testing.assert_allclose(v[1], one / 2, atol=2e-15)
            assert np.all(v[-1] >= floor - 1e-12)
            assert np.all(gaps[-1] >= gaps[2] - 1e-12)
    assert checked == 121


def test_joint_support_can_prevent_rounding():
    # Every field is balanced, but no profile has its bitwise complement.
    x = np.array([[0, 0, 0], [0, 1, 1], [1, 0, 1], [1, 1, 0]])
    t = x[0]
    _, _, floor, _, v, _, exact = pd.screen(x, t)
    assert not exact and floor[0] == 0.0
    np.testing.assert_allclose(v[-1, 0], 1 / 12)
    assert floor[1] == v[-1, 1]


def test_intervals_and_missingness():
    scales = np.array([1.0, 2.0])
    y = np.arange(100, 0, -1)[:, None] * scales
    p = np.zeros_like(y)
    p[0, 0] = np.nan
    fit = pc.fit(p, y, scales)
    assert fit["complete"]["n"] == 99
    assert fit["complete"]["rank"] == fit["maximum"]["rank"] == 90
    assert fit["bonferroni"]["rank"] == 95
    assert fit["maximum"]["multiplier"] == 90
    np.testing.assert_array_equal(fit["eligible"]["n"], [99, 100])
    np.testing.assert_array_equal(fit["eligible"]["rank"], [90, 91])
    observed = np.array([[90, 180], [91, 179], [0, 181], [120, 195]])
    scored = pc.evaluate(fit, np.zeros_like(observed), observed, scales)
    assert scored["maximum"]["joint_hits"] == 1
    assert scored["maximum"]["mean_scaled_width"] == 180
    assert scored["bonferroni"]["joint_hits"] == 3
    with np.testing.assert_raises(ValueError):
        pc.upper(np.arange(8))
    with np.testing.assert_raises(ValueError):
        pc.evaluate(fit, p, y, scales)


def test_nonbinary_and_degenerate_inputs():
    for x in ([[1]], [[1], [2]], [[0], [np.nan]]):
        with np.testing.assert_raises(ValueError):
            pd.partner(x)
    zero = np.zeros((4, 3, 2), dtype=int)
    report = pd.summarize(zero, zero[:, 0], repeats=3)
    assert report["independent_draws_for_equal_variance"] == [None, None]
    assert report["count_attaining_all_field_bounds"] == 4
    np.testing.assert_array_equal(report["medoid_law"], [0, 0])


def test_masks_for_seven_and_eight_fields():
    import followup
    import scoring
    import transport

    # Only the eight-field panel should exclude rows missing bicarbonate.
    r = np.random.default_rng(7582)
    a = r.normal(10.0, 1.0, (131, 8))
    y = a + r.normal(size=a.shape)
    last = r.normal(11.0, 0.2, (105, 8))
    goal = last + r.normal(size=last.shape)
    last[0, 5] = np.nan
    goal[1, 5] = np.nan
    last[2, 2] = np.nan
    goal[3, 2] = np.nan
    ref = {"last": a, "model": a + 0.5}
    points = {"last": last, "model": last + 0.5}
    q = {"model": scoring.radii(a, a + 0.5, y)}
    mask = np.arange(len(last)) != 4
    for panel, n in (("seven", 102), ("all", 100)):
        data = followup.plan(transport.PANELS[panel], np.ones(8), ref, y, points, q)
        for code in data.codes.values():
            assert code.shape == (data.recipients.sum(), 128)
        digest = followup.evaluate(data, points, mask, goal, repeats=5)
        assert digest["complete_repeats"] == n
        assert digest["screens"]["last"]["stays"] == n
        assert digest["coverage"]["model"]["complete"]["n"] == 131
        sparse = followup.evaluate(
            data, points, np.arange(len(last)) < 8, goal, repeats=5
        )
        assert "screens" not in sparse and "coverage" not in sparse
