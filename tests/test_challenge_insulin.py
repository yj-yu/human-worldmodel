"""Insulin transformations, person splits and the diagnostic recovery experiment."""

from __future__ import annotations

import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import challenge_insulin_fit as b


def artificial(n=15):
    return np.random.default_rng(7382).uniform([84, 2], [198, 89], size=(n, 5, 2))


def test_level_shape_basis_has_exact_inverse():
    x = artificial()[:, :3]
    z = b.f.m.encode(x)[:, :, 1]
    c = b.components(z)
    np.testing.assert_allclose(c @ b.INVERSE, z, atol=1e-15)
    np.testing.assert_allclose(b.components(z + 3), c + [3, 0, 0], atol=1e-15)
    np.testing.assert_allclose(b.design("all", x)[:, 4:], c)
    for i, key in enumerate(b.AXES):
        np.testing.assert_allclose(b.design(key, x)[:, 4], c[:, i])
        np.testing.assert_array_equal(b.design(key, x)[:, :4], b.design("none", x))
    np.testing.assert_allclose(b.design("ratio", x * [1, 3]), b.design("ratio", x))
    with pytest.raises(ValueError):
        b.design("ratio", x * [1, 0])
    with pytest.raises(ValueError):
        b.design("level", artificial())


def test_frozen_norms_and_intercept():
    obj = json.loads(b.OUTPUT.read_text())
    assert obj["n"] == 57 and obj["plan"] == b.PLAN
    assert tuple(obj["models"]) == b.KEYS
    for key, v in obj["models"].items():
        assert len(v["weights"]) == b.design(key, artificial()[:, :3]).shape[1]
        assert v["penalty"] == obj["penalties"][np.argmin(v["development_mae"])]
        p = artificial()
        p[:, 4, 0] = p[:, 0, 0] + 15
        fitted = b.train(key, p)
        np.testing.assert_allclose(fitted["weights"][0], 15 / 40)
        np.testing.assert_allclose(fitted["weights"][1:], 0, atol=1e-9)
        assert fitted["penalty"] == max(b.f.m.PENALTIES)
        np.testing.assert_allclose(b.predict(key, fitted, p[:, :3]), p[:, 4, 0])


def test_reported_loocv_by_physical_deletion():
    r = artificial()
    for key in b.KEYS:
        v = b.train(key, r)
        loss = []
        for j, rec in enumerate(r):
            batch = np.delete(r, j, 0)
            x = b.design(key, batch[:, :3])
            y = (batch[:, 4, 0] - batch[:, 0, 0]) / 40
            mat = np.eye(x.shape[1]) * np.sqrt(v["penalty"])
            mat[0, 0] = 0
            w = np.linalg.lstsq(
                np.vstack((x, mat)), np.pad(y, (0, len(mat))), rcond=None
            )[0]
            val = b.predict(key, {"weights": w}, rec[None, :3])
            loss.append(abs(rec[4, 0] - val[0]))
        assert np.mean(loss) == pytest.approx(min(v["development_mae"]), abs=1e-8)
