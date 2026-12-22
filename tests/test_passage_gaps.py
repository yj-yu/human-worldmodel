"""Missing samples are unknown, even on an elapsed clock."""

from dataclasses import replace
from itertools import combinations

import pytest

np = pytest.importorskip("numpy")

from human_worldmodel.learning import _passage as core
from human_worldmodel.learning.passage import MEMORIES, TIMES, MealWorld, Portion


def world(**kwargs):
    return MealWorld([100] * 24, 480, [Portion(0, 40, 80)], **kwargs)


def test_late_update_does_not_rewrite_an_issued_forecast_or_rewind():
    w = world().observe(5, 119).observe(10, None).observe(15, 119)
    f = w.forecast()
    assert f.issued == 15 and len(f.expected) == 9 and len(f.gaps) == 1
    (gap,) = f.gaps
    assert gap.minute == 10 and 123 < gap.mean < 124 and gap.sd > 3
    assert f.already == f.by[1] == f.by[2] and 0.79 < f.already < 0.82
    assert f.if_no_visit[-1] == pytest.approx((f.by[-1] - f.already) / (1 - f.already))
    assert 0 < f.if_no_visit[-1] < f.by[-1]
    assert f.by[0] == 0 and f.first[2] == 0
    assert sum(f.first) + f.none == pytest.approx(1)
    assert w.receive(10, 120).forecast().if_no_visit is None
    assert w.receive(10, 120).forecast().first[1] == 1
    revised = w.receive(10, 118)
    assert revised.forecast() == world(observed=[119, 118, 119]).forecast()
    assert revised.elapsed == 15 and revised.forecast().already == 0
    assert revised.forecast().gaps == ()
    assert w.forecast() == f and w.observed == (119, None, 119)
    for minute, reading in (
        (0, 99),
        (5, 90),
        (10.0, 90),
        (8, 90),
        (15, 90),
        (20, 90),
        (10, None),
        (10, 401),
        (10, np.nan),
        (10, False),
    ):
        with pytest.raises(ValueError):
            w.receive(minute, reading)
    with pytest.raises(ValueError):
        revised.receive(10, 118)


@pytest.mark.parametrize("memory", MEMORIES)
def test_schur_complement_matches_reordered_innovations(memory):
    rng = np.random.default_rng(1)
    w = world(memory=memory)
    mu, base = w._conditional()
    k = base @ base.T
    x = rng.uniform(80, 160, 12)
    # Noncontiguous, trailing and consecutive gaps on the same clock.
    for n in (1, 2, 5, 11):
        cases = list(combinations(range(12), n))
        for known in cases[:: max(1, len(cases) // 20)]:
            a = replace(
                w, observed=tuple(x[i] if i in known else None for i in range(12))
            )
            remaining = [t // 5 - 1 for t in a.innovation_minutes]
            b = list(known)
            gain = np.linalg.solve(k[np.ix_(b, b)], k[np.ix_(b, remaining)]).T
            expected = mu[remaining] + gain @ (x[b] - mu[b])
            cov = k[np.ix_(remaining, remaining)] - gain @ k[np.ix_(b, remaining)]
            center, l = a._conditional()
            assert np.all(np.diag(l) > 0) and np.array_equal(l, np.tril(l))
            np.testing.assert_allclose(center, expected, rtol=0, atol=2e-10)
            np.testing.assert_allclose(l @ l.T, cov, rtol=0, atol=2e-10)
            if n == 11:
                f = a.forecast()
                assert f.sd == f.expected == ()
                assert len(f.gaps) == 1 and f.already == f.by[-1]
                assert f.if_no_visit in [None, ()]


@pytest.mark.parametrize("memory", MEMORIES)
def test_elapsing_time_alone_conveys_no_value(memory):
    w = world(memory=memory)
    z = core.normals()[20]
    r = w.forecast()
    path = w.rollout(z)
    for i in range(1, 13):
        w = w.observe(i * 5, None)
        after = w.forecast()
        assert after.expected == r.expected[i:] and after.sd == r.sd[i:]
        assert after.by == r.by and after.already == r.by[i - 1]
        assert w.innovation_minutes == TIMES
        other = w.rollout(z)
        assert other.generated == path.generated[i:]
        assert other.values == path.generated
        assert other.inferred == tuple(zip(TIMES[:i], path.generated[:i], strict=True))
        assert other.observed == (None,) * i


def test_no_reconstructed_measurement_reaches_the_policy_or_moves_the_fork():
    w = world(observed=[102, None, 110, None])
    assert w.innovation_minutes == (10, *range(20, 61, 5))
    seen = []

    def stop(frame):
        seen.append(frame)
        if frame.minute == 25:
            return [Portion(0, 25, *frame.delivered)]
        return None

    z = core.normals()[126, : len(w.innovation_minutes)]
    a, b = w.rollout(z), w.rollout(z, stop)
    assert seen[0].minute == 25 and seen[0].generated == a.generated[:1]
    assert all(
        frame.observed == (102, None, 110, None) and not hasattr(frame, "inferred")
        for frame in seen
    )
    assert a.inferred == b.inferred and a.values[:5] == b.values[:5]
    assert b.changed == (25,) and a.values[-1] != b.values[-1]
    assert w.fork(b.plan).rollout(z).values == b.values
    with pytest.raises(ValueError, match="innovation"):
        w.rollout(z[2:])
    with pytest.raises(ValueError, match="past"):
        w.fork([Portion(0, 15, 30)])
    with pytest.raises(ValueError):
        w.observe(30, None)
    # Closing a later gap first and getting the earlier one afterwards
    # recovers the same state as receiving every packet on time.
    assert w.receive(20, 110).receive(10, 104) == world(observed=[102, 104, 110, 110])


def test_independent_bins_use_exact_tail_probabilities_even_when_unknown():
    from math import erfc, sqrt

    w = world(memory="independent", observed=(None, 101, None, 120))
    f = w.forecast()
    p, q = (erfc((120 - v.mean) / (sqrt(2) * v.sd)) / 2 for v in f.gaps)
    assert f.by[:4] == pytest.approx([p, p, p + q - p * q, 1])
    assert f.if_no_visit is None
    with pytest.raises(ValueError):
        core.given(np.zeros(4), np.eye(4), (1, 1), np.array([100.0, 101.0]))
