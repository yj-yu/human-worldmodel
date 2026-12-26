"""No public workbooks, network calls or user observations are needed here."""

from __future__ import annotations

import json

import pytest

np = pytest.importorskip("numpy")

from human_worldmodel.learning.blood_response import (
    MARKERS,
    METHODS,
    PENALTY,
    Response,
    changes,
)
from tools.evidence import blood_response as study


def synthetic(n=19):
    return np.exp(np.random.default_rng(8621).normal(0, 0.4, size=(n, 3, 4)))


@pytest.mark.parametrize("anchor", [0, 30])
def test_frozen_panel_matches_independent_ridge_normal_equations(anchor):
    panel = synthetic()
    x, y = changes(panel)
    fit = Response.fit(panel, anchor=anchor)
    pred = fit.predict_log(x)
    reference = x if anchor else np.zeros_like(x)
    residual = y - reference
    mean = residual.mean(axis=0)
    z = (x - x.mean(axis=0)) / x.std(axis=0)

    def solve(design, truth):
        reg = np.sqrt(PENALTY * len(x)) * np.eye(design.shape[1])
        padding = np.zeros((len(reg), truth.shape[1]))
        return np.linalg.lstsq(
            np.vstack([design, reg]), np.vstack([truth, padding]), rcond=None
        )[0]

    expected = mean + reference + z @ solve(z, residual - mean)
    np.testing.assert_allclose(pred["context"], expected)
    np.testing.assert_allclose(pred["common"], mean + reference)
    np.testing.assert_allclose(pred["carry"], x)
    np.testing.assert_allclose(
        fit.corrections(x).sum(axis=1), pred["context"] - pred["common"]
    )
    for j in range(4):
        w = solve(z[:, [j]], (residual - mean)[:, [j]])
        np.testing.assert_allclose(
            pred["own"][:, j], mean[j] + reference[:, j] + z[:, j] * w.item()
        )
    for k, v in fit.predict(panel[0, :2]).items():
        np.testing.assert_allclose(v, np.exp(pred[k][0]))


def test_out_of_fold_uses_neither_the_endpoint_nor_future_values_as_inputs():
    a = synthetic()
    baseline = study.held_out(a, paired=True)
    a[5, 2] *= 7
    mutated = study.held_out(a, paired=True)
    for k in baseline:
        np.testing.assert_array_equal(baseline[k][5], mutated[k][5])
    assert not np.allclose(baseline["common"][0], mutated["common"][0])
    with pytest.raises(ValueError, match="only"):
        Response.fit(a).predict(a)
    with pytest.raises(ValueError, match="prefix"):
        study.predict(a, a)
    a[:, 0, 0] = np.nan
    with pytest.raises(ValueError, match="finite"):
        Response.fit(a)


def test_invariance_and_constant_channels():
    a = synthetic()
    a[:, 1, 2] = 3 * a[:, 0, 2]
    base = study.held_out(a, paired=True)
    scale = np.array([18.0156, 6, 331.0, 0.001])
    perm = np.random.default_rng(672).permutation(len(a))
    shuffled = study.held_out(a[perm] * scale, paired=True)
    for k, p in base.items():
        np.testing.assert_allclose(p[perm], shuffled[k], atol=1e-12)
    fit = Response.fit(a)
    np.testing.assert_array_equal(fit.weights[2], np.zeros(4))
    assert fit.own[2] == 0
    constant = Response.fit(np.ones((3, 3, 2)))
    p = constant.predict([[1, 1], [6, 6]])
    for k in ("own", "context"):
        np.testing.assert_array_equal(p[k], p["common"])


def test_moments_are_sufficient_and_no_rows_are_published():
    saved = json.loads(study.OUTPUT.read_bytes())
    assert saved["plan"] == study.PLAN
    assert saved["markers"] == list(MARKERS)
    assert saved["times"] == [0, 30, 120]
    training = saved["training"]
    model = training["model"]
    assert set(training) == {"model", "cov_x", "cov_xy", "early_log_percentiles"}
    assert set(model) == {"n", "anchor", "center", "scale", "common", "own", "weights"}
    scale = np.asarray(model["scale"])
    gram = np.asarray(training["cov_x"]) / np.outer(scale, scale)
    rhs = np.asarray(training["cov_xy"]) / scale[:, None]
    np.testing.assert_allclose(gram.diagonal(), np.ones(4), atol=1e-8)
    np.testing.assert_allclose(
        np.linalg.solve(gram + PENALTY * np.eye(4), rhs), model["weights"], atol=1e-8
    )
    n = saved["primary"]["n"]
    assert n == model["n"] == saved["counts"]["complete"] == 93
    assert saved["transfer"]["n"] == 57
    assert sum(v["n"] for v in saved["filtration"].values()) == n
    for study_ in (saved["primary"], saved["transfer"], saved["anchor_30"]):
        for method in METHODS:
            assert study_["joint"]["mae"][method] == pytest.approx(
                np.mean([p["mae"][method] for p in study_["markers"].values()])
            )
    assert saved["primary"]["joint"]["vs"]["common"]["interval"][1] < 0
    assert saved["primary"]["markers"]["insulin"]["vs"]["common"]["change"] > 0
    assert saved["transfer"]["joint"]["vs"]["carry"]["change"] > 0
