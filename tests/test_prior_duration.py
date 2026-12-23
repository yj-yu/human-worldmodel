"""Previous-spell identification, likelihood, stratification and release rules."""

import hashlib
import json

import numpy as np
import pytest

from tools.evidence import destination_study as old
from tools.evidence import prior_duration as models
from tools.evidence import prior_duration_browser as export
from tools.evidence import prior_duration_study as study
from tools.evidence import time_use_browser as browser
from tools.evidence import time_use_data as data
from tools.evidence import time_use_model as base


def test_length_needs_two_boundaries_and_ignores_the_future():
    rows = np.zeros((2, 1440), dtype=np.uint8)
    rows[:, 5:27] = 3
    rows[:, 27:30] = 1
    rows[:, 30:135] = 5
    rows[0, 46:135] = 2
    diaries = data.Diaries(rows, np.array([False, True]), np.ones(2))
    g, p, length = data.with_spells(diaries)
    assert length[1, :10].tolist() == [0, 0, 3, 3, 3, 3, 3, 3, 3, 105]
    assert g.age[1, 1] == 0 and p[1, 1] == 0
    assert p[1, 2] == 1 and g.age[1, 2] == 0
    assert g.future[0, 3] != g.future[1, 3]
    for x in (length, p, g.current, g.age):
        assert (x[0, :4] == x[1, :4]).all()
    assert data.with_spells(diaries, 12)[2][0, 1] == 22


def sample():
    rng = np.random.default_rng(42)
    t = old.probabilities(base.fit(rng.gamma(2.0, size=base.SHAPE)))
    diaries = data.Diaries(
        np.repeat(rng.integers(0, 7, size=(17, 144), dtype=np.uint8), 10, axis=1),
        rng.random(17) < 0.5,
        rng.uniform(0.5, 1.5, 17),
    )
    g, p, length = data.with_spells(diaries)
    r = models.rows(g, p, length, (g.current != g.future) & (length > 0), t)
    return diaries, t, r


@pytest.mark.parametrize("duration", [False, True])
def test_ridge_gradient_for_every_coefficient(duration):
    _, _, r = sample()
    beta = models.fit(r, duration)
    # Independently reconstruct the design with dense indicator matrices.
    blocks = [
        r.offset[:, None],
        np.eye(245)[np.ravel_multi_index((r.i, r.p, r.a), (7, 7, 5))],
        np.eye(84)[np.ravel_multi_index((r.p, r.k // 95, r.k % 95 // 16), (7, 2, 6))],
    ]
    if duration:
        blocks.extend(
            np.eye(size * 6)[6 * col + r.b]
            for col, size in ((r.p, 7), (r.i, 7), (r.a, 5))
        )
    x = np.hstack(blocks)
    prob = base.sigmoid(x @ beta + r.offset)
    gradient = x.T @ (r.w * (prob - r.returns)) + 25 * beta
    np.testing.assert_allclose(gradient, 0, atol=1e-9)


def test_probabilities_and_three_ways_of_scoring(monkeypatch):
    diaries, t, r = sample()
    frozen = json.loads(models.FILE.read_text())
    assert (
        hashlib.sha256(browser.FILE.read_bytes()).hexdigest()
        == frozen["history_browser_sha256"]
    )
    z = models.predict(r, frozen, "duration")
    d, full = models.transfer(t, r, z)
    np.testing.assert_allclose(full.sum(-1), 1)
    np.testing.assert_allclose(d.sum(-1), 1)
    idx = np.arange(len(z))
    assert (full[idx, r.i] == 1 - t.switch[r.i, r.k, r.a]).all()
    np.testing.assert_allclose(d[idx, r.p], base.sigmoid(z))
    for j in (0, 1):
        take = (r.i > 2) & (r.p > 2)
        original = t.destination[r.i, r.k, r.a, r.p]
        np.testing.assert_allclose(
            d[take, j] / d[take, 2], original[take, j] / original[take, 2]
        )
    monkeypatch.setattr(old, "REPLICATES", 101)
    result = study.evaluate(diaries, t, frozen, sizes=[10, 7], detail=True)
    assert result["primary"]["changes"] == len(r.y)
    assert result["return"]["changes"] + result["third"]["changes"] == len(r.y)
    assert sum(x["changes"] for x in result["length"].values()) == len(r.y)
    assert sum(x["changes"] for x in result["previous"].values()) == len(r.y)
    for key in models.MODELS:
        binary, six, seven = result["loss_sums_vs_history"][key]
        assert six == pytest.approx(binary)
        assert seven == pytest.approx(binary)


def test_control_moves_only_exchangeable_buckets_and_keeps_singletons():
    _, _, r = sample()
    rng = np.random.default_rng(48)
    g = study.shuffle_groups(r)
    b = rng.integers(0, 6, len(g))
    new = study.shuffle(b, g, np.argsort(g, kind="stable"), rng)
    assert np.any(new != b)
    np.testing.assert_array_equal(np.sort(g * 6 + new), np.sort(g * 6 + b))
    unique = np.ravel_multi_index(
        (r.p, r.i, r.a, r.k // 95, r.k % 95 // 16), (7, 7, 5, 2, 6)
    )
    np.testing.assert_array_equal(unique, g)


def test_release_requires_all_prespecified_checks():
    row = {
        k: {"binary": v} for k, v in zip(models.MODELS, (0.4, 0.42, 0.39), strict=True)
    }
    main = {"interval": [-0.04, -0.02], "primary": row, "non_other": row}
    args = (main, {"2016": main, "2017": main}, main, {"mean_loss": 0.4})
    assert all(study.gates(*args).values())
    args[3]["mean_loss"] = 0.39
    assert not study.gates(*args)["shuffle"]
    main["interval"][-1] = 0
    assert not study.gates(*args)["interval"]
    row["history"]["binary"] = 0.38
    assert not any(study.gates(*args).values())


def test_frozen_holdouts_and_release_decision():
    report = json.loads(
        models.FILE.with_name("prior_duration_results.json").read_text()
    )
    fit = json.loads(models.FILE.read_text())
    assert export.FILE.read_text() == export.render()
    assert hashlib.sha256(models.FILE.read_bytes()).hexdigest() == report["fit_sha256"]
    assert [r["year"] for r in fit["train"]] == list(data.TRAIN)
    assert [r["year"] for r in report["test"]] == [2016, 2017, 2025]
    assert sum(r["eligible_changes"] for r in fit["train"]) == 182561
    m = report["transfer"]
    assert (m["diaries"], m["origins"], m["changes"]) == (20033, 1903135, 187251)
    assert m["primary"]["changes"] == 147815
    assert report["replicates"] == 10000 and report["seed"] == 20261227
    assert report["permuted"]["permutations"] == 100
    gates = study.gates(m, report["by_year"], report["plus_7"], report["permuted"])
    assert report["enable_option"] and all(gates.values()) and gates == report["checks"]
    for subset in ("length", "previous"):
        assert sum(r["changes"] for r in m[subset].values()) == m["primary"]["changes"]
    for result in (m, report["plus_7"], report["forward"], *report["by_year"].values()):
        for name, values in result["loss_sums_vs_history"].items():
            assert values == pytest.approx([values[0]] * 3)
            base = result["seven"]["history"]["loss"]
            assert result["seven"][name]["loss"] - base == pytest.approx(
                values[0] / result["origins"]
            )
    # Report harms too. Neither the shortest spells nor Other show a gain over calibration.
    for row in [m["length"]["1–4"], m["previous"]["other"]]:
        assert row["duration"]["binary"] > row["calibration"]["binary"]
