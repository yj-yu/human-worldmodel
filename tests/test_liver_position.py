"""Independent arithmetic checks use synthetic arrays and published aggregates only."""

from __future__ import annotations

import json
from importlib import import_module
import pytest

np = pytest.importorskip("numpy")
L = import_module("tools.evidence.liver_position")


def test_log_reference_respects_cell_scale_and_missing_values():
    a = np.array([[2.0, 0.0, 8.0, 32.0, np.nan], [16.0, 8.0, 0.0, -1.0, np.inf]])
    x = L.normalize(a)
    np.testing.assert_allclose(x, L.normalize(a * np.array([[0.25], [1000.0]])))
    np.testing.assert_allclose(x, [[-2, np.nan, 0, 2, np.nan], [0.5, -0.5, np.nan, np.nan, np.nan]])
    with pytest.raises(ValueError):
        L.normalize(np.zeros((1, 3)))


def test_local_reference_uses_only_other_measurements_of_the_same_person():
    x = np.array(
        [
            [1.0, 30.0, 7.0],
            [2.0, 10.0, 8.0],
            [4.0, np.nan, np.nan],
            [8.0, 20.0, np.nan],
            [50.0, 1.0, 1.0],
            [60.0, 2.0, 2.0],
            [40.0, 3.0, 3.0],
        ]
    )
    g = np.array([1, 1, 1, 1, 2, 2, 2])
    expected = np.full_like(x, np.nan)
    for i, j in np.ndindex(x.shape):
        peers = [x[k, j] for k in range(len(g)) if k != i and g[k] == g[i] and np.isfinite(x[k, j])]
        if len(peers) >= 2:
            expected[i, j] = x[i, j] - sum(peers) / len(peers)
    got = L.local_reference(x, g)
    np.testing.assert_allclose(got, expected)
    x[4:] *= 42
    np.testing.assert_allclose(L.local_reference(x, g)[:4], got[:4])
    assert L.summary(x[:, 0], g) is None


@pytest.mark.parametrize("width", [1, 8, 39])
def test_ridge_agrees_with_augmented_least_squares_and_unpenalized_intercept(width):
    rng = np.random.default_rng(53)
    g = np.repeat([0, 1, 2, 3], [3, 5, 7, 9])
    x = rng.standard_normal((len(g), width))
    if width > 1:
        x[1:20:2, 2] = np.nan
        x[:, 3] = np.nan
        x[:, 6] = 3.25
    y = rng.uniform(0, 1, len(g))
    f = L.fit(x, y, g)
    # Independent column loop, explicit intercept and regularizer rows.
    w = np.array([0.25 / sum(g == v) for v in g])
    design = np.ones((len(g), width + 1))
    for j in range(width):
        keep = np.isfinite(x[:, j])
        if not keep.any():
            design[:, j + 1] = 0
            continue
        values = x[keep, j]
        avg = np.average(values, weights=w[keep])
        sd = np.sqrt(np.average((values - avg) ** 2, weights=w[keep]))
        assert f.center[j] == pytest.approx(avg)
        assert f.scale[j] == pytest.approx(sd, abs=1e-10)
        design[:, j + 1] = np.where(keep, (x[:, j] - avg) / (sd if sd > 1e-12 else 1), 0)
    reg = np.sqrt(0.1) * np.eye(width + 1)[1:]
    expected = np.linalg.lstsq(
        np.vstack([design * np.sqrt(w[:, None]), reg]), np.r_[np.sqrt(w) * y, np.zeros(width)], rcond=None
    )[0]
    np.testing.assert_allclose(np.r_[f.intercept, f.slope], expected, atol=1e-11)
    np.testing.assert_allclose(f.predict(x), np.clip(design @ expected, 0, 1), atol=1e-11)
    assert np.sum(w) == pytest.approx(1)
    with pytest.raises(ValueError):
        L.fit(x, y, g, 0)


def fixture():
    rng = np.random.default_rng(157)
    g = np.repeat(np.arange(9), 15)
    y = np.tile(np.arange(1, 16) / 16, 9)
    names = L.PANEL + ("EXTRA",)
    raw = rng.normal(3, 0.25, (len(g), len(names))) + y[:, None] * np.linspace(-6, 5, len(names))
    raw += rng.normal(0, 0.4, (9, len(names)))[g]
    raw[::7, 3] = np.nan
    return L.Study(raw, names, y, g, g < 7)


def test_predictions_ignore_test_positions_and_test_only_proteins():
    d = fixture()
    train = d.control
    test = ~train
    d.values[train, -1] = np.nan
    p, f, width = L.fold(d, L.Inputs.from_study(d), train, test)
    assert width == len(L.PANEL)
    d.position[test] = 1 - d.position[test]
    d.values[test, -1] = np.arange(test.sum()) * 2000
    q, h, _ = L.fold(d, L.Inputs.from_study(d), train, test)
    for name in L.MODELS:
        np.testing.assert_array_equal(p[name], q[name])
    assert f["local"].export() == h["local"].export()
    with pytest.raises(ValueError, match="intersect"):
        L.fold(d, L.Inputs.from_study(d), train, train)


