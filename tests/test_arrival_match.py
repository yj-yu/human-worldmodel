"""Tests for the cross-person diagnostic and the recorded aggregate estimates."""

from __future__ import annotations

import json
from hashlib import sha256
from types import SimpleNamespace

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import arrival_match as match


def test_known_donors_and_site_residuals():
    h = np.array([[0.0], [4.0], [0.0]])
    c = np.array([[2.0], [6.0], [6.0]])
    y = h + c + 2
    result = match.estimates(h, c, y, np.array([[1, 1, 1], [2, 0, 1]]))
    assert np.allclose(result["matched"], 2)
    assert np.allclose(result["site_matched"], 0)
    assert np.allclose(result["bound"], [8 / 3, 4])
    # In row 2 two copies of person 0 are both compared only with person 2.
    assert result["donor"][1] == pytest.approx((2 * 2 + 6) / 3)
    assert result["common"][1] == result["donor"][1]
    assert result["site_history"][1] == 4
    with pytest.raises(ValueError, match="donor"):
        match.estimates(h, c, y, np.array([[3, 0, 0]]))


def test_signed_change_and_device_axes_before_absolute_value():
    h = np.array([[1.0, 2.0], [9.0, 10.0]])
    c = np.array([[3.0, -8.0], [2.0, -5.0]])

    def recipe(x):
        return np.stack([h, x + h], axis=1)

    pair = SimpleNamespace(
        forecasts={"reported": recipe(h + c), "exchanged": recipe(h - c)},
        targets=recipe(h + c),
    )
    inputs, change, outcomes = match.paths(pair, "switch")
    assert np.array_equal(change, c)
    assert np.array_equal(inputs, h)
    assert np.array_equal(outcomes, (h + c)[:, ::-1])
    base, delta, target = match.paths(pair, "dl")
    assert np.array_equal(delta, c[:, :1])
    assert np.array_equal(base, h[:, :1])
    assert np.array_equal(target, outcomes[:, :1])
    result = match.estimates(h, c, h + c, np.ones((1, 2)))
    assert result["matched"][0] == 0
    assert result["donor"][0] == 2
    assert result["bound"][0] == 2


def test_frequency_bootstrap_matches_explicit_resampling():
    n = 5
    draws = 100
    h, c, y = np.random.default_rng(394).normal(size=(3, n, 2))
    weights, dropped = match.samples(n, draws)
    assert len(weights) + dropped == draws + 1
    assert np.all(weights[0] == 1)
    expected = np.random.default_rng(match.SEED).integers(n, size=(draws, n))
    expanded = [row for row in expected if len(set(row)) > 1]
    calc = match.estimates(h, c, y, weights)
    for k, row in enumerate(expanded, 1):
        others = [row[row != i] for i in row]
        assert calc["donor"][k] == pytest.approx(
            np.mean(
                [
                    np.abs(h[i] + c[j] - y[i]).mean()
                    for i, j in zip(row, others, strict=True)
                ]
            )
        )
        assert calc["site_matched"][k] == pytest.approx(
            np.mean(
                [
                    np.abs(h[i] + c[i] + (y[j] - h[j] - c[j]).mean(0) - y[i]).mean()
                    for i, j in zip(row, others, strict=True)
                ]
            )
        )
    assert match.summarize(SimpleNamespace(people=range(9))) == {"people": 9}


def test_aggregate_pins_and_two_analyses_agree():
    content = match.OUTPUT.read_bytes()
    assert (
        sha256(content).hexdigest()
        == "b34fce818cde47b4f4c92d9a1bc48d8fce93f797e93025066e30b83517aa0b22"
    )
    doc = json.loads(content)
    earlier = json.loads(match.study.OUTPUT.read_text())
    assert doc["model"] == match.study.PUBLIC_SHA256
    assert doc["parent"] == earlier["protocol"]
    assert doc["protocol"] == match.PROTOCOL
    assert doc["seed"] == match.SEED
    assert doc["samples"] == match.BOOT
    assert doc["source"] == earlier["source"]
    for cut, group in doc["estimates"].items():
        for alt, val in group.items():
            prev = earlier["estimates"][cut][alt]
            assert val["people"] == prev["people"] == 32
            assert val["discarded"] == 0
            assert val["device"].keys() == match.study.PATHS.keys()
            for path, result in val["device"].items():
                assert (
                    result["mae"]["matched"]["estimate"]
                    == prev["device"][path]["difference"]["mae"]["reported"]
                )
                assert (
                    abs(result["matched_minus"]["donor"]["estimate"])
                    <= result["mean_donor_distance"]["estimate"]
                )
                assert (
                    result["change"]["min"]
                    <= result["change"]["mean"]
                    <= result["change"]["max"]
                )
    main = doc["estimates"]["guard"]["D"]["device"]["same"]
    assert (
        main["matched_minus"]["donor"]["lower"]
        < 0
        < main["matched_minus"]["donor"]["upper"]
    )
    assert (
        main["matched_minus"]["common"]["lower"]
        < 0
        < main["matched_minus"]["common"]["upper"]
    )
