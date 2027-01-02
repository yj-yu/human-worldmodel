"""Synthetic checks for the masking and integration procedures."""

from itertools import product

import numpy as np
from human_worldmodel.trials import stroke_population
from tools.evidence import cohort_stroke_score

import stroke_completion as comp


def test_masking():
    par, _ = cohort_stroke_score.artifacts()
    law = par["enrollment"]
    x = stroke_population.generate(law, n=31, seed=71)
    rng = np.random.default_rng(616)
    uniform = rng.random(x.shape)
    for block, k in comp.BLOCKS.items():
        obs = comp.prefix(x, block)
        contaminated = x.copy()
        contaminated[:, comp.ORDER[k:]] = np.nan
        ref = comp.prefix(contaminated, block)
        assert obs.shape == (len(x), k) and np.array_equal(obs, ref)
        z = comp.complete(law, obs, uniform)
        assert np.array_equal(comp.prefix(z, block), obs)
        assert np.array_equal(z, comp.complete(law, ref, uniform))
    assert np.array_equal(x, z)


def test_loss():
    # Exhaust all i.i.d. uniform draws from a small finite distribution.
    p = [0.04, 0.49, 0.87]
    for k in (2, 3, 6):
        bank = np.asarray(list(product(p, repeat=k)))
        for y in (0, 1):
            obs = comp.losses(np.full(len(bank), y), bank)
            integrated = (np.mean(p) - y) ** 2
            assert abs(obs["integrated"].mean() - integrated) < 1e-14
            assert abs(obs["single"].mean() - integrated - np.var(p)) < 1e-14
            assert abs(obs["finite"].mean() - integrated - np.var(p) / k) < 1e-14


if __name__ == "__main__":
    test_masking()
    test_loss()
    print("Synthetic prefix isolation and integration identities verified")
