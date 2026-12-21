"""Nested weight fitting and de-identified donor substitution controls."""

from __future__ import annotations

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import prior_blend as m


def artificial(n=12):
    rng = np.random.default_rng(37)
    return rng.normal(size=(n, 16)) * np.tile([30, 0.8], 8) + np.tile([85, 3], 8)


def test_weight_search_and_limits():
    rng = np.random.default_rng(1170)
    for _ in range(20):
        residual, change = rng.normal(size=(2, 47))
        count = rng.integers(0, 4, size=47)
        candidates = np.clip(np.r_[0.0, residual / change, 1.0], 0, 1)
        loss = (count * np.abs(residual - candidates[:, None] * change)).sum(1)
        expected = candidates[loss.argmin()]
        assert m.mix_weight(residual, change, count) == pytest.approx(expected)
    one = np.ones(2)
    assert m.mix_weight(np.array([0.3, 0.8]), one, one) == pytest.approx(0.3)
    assert m.mix_weight(one, one, np.zeros(2)) == 0
    assert m.mix_weight(one, -one, one) == 0
    assert m.mix_weight(one, one * 0.1, one) == 1
    assert m.mix_weight(one, one * 4, one, squared=True) == pytest.approx(0.25)
    with pytest.raises(ValueError):
        m.mix_weight(one, one, -one)


def independent(z, counts, i, j, issue, prior, other=False):
    """Explicit duplicates and omissions. Solve standardized least squares."""
    keep = np.array([k not in (i, j) for k in range(len(z))])
    train = np.repeat(z[keep], counts[keep], axis=0)
    cols = list(range(8 if prior else 4)) + ([8, 9] if issue else [])
    x = train[:, cols]
    y = train[:, [10, 12, 14]]
    target = z[j, cols].copy()
    if other:
        target[4:8] = z[i, 4:8]
    a, b = x.mean(0), y.mean(0)
    std = x.std(0)
    d = len(cols)
    penalty = np.eye(d) * np.sqrt(0.2 * len(x))
    design = np.vstack(((x - a) / std, penalty))
    rhs = np.vstack((y - b, np.zeros((d, 3))))
    beta = np.linalg.lstsq(design, rhs, rcond=None)[0]
    return b + (target - a) / std @ beta + z[j, 0]


def test_matrix_matches_direct_leave_two_regressions_and_swaps():
    x = artificial()
    w = np.arange(12) % 3 + 1
    out = m.leave_two(x, w, donors=True)
    plain = m.leave_two(x, w)
    np.testing.assert_array_equal(out.full, plain.full)
    for i in range(len(x)):
        for j in range(len(x)):
            for k in range(2):
                for a, b, row in [
                    (True, False, out.full),
                    (False, False, out.base),
                    (True, True, out.donor),
                ]:
                    pred = independent(x, w, i, j, k, a, b)
                    np.testing.assert_allclose(row[i, j, k], pred, atol=1e-9, rtol=0)
            if i == j:
                continue
            keep = np.logical_and(np.arange(len(x)) != i, np.arange(len(x)) != j)
            train = np.repeat(x[keep, :4], w[keep], axis=0)
            assert out.distance[i, j] == pytest.approx(
                (((x[j, :4] - x[i, :4]) / train.std(0)) ** 2).sum()
            )
    assert np.all(np.isinf(out.distance.diagonal()))
    diag = m.substitutions(out)
    assert diag["nearest5"]["ordered_pairs"] == 60
    assert diag["all"]["ordered_pairs"] == 132
    with pytest.raises(ValueError):
        m.substitutions(plain)


def test_no_own_future_values_enter_the_persons_fit_or_prediction():
    x = artificial()
    w = np.arange(12) % 2 + 1
    b, a, mix = m.outer(m.leave_two(x, w), w)
    other = x.copy()
    other[5, 10:] += 71
    b2, a2, mix2 = m.outer(m.leave_two(other, w), w)
    np.testing.assert_array_equal(a[5], a2[5])
    np.testing.assert_array_equal(b[5], b2[5])
    for key in mix:
        np.testing.assert_array_equal(mix[key][5], mix2[key][5])
    other[5, 8:10] += 5
    b3, a3, mix3 = m.outer(m.leave_two(other, w), w)
    np.testing.assert_array_equal(a[5, 0], a3[5, 0])
    np.testing.assert_array_equal(b[5, 0], b3[5, 0])
    assert not np.allclose(a[5, 1], a3[5, 1])
    for key in mix:
        np.testing.assert_array_equal(mix[key][5], mix3[key][5])


def test_nested_replication_with_zero_and_duplicate_people():
    x = artificial(10)
    counts = np.array([0, 2, 1, 1, 0, 1, 1, 1, 2, 1])
    terms = []
    for i, w in enumerate(counts):
        if not w:
            continue
        a, b = [], []
        for j, c in enumerate(counts):
            if j == i or c == 0:
                continue
            target = x[j, [10, 12, 14]] + x[j, 0]
            no, yes = [
                np.array([independent(x, counts, i, j, k, use) for k in [0, 1]])
                for use in [False, True]
            ]
            a.extend([yes - no] * c)
            b.extend([target - no] * c)

        def optimize(delta, r):
            delta, r = np.ravel(delta), np.ravel(r)
            trial = np.r_[0.0, np.clip(r / delta, 0, 1), 1.0]
            scores = np.abs(trial[:, None] * delta - r).mean(1)
            return trial[scores.argmin()]

        shared = optimize(a, b)
        staged = [optimize(np.array(a)[:, k], np.array(b)[:, k]) for k in [0, 1]]
        y = x[i, [10, 12, 14]] + x[i, 0]
        base, extra = [
            np.array([independent(x, counts, i, i, k, v) for k in [0, 1]])
            for v in [False, True]
        ]

        def evaluate(weights, base=base, extra=extra, y=y):
            return np.abs(
                base + (extra - base) * np.asarray(weights)[:, None] - y
            ).mean()

        terms.extend([evaluate(staged) - evaluate([shared, shared])] * w)
    assert m.resample(x, counts) == pytest.approx(np.mean(terms))
    with pytest.raises(ValueError):
        m.resample(x, counts + 1)


def test_only_aggregate_scores_with_both_origins_are_returned():
    x = artificial(31)
    first = m.report(x, draws=11)
    assert first == m.report(x, draws=11)
    main = first["comparison"]
    strategies = first["strategies"]
    assert main["change"] == pytest.approx(
        strategies["separate"]["mae"] - strategies["common"]["mae"]
    )
    assert len(first["reference_weights"]["separate"]) == 2
    assert all(np.shape(v["quantiles"]) == (5, 2) for v in strategies.values())
    assert first["donor"]["all"]["ordered_pairs"] == 930
