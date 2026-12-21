"""Independent clock checks and numerical geometry of the five panels."""

from fractions import Fraction as Q

import pytest

from tools.evidence import renal_clock_exact as check


def test_supported_certificates_are_sharp_for_1_2_5_minutes():
    rows = list(check.verify())
    assert [h for h, *_ in rows] == [Q(1, 4), Q(1, 2), 1, 2, 5]
    for h, lower, upper, stress in rows:
        assert 0 < stress < lower <= upper
        if h >= 1:
            assert upper - lower < Q(1, 10**8)
    assert rows[2][1] == rows[3][1]
    assert rows[-1][1] < rows[2][1]
    assert rows[-1][-1] > Q(65, 100)


def test_13_disjoint_pairs_need_no_optimizer_or_clock_ordering():
    # The labels in the paper are one-based. This reconstruction hardcodes
    # only the pair pattern. No solver output or fitted q enters the bound.
    labels = [(p + 1, t) for p, t in check.labels()]
    pairs = []
    for a, b, times, delay in [
        (2, 5, [5, 10], 5),
        (3, 4, [5, 10, 15], 10),
        (3, 1, range(20, 60, 5), 5),
    ]:
        for t in times:
            pairs.append((labels.index((a, t)), labels.index((b, t + delay))))
    assert len(pairs) == 13 and len(set(sum(pairs, ()))) == 26
    lower = check.bound(1, [pairs], independent=True)
    assert float(lower) == pytest.approx(1.223457366774, abs=1e-11)
    with pytest.raises(ArithmeticError):
        check.spending(1, pairs + [pairs[0]], False)
    proof = check.original.read("renal_clock_pairs.json")["1"]
    upper, q = check.achievable([Q(1, 4), 0, 0, Q(3, 4), Q(3, 4)], proof["q"])
    assert Q(0) <= upper - lower < Q(1, 10**10)
    assert all(x >= 0 for x in q)


def code():
    pytest.importorskip("scipy")
    from tools.evidence import renal_clock_study as study

    return study


def test_clock_goes_backwards_by_constant_offset_at_original_graph_knots():
    study = code()
    d = study.data.collect()
    np = study.np
    shifts = np.array([0.118, 3.44, 0, 1.583, 5.0])
    s = study.model.shifted(d, shifts)
    series = study.data.src.series()
    for panel in range(1, 6):
        raw = series[panel - 1]
        for ii in np.flatnonzero(s.panel == panel):
            u = s.minute[ii] - shifts[panel - 1] - s.ages
            np.testing.assert_allclose(
                s.lo[ii], np.interp(u, raw.at, raw.plasma), atol=1e-11
            )
            assert s.lo[ii, -1] == pytest.approx(raw.plasma[0])
            knots = s.minute[ii] - shifts[panel - 1] - raw.at
            for x in knots[knots > 0]:
                assert np.min(abs(s.ages - x)) < 1e-10
    for x in [[0, 0, 0], [-0.01] * 5, [np.nan] * 5, [6] * 5]:
        with pytest.raises(ValueError):
            study.model.shifted(d, x)
    with pytest.raises(ValueError):
        study.model.shifted(study.data.collect(jump=True), shifts)


def test_barycentric_and_rank_bounds_cover_continuous_interior():
    study = code()
    np = study.np
    rng = np.random.default_rng(9042)
    nominal = study.data.collect()
    s = study.model.Solver(nominal)
    base = s.vector(np.zeros(5))
    for h in [0.25, 0.5, 1]:
        cells = list(study.model.simplices(h))
        assert len(cells) == 120
        for v in cells[::19]:
            assert np.allclose(v.min(axis=1), 0)
            assert np.linalg.matrix_rank(v) == 4
            subs = study.search.bisect(v)
            for child in (v, *subs):
                lam = rng.dirichlet(np.ones(5))
                pos = lam @ child
                rhs = lam @ np.stack([s.vector(t) for t in child])
                assert np.max(s.vector(pos) - rhs) < 1e-10
                assert np.max(s.vector(pos + 0.7) - s.vector(pos)) < 1e-10
        assert np.max(s.vector([h] * 5) - base) < 1e-10
    for obs in [nominal, study.data.collect(2, 0.3)]:
        peak, d, far, near = study.search.ceiling(obs, 5)
        for _ in range(9):
            shift = rng.uniform(0, 5, 5)
            rate, actual = study.model.shifted(obs, shift).directed(60)
            assert np.max(rate - peak) < 1e-10
            val = shift[obs.panel - 1]
            diff = val[:, None] - val[None, :]
            bound = np.where(diff == 0, d, np.where(diff > 0, far, near))
            assert np.max(actual - bound) < 1e-10


def test_delays_only_change_the_fit_through_person_differences():
    study = code()
    model = study.model.Solver(study.data.collect())
    nominal = model.at([0] * 5)[0]
    for h in [0.25, 0.91, 3.0, 5.0]:
        assert model.at([h] * 5)[0] >= nominal - 1e-9
    a = model.at(study.WITNESS[1])[0]
    b = model.at(study.WITNESS[2])[0]
    assert a == pytest.approx(b, abs=1e-10)
    assert a < 0.70 * nominal
    bounds = study.search.continuous(model, 1, tolerance=0.005)
    assert bounds[0] <= a + 1e-8 and abs(bounds[1] - bounds[0]) <= 0.005
    assert model.numerical < 1e-8
    assert nominal > model.at(study.WITNESS[5])[0] > 1.0
    with pytest.raises(ValueError):
        study.model.Solver(study.data.collect(2, 0.3)).at([0] * 5)
