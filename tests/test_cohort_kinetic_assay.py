"""Distinguish interval calibration of a latent curve and a noisy lab."""

import json
from hashlib import sha256

import numpy as np
import pytest

from human_worldmodel.trials import kinetic_assay as obs
from human_worldmodel.trials import kinetic_update as prior
from tools.evidence import cohort_kinetic_assay as audit
from tools.evidence import cohort_kinetic_score as score


def test_offline_interval_accounting_and_original_scores():
    doc = json.loads(audit.FILE.read_bytes())
    base = json.loads(score.FILE.read_bytes())
    assert doc["score_sha256"] == sha256(score.FILE.read_bytes()).hexdigest()
    assert doc["status"] == "posthoc" and doc["n"] == 6 and doc["targets"] == 24
    assert doc["inputs"] == 65536 and doc["hours"] == [2.5, 3, 3.5, 4]
    assert doc["rules"] == audit.RULES
    assert doc["credit"] == base["credit"] and doc["reuse"] == base["reuse"]
    for name, entry in doc["summary"].items():
        ref = entry["latent"]
        if name != "omit_first":
            locked = base["primary"]["summary"][name]
            assert ref["inside"] == locked["inside"]
            assert ref["width"] == locked["mean_width"]
            assert ref["mae"] == locked["mae"]
        lab = entry["measurement"]
        assert lab["width"] > ref["width"]
        for d in [ref, lab]:
            assert sum(d[k] for k in ("inside", "below", "above")) == 24
            assert d["width"] <= d["interval_score"]
            assert abs(d["bias"]) <= d["mae"]
            for field, k in [
                ("score_by_time", "interval_score"),
                ("width_by_time", "width"),
            ]:
                assert np.mean(d[field]) == pytest.approx(d[k], abs=1.1e-7)
        assert lab["interval_score"] - ref["interval_score"] == pytest.approx(
            entry["paired"]["difference"], abs=1.5e-7
        )
        if name != "prior":
            diff = doc["relative_to_prior"][name]
            assert diff["better"] == 6
            assert diff["drop_one"][0] <= diff["difference"] <= diff["drop_one"][1]
    item = doc["summary"]["all_five"]
    assert (item["latent"]["inside"], item["measurement"]["inside"]) == (7, 22)
    assert item["measurement"]["bias"] > 11
    assert doc["summary"]["pair"]["paired"]["difference"] > 0


def test_interval_score_has_two_penalties_and_includes_boundaries():
    ends = np.array([[0, 1, 4, 6], [0, 1, 4, 6]], float)
    a = np.full_like(ends, 1)
    b = np.full_like(ends, 4)
    q = np.stack([a, 2 * a, b])
    np.testing.assert_allclose(audit.interval_score(ends, q), [[13, 3, 3, 23]] * 2)
    s = audit.summarize(ends, q)
    assert s["below"] == s["above"] == 2 and s["inside"] == 4


def test_single_concentration_and_nonnegative_lower_bound():
    scipy = pytest.importorskip("scipy.special")
    y = np.array([[0, 16.5, 250], [3, 4, 7]])
    a = prior.Conditional(np.array([1.0, 0]), 1.0, 1.0)
    actual = obs.measurement_interval(a, y)
    expected = y[0] + np.outer(
        scipy.ndtri([0.1, 0.5, 0.9]), np.hypot(0.207 * y[0], 0.465)
    )
    np.testing.assert_allclose(actual, np.maximum(expected, 0), rtol=0, atol=1e-9)
    for z in [y[0], np.empty((2, 0)), y + np.nan, -y, y[:1]]:
        with pytest.raises(ValueError):
            obs.measurement_interval(a, z)


def test_mixture_cdf_and_permutation_invariance():
    scipy = pytest.importorskip("scipy.special")
    rng = np.random.default_rng(91267)
    y = rng.lognormal(3, 1, size=(200, 4))
    weights = rng.uniform(size=len(y))
    weights /= weights.sum()

    def mixture(w, v):
        return obs.measurement_interval(
            prior.Conditional(w, 1 / np.sum(w * w), w.max()), v
        )

    q = mixture(weights, y)
    np.testing.assert_allclose(mixture(weights[::-1], y[::-1]), q, atol=1e-9)
    for row, p in zip(q, [0.1, 0.5, 0.9], strict=True):
        back = weights @ scipy.ndtr((row - y) / np.hypot(0.465, 0.207 * y))
        np.testing.assert_allclose(back, p, atol=1e-10)
    with pytest.raises(ValueError):
        mixture(weights * 0.3, y)
