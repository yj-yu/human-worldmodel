"""Check the second exposure fit independently of the optimizer."""

import math
from dataclasses import replace

import numpy as np
import pytest

from human_worldmodel.biology.exposure import Disposition
from human_worldmodel.biology.kinetic_flow import Flow, TransitPK
from tools.evidence import exposure_model as m
from tools.evidence import exposure_repair as repair


def test_transition_fractionation_limits_and_competing_sinks():
    # k_forward=3, k_reverse=1, closed pair. Another step has two sinks.
    chain = Flow(5, ((0, 1, 1.0), (0, 1, 2.0), (1, 0, 1.0), (2, 3, 0.5), (2, 4, 2.5)))
    for t in [0.0, 1e-11, 0.01, 0.78, 6.0, 1e5]:
        a = np.array(chain.transition(t))
        b = np.array(chain.transition(t / 3))
        np.testing.assert_allclose(b @ b @ b, a, atol=1e-13)
        assert a[0, 0] == pytest.approx(0.25 + 0.75 * math.exp(-4 * t), abs=1e-13)
        assert a[2, 3] == pytest.approx(-math.expm1(-3 * t) / 6, abs=1e-13)
        assert a.min() >= 0
        np.testing.assert_allclose(a.sum(1), 1.0, atol=2e-15, rtol=0)
    for edge in [
        (0, 1, -0.5),
        (0, 0, 0.5),
        (1, 2, 0.1),
        (1, 0, True),
        (0, 1, math.inf),
    ]:
        with pytest.raises(ValueError):
            Flow(2, (edge,))
    with pytest.raises(ValueError):
        chain.transition(-1)


def test_all_equal_rates_have_a_poisson_solution():
    p = TransitPK(0.4, 0.2, 20.0, 8.0, transit=0.4)
    for t in [0.0, 0.1, 0.2, 0.27, 3.0, 7.7, 18.0, 100.0, 1e4]:
        u = max(0.0, t - 0.2) * 0.4
        x = [math.exp(-u) * u**j / math.factorial(j) for j in range(4)]
        np.testing.assert_allclose(p.stages(t), [*x, 0.0, 1.0 - sum(x)], atol=2e-14)
        assert m.concentration(p, t) == pytest.approx(50.0 * x[3], abs=1e-11)
    assert p.peak()[0] == pytest.approx(7.7, abs=1e-6)
    with pytest.raises(ValueError):
        replace(p, transit=0.0)


@pytest.mark.parametrize("arm", ["fast", "fed"])
def test_conservation_convolution_and_summary(arm):
    lock, pairs = repair.load()
    pk = pairs[arm]
    record = lock["arms"][arm]
    f = record["extent"]
    times = np.array(
        [
            0.0,
            0.001,
            0.12,
            0.25,
            0.5,
            1.0,
            2.0,
            4.0,
            8.0,
            12.0,
            24.0,
            36.0,
            48.0,
            72.0,
            200.0,
        ]
    )
    y = m.concentration(pk, times, 10.0 * f)
    np.testing.assert_allclose(
        y, [pk.concentration(t, 10.0 * f) for t in times], rtol=1e-8, atol=2e-11
    )
    np.testing.assert_allclose(y[3:6], record["initial_ng_ml_10mg"], rtol=1e-8)
    for r in [pk.ka, *pk.modes()[:2]]:
        k = replace(pk, ka=r + 1e-10, transit=r)
        np.testing.assert_allclose(
            m.concentration(k, times),
            [k.concentration(t, 1.0) for t in times],
            rtol=1e-8,
            atol=1e-10,
        )
    sim = Disposition(pk, 0.75, 0.3, f)
    for t in times:
        ledger = sim.ledger(t, 10.0)
        assert min(ledger.values()) >= 0.0
        assert sum(ledger.values()) == pytest.approx(10.0, abs=1e-12)
    curve = record["per_mg"]["curve"]
    stat = record["per_mg"]["summary"]
    assert curve["peak"] == pytest.approx(pk.peak()[1] * f)
    assert curve["peak"] < stat["peak"]
    assert curve["auc"] == stat["auc"] == pytest.approx(1000.0 * f / pk.clearance)
    assert pk.interval_auc(doses=30) * f == pytest.approx(stat["auc"])
    other = m.swap(pk)
    np.testing.assert_allclose(
        m.concentration(other, times, 10.0 * f), y, rtol=1e-8, atol=1e-10
    )
    assert abs(other.parts(2.0)[0] - pk.parts(2.0)[0]) > 0.5
    assert pk.ka < pk.modes()[0]


def test_study_weights_and_delay():
    lock, models = repair.load()
    assert len(lock["scales"]) == 10
    assert sum("shape" in row for row in lock["scales"].values()) == 9
    assert all(v.lag == 0 for v in models.values())
    assert models["fast"].transit > models["fed"].transit
    assert models["fast"].clearance == pytest.approx(
        1000 / np.median([v["auc"] for v in lock["scales"].values()])
    )
    assert models["fast"].central == models["fed"].central
    assert not math.isclose(
        m.swap(models["fast"]).central, m.swap(models["fed"]).central
    )
