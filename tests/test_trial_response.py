"""Structural, numerical and label invariance tests for paired responses."""

import numpy as np
import pytest

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import response as r
from tools.evidence import cohort_verify as verify


def test_reference_and_sensitivities():
    ratios, dynamic = verify.references()
    np.testing.assert_allclose(list(ratios.values()), [18.5, 49.2, 88.1], atol=0.13)
    assert dynamic["reference"]["latent"] == pytest.approx(-0.721925)
    assert dynamic["reference"]["direct"] == pytest.approx(-0.597602)
    assert dynamic["filtration"]["latent"] == pytest.approx(-0.6175, abs=0.0001)
    assert dynamic["glucose"]["latent"] == pytest.approx(-0.8256, abs=0.0001)
    ref = r.parameters(r.profile())
    assert [ref[k][0] for k in ("cl", "vc", "vp", "ka", "kh")] == pytest.approx(
        [10.6, 3.14, 70.6, 0.196, 0.00159]
    )
    assert ref["baseline"][0] == pytest.approx(14.2 * np.exp(-0.497))


def test_model_label_invariance_and_paired_contrasts():
    people = g.generate(5000)

    class NoLabel(dict):
        def __getitem__(self, name):
            assert name != "group"
            return super().__getitem__(name)

    a = r.parameters(NoLabel(people))
    b = r.parameters({**people, "group": (people["group"] + 2) % 5})
    for k, v in a.items():
        np.testing.assert_array_equal(v, b[k])
    for mg, t in [(0, 52), (10, 0), (25, 0)]:
        u = r.response(a, mg, t)
        np.testing.assert_array_equal(u["delta_a1c"], 0)
        np.testing.assert_array_equal(u["delta_fpg"], 0)
    low, high = (r.response(a, d) for d in [10, 25])
    step = r.response(a, 25, stepped=True)
    assert np.all(low["delta_a1c"] < 0)
    assert np.all(high["delta_a1c"] <= step["delta_a1c"] + 1.0e-12)
    assert np.all(step["delta_a1c"] < low["delta_a1c"])
    np.testing.assert_allclose(
        r.response(a, 10, 4)["delta_a1c"],
        r.response(a, 25, 4, stepped=True)["delta_a1c"],
    )
    np.testing.assert_allclose(high["auc"], 2.5 * low["auc"])


def test_mass_closes_and_auc_matches_interval_loss():
    q = g.generate(85)
    p = r.parameters(q)
    hours = np.linspace(0, 24, 193)
    first = r.plasma(p, 10, hours, steady=False)
    assert np.all(first["plasma"][:, :5] == 0)
    assert np.all(first["auc"][:, -1] < r.area(p, 10))
    repeated = r.plasma(p, 10, hours)
    for curves in (first, repeated):
        for v in curves.values():
            assert np.min(v) > -1.0e-10
        total = sum(curves[k] for k in ("depot", "central", "peripheral", "eliminated"))
        assert np.max(np.abs(total - total[:, [0]])) < 1.0e-10
        assert np.min(np.diff(curves["auc"], axis=1)) >= -1.0e-9
    np.testing.assert_allclose(repeated["auc"][:, -1], r.area(p, 10))
    np.testing.assert_allclose(repeated["plasma"][:, 0], repeated["plasma"][:, -1])
    np.testing.assert_allclose(repeated["eliminated"][:, -1], 10)
    assert np.all(repeated["plasma"] > first["plasma"])


def test_random_effects_and_single_profile_controls():
    q = g.generate(50000)
    noisy = r.parameters(q)
    fixed = r.parameters(q, variable=False)
    order = ("cl", "vp", "ka", "baseline", "kh")
    eps = np.array([np.log(noisy[k] / fixed[k]) for k in order])
    np.testing.assert_allclose(
        np.var(eps, axis=1), [0.142, 0.0744, 0.0262, 0.0165, 0.0242], rtol=0.025
    )
    assert np.cov(eps)[0, 1] == pytest.approx(0.0447, abs=0.002)
    # Isolate stimulation from the baseline effect.
    ratio = np.log(noisy["gmax"] / fixed["gmax"]) - 1.76 * eps[3]
    assert ratio.var() == pytest.approx(0.237, rel=0.025)
    assert np.all(r.parameters(q, smoking="current")["cl"] > noisy["cl"])
    assert np.all(r.parameters(q, background="metformin")["kh"] > noisy["kh"])
    low, normal = [r.parameters(r.profile(egfr=x)) for x in (30, 100)]
    assert r.area(low, 25)[0] > r.area(normal, 25)[0]
    assert r.response(low, 25)["delta_a1c"][0] > r.response(normal, 25)["delta_a1c"][0]
    assert r.parameters(r.profile(female=True))["cl"][0] < normal["cl"][0]


def test_independent_expm_and_ode():
    pytest.importorskip("scipy")
    verify.check()


def test_invalid_inputs():
    for kw in [
        {"age": 17},
        {"age": 80},
        {"duration": 31},
        {"bmi": 48.01},
        {"female": "M"},
        {"a1c": np.nan},
        {"fpg": np.inf},
        {"egfr": 29},
    ]:
        with pytest.raises((ValueError, TypeError)):
            r.profile(**kw)
    p = r.parameters(r.profile())
    for mg, t in [(11, 24), (50, 8), (25, -1), (25, 53)]:
        with pytest.raises(ValueError):
            r.response(p, mg, t)
    with pytest.raises(ValueError):
        r.response(p, 10, stepped=True)
    with pytest.raises(ValueError):
        r.plasma(p, 10, [1, 25])
    with pytest.raises(ValueError):
        r.plasma(p, 10, [np.nan])
    with pytest.raises(ValueError):
        r.parameters({**r.profile(), "effects": np.full((1, 6), np.nan)})
    with pytest.raises(ValueError):
        r.parameters(r.profile(), background="unknown")
