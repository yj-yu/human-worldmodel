# SPDX-License-Identifier: MIT
"""Independent checks of equal-information comparisons."""

import json
from types import SimpleNamespace

import numpy as np

import aggregate
import flow_bounds as fb
import flow_controls as fc


def test_direct_slope():
    rng = np.random.default_rng(1571)
    training = rng.uniform(0.03, 0.81, size=(11, 3, 12))
    tests = np.array([0.11, 0.22, 0.33])
    design = np.column_stack((np.tile(np.eye(3), (11, 1)), training[:, :, 5].ravel()))
    truth = training[:, :, 6:].reshape(-1, 6)
    beta = np.linalg.lstsq(design, truth, rcond=None)[0]
    prediction = np.column_stack((np.eye(3), tests)) @ beta
    fitted = fc.empirical(training, tests)
    np.testing.assert_allclose(fitted["direct"], np.maximum(0, prediction), atol=1e-12)
    assert fitted["carry"].shape == (3, 6)
    np.testing.assert_allclose(
        fitted["change"],
        np.maximum(
            0, tests[:, None] + (training[:, :, 6:] - training[:, :, 5, None]).mean(0)
        ),
    )
    training[:, :, 5] = 0.5
    constant = fc.empirical(training, tests)
    np.testing.assert_allclose(constant["direct"], constant["arm_mean"])


def test_pair_exchange():
    pair = np.ones((2, 3, 12)) * 0.4
    pair[1] *= 1.2
    fold = SimpleNamespace(rate=np.full((3, 12), 0.4), box=fb.Bounds(0.85, 1.3))
    err = fc.pair_error(fold, pair)
    assert err.shape == (2, 2, 3, 6)
    np.testing.assert_allclose(err[0], 0, atol=1e-12)
    np.testing.assert_allclose(err[1], 0.08, atol=1e-12)
    pair[1, :, 5] = 0.4
    tied = fc.pair_error(fold, pair)
    assert np.all(tied[0] == tied[1])


def test_control_aggregation():
    lock = json.loads(aggregate.reference("flow_fit").read_text())
    source = json.loads(aggregate.reference("flow").read_text())
    control = json.loads(aggregate.reference("flow_controls").read_text())
    assert control["digest"] == aggregate.digest(lock)
    assert sum(control["boundary_counts"].values()) == 36
    base = source["late"]["mean_absolute"]
    table = control["comparison"]["70-120"]["mae"]
    for k in ("shared", "arm_mean", "hindsight"):
        assert table[k] == base[k]
    assert table["updated"] == base["learned"]
    assert (
        table["direct"] < table["hindsight"] <= table["projected"] <= table["updated"]
    )
    for horizon, pair in control["exchange"].items():
        assert pair["own_better"] + pair["own_worse"] + pair["tied"] == 66
        np.testing.assert_allclose(
            pair["own"] - pair["swapped"], pair["own_minus_swapped"], atol=2e-10
        )
        summary = control["comparison"][horizon]
        for key, v in summary["updated_minus"].items():
            np.testing.assert_allclose(
                summary["mae"]["updated"] - summary["mae"][key], v["mean"], atol=2e-10
            )
