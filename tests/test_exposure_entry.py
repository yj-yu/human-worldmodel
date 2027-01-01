"""Bounded absorption, repeated-dose mass, grouped folds and no future inputs."""

import json
from dataclasses import replace

import numpy as np
import pytest

from tools.evidence import exposure_entry as e
from tools.evidence import exposure_late as late
from tools.evidence import exposure_release as r

CLOCK = (0.5, 1.0, 2.0, 4.0, 6.0, 8.0, 10.0, 12.0, 24.0)
OBS = [48.0, 88.0, 68.0]
PANEL = (1, 2, 6)


def test_log_probabilities_and_exact_integration_against_independent_quadrature():
    assert e.log_phi(0.0) == pytest.approx(-np.log(2))
    assert e.log_phi(np.array([-40.0]))[0] == pytest.approx(-804.6084420137539)
    n = r.bank(CLOCK, 1, 4, "release", 1)
    h = e.update(n, 10, PANEL, OBS, 0.16, 0.09)
    # Numerical quadrature of the original likelihood and prior density,
    # upper truncated separately on the physical interval for each path.
    u, w = np.polynomial.legendre.leggauss(160)
    upper = -np.log(n.absorbed)[:, None]
    g = 0.5 * ((upper + 1.6) * u + upper - 1.6)
    pdf = w * np.exp(-0.5 * (g / 0.16) ** 2)
    pdf /= pdf.sum(axis=1)[:, None]
    q = n.plasma[:, np.searchsorted(n.clock, PANEL)] * 10
    z = np.log(OBS / q)[:, None, :] - g[:, :, None]
    avg = np.exp(-0.5 * np.sum((z / [0.18, 0.115, 0.09]) ** 2, axis=2)) * pdf
    p = avg.sum(axis=1) * n.weights
    np.testing.assert_allclose(p / p.sum(), h.prob, atol=1e-12)
    np.testing.assert_allclose(
        (avg * np.exp(g)).sum(axis=1) / avg.sum(axis=1), h.mean, atol=1.0e-10
    )
    for level in (0.05, 0.5, 0.95):
        y = 10 * n.plasma[:, -1]
        val = h.quantile(y, level)
        m = np.minimum(h.limit, (np.log(val / y) - h.location) / h.width)
        cdf = h.prob @ np.exp(e.log_phi(m) - e.log_phi(h.limit))
        assert cdf == pytest.approx(level, abs=1e-10)


@pytest.mark.parametrize("events", [1, 5])
def test_routing_matches_independent_resolve_of_every_path(events):
    n = r.bank(CLOCK, events, 4, "release", 1)
    posterior = e.update(n, 10, PANEL, OBS)
    out = e.forecast(n, 10, PANEL, OBS, intervals=(8, 12, 24))
    assert out["bound"] <= 1
    np.testing.assert_allclose(
        out["oral"] + out["entered"] + out["excluded"], 10 * events
    )
    assert np.min(np.diff(out["urinary"])) > 0
    assert np.all(out["urinary"] <= out["entered"])
    np.testing.assert_array_less(out["intervals"][:, 0], out["intervals"][:, 1])
    total = np.zeros((len(CLOCK), len(r.STATES)))
    paths = [r.accelerated(p, 4) for _, p, _ in r.w.prior("fed", 1)]
    for i, pr in enumerate(posterior.prob):
        p = replace(paths[i // 9], absorbed=float(n.absorbed[i] * posterior.mean[i]))
        s, _ = r.solve(p, CLOCK, events, (int(n.duration[i]),))
        total += pr * 10 * ((1 - n.fraction[i]) * s[0] + n.fraction[i] * s[1])
    np.testing.assert_allclose(total[:, r.URINE], out["urinary"], atol=1e-9)
    np.testing.assert_allclose(
        total[:, r.regional.INDEX["excluded"]], out["excluded"], atol=1e-9
    )
    np.testing.assert_allclose(
        total[:, r.VEIN] * 1000 / paths[0].capacity()["vein"], out["plasma"], atol=1e-8
    )


def test_standard_limit_and_extreme_observations():
    n = r.bank(CLOCK, 1, 4, "release", 1)
    prev = n.forecast(10, OBS)
    new = e.forecast(n, 10, late.BASE, OBS, spread=0, intervals=CLOCK)
    np.testing.assert_allclose(prev["plasma"], new["plasma"])
    np.testing.assert_allclose(
        new["intervals"], np.stack([prev["low"], prev["high"]], axis=1)
    )
    for obs in ([5000.0] * 3, [0.001] * 3):
        p = e.update(n, 10, PANEL, obs, 0.32, 0.02)
        assert (0 < p.mean).all() and (n.absorbed * p.mean <= 1 + 1e-12).all()
        assert sum(p.prob) == pytest.approx(1.0)
    for bad in ([-1, 8, 9], [8, 9], [10.0, np.nan, 2], [True, 12, 10]):
        with pytest.raises(ValueError):
            e.update(n, 10, PANEL, bad)
    with pytest.raises(ValueError):
        e.update(n, 10, PANEL, OBS, 1.0)
    with pytest.raises(ValueError):
        e.update(n, 10, (1, 3, 6), OBS)
    with pytest.raises(ValueError):
        e.update(r.bank((1, 2, 4), order=1), 10, PANEL, OBS)
    with pytest.raises(ValueError):
        e.forecast(n, 10, PANEL, OBS, intervals=(50,))


def test_omitting_both_tablets_and_hiding_future_means():
    saved = json.loads(late.OUT.read_text())
    rows = {k: np.array(v) for k, v in saved["per_arm"].items()}
    before = late.select(rows, "1361.3")
    rows["three25R"] *= 0
    rows["three25T"] *= 999.0
    after = late.select(rows, "1361.3")
    assert before[0] == after[0]
    np.testing.assert_array_equal(before[1], after[1])
    for k in ["three25T", "three25R"]:
        arm = late.f.src.ARMS[k]
        g = late.prepare({k: (arm.read(), arm.mg, 1)})[k]
        n, mg, t, y = g
        result = late.estimates(g, before[0])
        alternate = late.estimates((n, mg, t, np.where(t > 6, 100 * y, y)), before[0])
        changed4 = late.estimates((n, mg, t, np.where(t == 4, 2 * y, y)), before[0])
        for name, cp in result["methods"].items():
            np.testing.assert_array_equal(cp, alternate["methods"][name])
            np.testing.assert_allclose(
                cp, saved["profiles"][k]["methods"][name], rtol=1.0e-7
            )
        np.testing.assert_array_equal(
            result["methods"]["entry"], changed4["methods"]["entry"]
        )
    assert saved["choice"] == [0.08, 0.02]
    assert len(saved["trials"]) == 13 and len(saved["profiles"]) == 14
    score = saved["pooled"]
    assert score["entry"]["n"] == 62
    assert score["entry"]["inside"] == 54
    assert score["entry"]["mae"] > score["scaled_prior"]["mae"]
    assert (
        score["entry"]["normalized"]
        < score["h126"]["normalized"]
        < score["h124"]["normalized"]
    )
