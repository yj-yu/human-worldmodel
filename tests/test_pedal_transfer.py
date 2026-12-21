"""Synthetic participant effects and aggregate checks for within-session transfer."""

from __future__ import annotations

import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import pedal as P
from tools.evidence import pedal_transfer as T


def sample():
    who = np.repeat(np.arange(7), 9)
    setting = np.tile(np.arange(9), 7)
    shape = np.array([np.cos(P.PHASE), np.sin(2 * P.PHASE), 3 * np.sin(P.PHASE)])
    subject = (
        (who[:, None] - 3) * (0.85 * T.X[setting, 1:2] + 1.7) * np.cos(3 * P.PHASE)
    )
    error = np.random.default_rng(9).normal(size=subject.shape) * 0.1
    return P.Curves(who, setting, T.X[setting] @ shape + subject + error)


def test_refits_ignore_outcomes_for_excluded_rider_and_target():
    data = sample()
    keep = data.training(3, [2])
    raw = T.fit(data, keep)
    data.moment[~keep] = np.nan
    copy = T.fit(data, keep)
    assert raw.encode() == copy.encode()
    for V in (copy.noise, copy.prior):
        np.testing.assert_allclose(V, V.T, atol=1e-12)
        assert np.linalg.eigvalsh(V).min() > 0
    np.testing.assert_allclose(
        T.SYNTHESIS @ T.SYNTHESIS.T / 360, np.eye(13), atol=1e-12
    )


def test_response_learning_order_identity_and_degenerate_input():
    data = sample()
    pop = T.fit(data, data.training(0, [1]))
    refs = (0, 3)
    observed = data.moment[list(refs)]
    original = pop.forecasts(1, refs, observed)
    reverse = pop.forecasts(1, refs[::-1], observed[::-1])
    np.testing.assert_allclose(original, reverse, atol=1e-10)
    shifted = pop.forecasts(1, refs, observed + 1)
    np.testing.assert_allclose(original[0], shifted[0])
    np.testing.assert_allclose(shifted[2], original[2] + 1)
    assert np.max(np.abs(shifted[-1] - original[-1])) > 0
    fixed = pop.condition(refs, observed, slopes=False).reshape(3, 13)
    np.testing.assert_array_equal(fixed[1:], 0)
    assert np.max(np.abs(pop.condition(refs, observed).reshape(3, 13)[1:])) > 0
    with pytest.raises(ValueError, match="Reference equals"):
        pop.forecasts(3, refs, observed)
    with pytest.raises(ValueError, match="distinct"):
        pop.condition([0, 0], observed)
    with pytest.raises(ValueError, match="finite"):
        pop.condition([0, 3], observed[:, :359])
    with pytest.raises(ValueError, match="Too few"):
        T.fit(data, data.rider == 1)
    with pytest.raises(ValueError, match="Unidentified"):
        T.fit(data, data.setting == 1)


def test_unequal_reference_counts_do_not_reweight_people():
    errors = [
        (0, 1, np.ones((3, 5))),
        (0, 2, 3 * np.ones((1, 5))),
        (2, 1, 6 * np.ones((4, 5))),
    ]
    summary = T.summarize(errors)
    assert (
        summary["choices"] == 8 and summary["targets"] == 3 and summary["people"] == 2
    )
    assert all(v == 4 for v in summary["mae"].values())
    data = sample()
    stats = T.evaluate(data)
    assert stats["one"]["choices"] == 7 * 9 * 8
    assert stats["two"]["choices"] == 7 * 9 * 28
    assert stats["center"]["choices"] == 7 * 8
    assert stats["one"]["mae"]["adaptive"] < stats["one"]["mae"]["population"]


def test_replicates_earlier_center_observation_in_export():
    results = json.loads(T.RESULT.read_text())
    original = json.loads(P.RESULT.read_text())
    output = json.loads(
        T.ASSET.read_text().split(".PedalTransferData = ")[1].strip().removesuffix(";")
    )
    assert results["protocol"] == T.PROTOCOL
    assert output["credit"] == results["credit"] == P.CREDIT[0]
    assert set(output["weights"]) == {"prior", "noise", "mean"}
    for k, task in results["tasks"].items():
        assert output["tasks"][k] == {j: v for j, v in task.items() if j != "by_target"}
        assert sum(s["choices"] for s in task["by_target"].values()) == task["choices"]
    ref = original["moments"]["reference"]["mae"]
    center = results["tasks"]["center"]["mae"]
    assert ref["proposed"] == center["population"]
    assert ref["copy"] == center["copy"]
    assert ref["corrected"] == center["carry"]
    r = results["tasks"]["one"]
    assert r["limits"][0] < r["adaptive_minus_carry"] < r["limits"][1]
