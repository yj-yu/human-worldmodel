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


def test_hybrids_and_affine_composition():
    from tools.evidence import challenge_insulin_study as study

    panel = artificial(9)
    known = panel[:, :3]
    c = b.components(b.f.m.encode(known)[:, :, 1])
    n = len(c)
    for mask in range(8):
        g, raw = study.make_panel(known, mask)
        for i in range(n):
            np.testing.assert_allclose(g[i, i], known[i], atol=1e-10)
            for j in range(n):
                np.testing.assert_allclose(g[i, j, :, 0], known[i, :, 0])
                np.testing.assert_allclose(g[i, j, :, 1], np.maximum(0, raw[i, j]))
                check = b.components(np.log((1 + raw[i, j]) / 11))
                np.testing.assert_allclose(
                    check,
                    [c[i if mask & (1 << k) else j, k] for k in range(3)],
                    atol=1e-12,
                )
    fit = study.s.frozen()[1]["full"]
    a = study.check_affine(fit, known)
    assert a["floor_people"] == 0
    delta = 0.0005
    ref = fit.predict(known)[0][:, -1, 0]
    for k in range(3):
        other = known.copy()
        other[:, :, 1] = (1 + other[:, :, 1]) * np.exp(delta * b.INVERSE[k]) - 1
        jac = (fit.predict(other)[0][:, -1, 0] - ref) / delta
        np.testing.assert_allclose(jac, a["per_axis"][k], atol=1e-8)


def test_joint_deletions_and_component_weights():
    from tools.evidence import challenge_insulin_study as study

    costs = np.random.default_rng(293).uniform(0, 100, (8, 11, 11))
    gains = study.allocation(costs)
    for k in range(3):
        bit = 1 << k
        reference = sum(
            (costs[m] - costs[m | bit]) / (6 if m.bit_count() == 1 else 3)
            for m in range(8)
            if not m & bit
        )
        np.testing.assert_allclose(gains[k], reference, atol=1e-12)
        mean, drop = study.mean_and_deletions(gains[k])
        for exclude in range(-1, 11):
            arr = [
                gains[k, i, j]
                for i in range(11)
                for j in range(11)
                if i != j and i != exclude and j != exclude
            ]
            assert np.mean(arr) == pytest.approx(mean if exclude < 0 else drop[exclude])
    # Additive component and a two-way term split equally between the two owners.
    flat = [
        np.full((4, 4), 10 - (2 if m & 1 else 0) - (4 if m & 6 == 6 else 0))
        for m in range(8)
    ]
    np.testing.assert_allclose(study.allocation(flat), 2)


def test_study_excludes_90_and_target_insulin():
    pytest.importorskip("scipy")
    from tools.evidence import challenge_insulin_study as study

    panel = artificial(11)
    a = study.study(panel)
    panel[:, 3] += 480
    panel[:, 4, 1] += 502
    assert study.study(panel) == a
    x = a["exchange"]
    assert x["pairs"] == 110
    assert sum(v["gain"] for v in x["allocations"].values()) == pytest.approx(
        x["total"]["gain"], abs=1e-6
    )
    assert x["subsets"][-1]["mae"] == a["secondary"]["glucose"]["mae"]
    assert x["subsets"][0]["negative_inputs"] == 0
    assert x["subsets"][7]["negative_inputs"] == 0