def test_summary_has_person_weighting_ties_and_repeatable_permutation():
    y = np.array([0.2, 0.4, 0.6, 0.8])
    pred = np.array([0.1, 0.3, 0.5, 0.1])
    g = np.array([0, 0, 0, 1])
    scores = L.metrics(y, pred, g)
    assert scores["mae"] == pytest.approx(0.4)
    assert scores["rmse"] == pytest.approx(0.5)
    assert scores["ranked"] == 1 and scores["spearman"] == pytest.approx(1)
    assert L.rho([1, 2, 2, 3], [3, 2, 2, 1]) == pytest.approx(-1)
    assert L.rho([1, 2], [1, 1]) is None
    d = fixture()
    a = L.stable(L.evaluate(d))
    assert a == L.stable(L.evaluate(d))
    assert a["control"]["results"]["local"]["mae"] < a["control"]["results"]["permuted"]["mae"]
    assert a["control"]["people"] == 7 and a["disrupted"]["people"] == 2
    assert all(z["observed"]["n"] == 7 for z in a["zones"])


def test_published_summary_contains_only_aggregates():
    q = json.loads((L.HERE / "liver_position_results.json").read_text())
    assert q["panel"] == list(L.PANEL)
    assert (q["source"], q["revision"], q["plan"]) == (L.SOURCE, L.REFERENCE, L.PLAN)
    assert (q["control"]["people"], q["disrupted"]["people"]) == (14, 4)
    assert (q["control"]["cells"], q["disrupted"]["cells"]) == (509, 140)
    assert q["control"]["contrast"]["better"] == 12
    for group in ("control", "disrupted"):
        item = q[group]
        a, b = item["results"]["local"], item["results"]["shared"]
        assert item["contrast"]["delta"] == pytest.approx(a["mae"] - b["mae"], abs=2e-9)
    assert sum(z["observed"]["cells"] for z in q["zones"]) == 509
    assert len(q["zones"]) == 5
    assert "Individual" not in str(q) and "shape_" not in str(q)
    for i, z in enumerate(q["zones"]):
        assert i / 5 <= z["observed"]["mean"] < (i + 1) / 5
        for mode in ("local", "shared"):
            assert all(x is None or x["n"] >= 5 for x in z[mode])
            f = L.Fit(**{k: np.array(v) for k, v in q["fits"][mode].items()})
            assert f.predict(np.array([f.center]))[0] == pytest.approx(f.intercept)


def test_unclipped_prediction_shift_and_reference_threshold():
    c = import_module("tools.evidence.liver_context")
    raw = np.array([-0.2, 0.4, 0.75, 1.48])
    expected = np.array([raw[i] + 0.42 - np.delete(raw, i).mean() for i in range(len(raw))]).clip(0, 1)
    np.testing.assert_allclose(c.shifted(raw, 0.42), expected, atol=1e-12)
    with pytest.raises(ValueError):
        c.shifted(raw[:1], 0.42)
    q = np.array([2.0, 0.7, 1.4])
    anchors = np.array([[[3, np.nan, 1], [1, 0.8, 2]], [[3, 0.1, 1], [2, 0.7, np.nan]]], dtype=float)
    np.testing.assert_allclose(
        c.marker_ref(q, anchors), [[0, np.nan, -0.1], [-0.5, 0.3, np.nan]], atol=1e-12
    )
    panel = c.cell_panel(np.array([[1.0, 9.0, 3.0], [10.0, np.nan, 12.0], [np.nan] * 3]))
    np.testing.assert_allclose(panel, [[-2.0, 6.0, 0.0], [-1.0, np.nan, 1.0], [np.nan] * 3])


def test_context_reference_candidates_have_no_query_repeats_or_replacements():
    c = import_module("tools.evidence.liver_context")
    rng = np.random.default_rng(5312)
    positions = np.linspace(0.1, 0.9, 22)
    r = dict(c.references(positions, 3, rng))
    assert r["2"].shape == (256, 2)
    assert r["32"].shape == (256, 21)
    np.testing.assert_array_equal(r["32"][:, :8], r["8"])
    for a in r.values():
        assert 3 not in a
        assert np.all(np.diff(np.sort(a, axis=1), axis=1) > 0)
    np.testing.assert_array_equal(r["central"][0], [0, 1, 2, 4, 5, 6, 7, 8])
    np.testing.assert_array_equal(r["portal"][0], [21, 20, 19, 18, 17, 16, 15, 14])
    # Labels alter the deliberately biased stress tests only.
    reverse = dict(c.references(1 - positions, 3, np.random.default_rng(5312)))
    for size in c.BUDGETS:
        np.testing.assert_array_equal(reverse[str(size)], r[str(size)])
    np.testing.assert_array_equal(reverse["portal"], r["central"])


def test_context_results_reproduce_primary_and_disclose_peripheral_misses():
    c = import_module("tools.evidence.liver_context")
    report = json.loads((L.HERE / "liver_context_results.json").read_text())
    original = json.loads((L.HERE / "liver_position_results.json").read_text())
    assert report["plan"] == c.PLAN
    for cohort in ("control", "disrupted"):
        for arm in ("shared", "local"):
            assert report[cohort]["scores"][arm] == original[cohort]["results"][arm]
    assert report["control"]["local_vs_shift"]["better"] == 11
    assert report["control"]["stress"]["central"]["local_bias"] > 0.12
    assert report["control"]["stress"]["portal"]["local_bias"] < -0.14
    assert report["reduced"]["people"] == 13
    assert "Individual" not in str(report)


def test_liver_atlas_carries_only_supported_group_levels():
    atlas = import_module("tools.evidence.liver_atlas")
    assert atlas.ASSET.read_text(encoding="utf-8") == atlas.render()
    data = atlas.build()
    assert data["cells"] == sum(b["observed"]["cells"] for b in data["bins"]) == 509
    for b in data["bins"]:
        assert len(b["levels"]) == len(data["panel"]) == 8
        for level in b["levels"]:
            if level is not None:
                assert level["cells"] >= level["n"] >= 5
    assert "Individual" not in atlas.render()
