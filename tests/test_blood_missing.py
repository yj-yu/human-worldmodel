"""Synthetic checks on missing observations, refits and aggregate release."""

from __future__ import annotations

import json
import math

import pytest

np = pytest.importorskip("numpy")

from human_worldmodel.learning.blood_partial import PartialResponse
from human_worldmodel.learning.blood_response import PENALTY, Response, changes
from tools.evidence import blood_missing as experiment


def sample(markers=4):
    return np.random.default_rng(241).lognormal(size=(13, 3, markers))


@pytest.mark.parametrize("p", [2, 4])
def test_every_subset_matches_independent_augmented_least_squares(p):
    data = sample(p)
    x, y = changes(data)
    full = Response.fit(data)
    for mask in range(1 << p):
        fit = PartialResponse.fit(data, mask)
        keep = [j for j in range(p) if mask & (1 << j)]
        assert fit.inputs == tuple(keep)
        early = x[:, keep]
        z = (early - early.mean(0)) / early.std(0)
        design = np.vstack((z, np.sqrt(len(data) * PENALTY) * np.eye(len(keep))))
        target = np.vstack((y - y.mean(0), np.zeros((len(keep), p))))
        beta = np.linalg.lstsq(design, target, rcond=None)[0]
        expected = y.mean(0) + z @ beta
        np.testing.assert_allclose(fit.predict_log(early), expected, atol=1e-12)
        np.testing.assert_allclose(fit.predict(np.exp(early)), np.exp(expected))
        if not keep:
            np.testing.assert_allclose(fit.predict([]), np.exp(full.common))
        if len(keep) == p:
            np.testing.assert_allclose(fit.weights, full.weights)
        if len(keep) == 1:
            j = keep[0]
            np.testing.assert_allclose(expected[:, j], full.predict_log(x)["own"][:, j])


def test_excluded_early_measurements_and_held_endpoints_cannot_change_predictions():
    data = sample()
    model = PartialResponse.fit(data, 5)
    changed = data.copy()
    changed[:, 1, [1, 3]] *= np.arange(1, 14)[:, None] ** 3
    altered = PartialResponse.fit(changed, 5)
    np.testing.assert_array_equal(altered.weights, model.weights)
    original = experiment.held_out(data)
    data[2, 2] *= 100
    after = experiment.held_out(data)
    for old, new in zip(original, after, strict=True):
        np.testing.assert_array_equal(old[2], new[2])
    data[2, 1, 1] *= 100
    hidden, filled, _ = experiment.held_out(data)
    for mask in range(16):
        if mask & 2 == 0:
            np.testing.assert_array_equal(hidden[2, mask], original[0][2, mask])
            np.testing.assert_array_equal(filled[2, mask], original[1][2, mask])


def test_constant_column_and_input_contract():
    panel = sample()
    panel[:, 1, 3] = panel[:, 0, 3] * 1.2
    for mask in [-1, 1.5, True, 16]:
        with pytest.raises(ValueError):
            PartialResponse.fit(panel, mask)
    fit = PartialResponse.fit(panel, 10)
    np.testing.assert_array_equal(fit.weights[1], 0)
    np.testing.assert_allclose(fit.predict([1.6, 1]), fit.predict([1.6, 100]))
    for values in [[], [1, 2, 3, 4], [2, None], [2, 0], [2, -1], [2, math.inf]]:
        with pytest.raises(ValueError):
            fit.predict(values)
    with pytest.raises(ValueError):
        fit.predict_log([1, np.nan])


@pytest.mark.parametrize("p", [2, 4])
def test_refit_removes_all_copies_of_the_scored_person(p):
    panel = sample(p)
    n = len(panel)
    rng = np.random.default_rng(121)
    counts = rng.multinomial(n, np.full(n, 1 / n), 9)
    counts[0] = 1
    counts[1] = [n - 2, 1, 1] + [0] * (n - 3)
    expected = [experiment.check_duplicates(panel, c) for c in counts]
    fast = experiment.grouped_differences(panel, counts)
    np.testing.assert_allclose(fast, expected, atol=1e-11)
    score = experiment.report(changes(panel)[1], experiment.held_out(panel))
    assert fast[0] == pytest.approx(score["vs"]["median"]["change"])
    for bad in [counts / n, counts[:, :-1], counts * 0, np.eye(n, dtype=int) * n]:
        with pytest.raises(ValueError):
            experiment.grouped_differences(panel, bad)


def test_each_target_is_scored_with_its_own_input_hidden():
    data = sample()
    _, y = changes(data)
    predicted, filled, med = experiment.held_out(data)
    predicted[:, [14, 13, 11, 7], np.arange(4)] = y
    result = experiment.report(y, (predicted, filled, med), include_masks=True)
    np.testing.assert_array_equal(result["mae"]["others"], 0)
    assert result["vs"]["complete"]["better"] == len(data)
    assert len(result["subsets"]) == 16


def test_published_subsets_are_aggregate_and_match_previous_scores():
    source = json.loads(experiment.OUTPUT.read_bytes())
    assert source["plan"] == experiment.PLAN
    assert set(source) == {
        "plan",
        "sources",
        "markers",
        "times",
        "order",
        "transfer_order",
        "penalty",
        "primary",
        "routes",
    }
    result = source["primary"]
    assert result["n"] == 93
    assert result["sensitivity"]["refits"] == 5000
    assert set(result["sensitivity"]) == {"refits", "seed", "percentiles"}
    old = json.loads(experiment.prior.OUTPUT.read_bytes())["primary"]
    for mask, item in enumerate(result["subsets"]):
        assert set(item) == {"mae", "filled_mae", "mask", "errors"}
        assert item["mask"] == mask
        assert np.shape(item["errors"]) == (4, 2)
        for key in ("mae", "filled_mae"):
            assert len(item[key]) == 5
            assert item[key][0] == pytest.approx(np.mean(item[key][1:]))
    for key, mask in (("common", 0), ("context", 15)):
        assert result["subsets"][mask]["mae"][0] == old["joint"]["mae"][key]
    assert result["subsets"][15]["mae"] == result["subsets"][15]["filled_mae"]
    for j, k in enumerate(source["markers"]):
        assert (
            result["subsets"][1 << j]["mae"][j + 1] == old["markers"][k]["mae"]["own"]
        )
    for report in [result, *source["routes"].values()]:
        for key, row in report["vs"].items():
            assert sum(row[k] for k in ("better", "ties", "worse")) == report["n"]
            assert row["change"] == pytest.approx(
                report["mae"]["others"][0] - report["mae"][key][0], abs=2e-10
            )
