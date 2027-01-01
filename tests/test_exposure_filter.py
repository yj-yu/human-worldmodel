"""Forward update invariants for aggregate exposure archetypes."""

import math

import numpy as np
import pytest

from human_worldmodel.biology.exposure import Disposition
from tools.evidence import exposure_filter as f


def test_closed_marginal_update_against_dense_integration():
    w = np.array([0.2, 0.8])
    z = np.array([[33.0, 71.0], [61.0, 154.0]])
    y = np.array([48.0, 89.0])
    sigma = np.array([0.18, 0.11])
    sd = 0.21
    p = f.posterior(w, z, y, sigma, sd)
    grid = np.linspace(-2.0, 2.0, 20001)
    residual = (
        np.log(y)[None, None, :] - np.log(z)[:, None, :] - grid[None, :, None]
    ) / sigma
    pdf = w[:, None] * np.exp(-0.5 * ((grid / sd) ** 2 + (residual**2).sum(2)))
    pdf /= pdf.sum()
    np.testing.assert_allclose(p.weights, pdf.sum(1), atol=1e-12)
    np.testing.assert_allclose(p.mean(z), ((pdf * np.exp(grid)).sum(1)) @ z, atol=1e-11)
    for q in (0.05, 0.5, 0.95):
        u = p.quantile(z, q)
        cdf = (
            pdf[:, :, None]
            * (np.exp(grid)[None, :, None] * z[:, None, :] <= u[None, None, :])
        ).sum((0, 1))
        np.testing.assert_allclose(cdf, q, atol=0.0006)


@pytest.mark.parametrize("meal,n", [("fast", 1), ("fed", 5)])
def test_positive_mass_and_time_restrictions(meal, n):
    d = f.load()
    assert sum(x["n"] for x in d["profiles"].values()) == 200
    b = f.Bank(meal, 10.0, n)
    assert len(b.weights) == (81 if meal == "fast" else 54)
    assert b.weights.sum() == pytest.approx(1.0)
    assert np.all(b.area < b.total)
    assert np.all(b.area / b.total > (0.99 if n == 5 else 0.7))
    t = [0.0, 1.0, 2.0, 4.0, 8.0, 24.0]
    design = b.design(t)
    assert np.all(design[:, 0] > 0) if n == 5 else np.all(design[:, 0] == 0)
    post = b.update([76.0, 128.0])
    assert post.weights.sum() == pytest.approx(1.0)
    assert 0 < post.variance < b.gain**2
    prior = b.update()
    np.testing.assert_allclose(prior.weights, b.weights)
    assert prior.variance == pytest.approx(b.gain**2)
    for j in range(0, len(b.weights), 7):
        pk = f.calibrated(b.profiles[j], post.multiplier[j])
        ledger = Disposition(pk, 0.75, 0.3)
        for i, h in enumerate(t):
            assert sum(
                sum(ledger.ledger(h + 24 * r, 10.0).values()) for r in range(n)
            ) == pytest.approx(10.0 * n)
            assert sum(
                pk.concentration(h + 24 * r, 10.0) for r in range(n)
            ) == pytest.approx(post.multiplier[j] * design[j, i], abs=1e-8)
    assert b.update().mean(b.total) == pytest.approx(
        b.weights @ b.total * math.exp(0.5 * b.gain**2)
    )
    with pytest.raises(ValueError):
        b.design([-1])
    for samples in (
        [0.0],
        [float("nan")],
        [float("inf")],
        [1.0, 2.0, 4.0, 8.0],
        [True],
        [-0.01],
    ):
        with pytest.raises(ValueError):
            b.update(samples)


def test_future_hidden_from_update_and_identical_rescale_at_one_sample():
    b = f.Bank("fast", 10.0)
    p1 = b.comparators([1.0, 3.0, 4.0], [89.0])
    p2 = b.comparators([1.0, 2.0, 3.0, 4.0, 12.0, 24.0], [89.0])
    for name in p1:
        np.testing.assert_allclose(p1[name], p2[name][[0, 2, 3]], atol=1e-11)
    assert p1["rescale"][0] == pytest.approx(89.0)
    old = b.update([89.0])
    b.probes[:, 1:] *= 1000.0
    new = b.update([89.0])
    np.testing.assert_allclose(old.weights, new.weights)
    assert np.allclose(old.log_gain, new.log_gain)
    for meal, mg, events in [
        ("unknown", 10.0, 1),
        ("fed", math.nan, 1),
        ("fed", 100.0, 1),
        ("fed", 10.0, 0),
    ]:
        with pytest.raises(ValueError):
            f.Bank(meal, mg, events)
