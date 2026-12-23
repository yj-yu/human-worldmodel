"""Decision-level evaluation for simulated household transitions."""

from __future__ import annotations

import json

import pytest

np = pytest.importorskip("numpy")
torch = pytest.importorskip("torch")
from tools.evidence import home_forecast as study


def test_reference_and_three_non_wait_invites_use_original_tie_order():
    proposed = np.array(
        [[1, 1, 1, 1, 1, -10], [0, 4, 3, 2, 1, -10], [3, 2, 1, 0, -10, -10]], float
    )
    truth = np.array(
        [[2, 1, 1, 1, 0, -50], [0, 0, 2, 3, 4, -50], [2, 1, 2, 0, -50, -50]], float
    )
    mask = np.array([[1, 1, 1, 1, 1, 0], [1, 1, 1, 1, 1, 0], [1, 1, 1, 1, 0, 0]], bool)
    r = study.choices(proposed, truth, mask)
    assert r["checks"].tolist() == [4, 4, 4]
    assert r["direct_hit"].tolist() == [False, True, True]
    assert r["regret"].tolist() == [1, 0, 0]
    assert r["hit"].tolist() == [False, True, True]
    assert r["direct_regret"].tolist() == [2, 0, 0]
    mask[0, 0] = False
    with pytest.raises(ValueError, match="decision"):
        study.choices(proposed, truth, mask)


def test_learned_inputs_ignore_goals_costs_and_candidate_endpoints():
    rand = np.random.default_rng(453)
    shape = (2, 4)
    x = rand.normal(size=(*shape, study.N_ACTION))
    x[:, 0] = 0
    d = study.Decisions(
        rand.normal(size=(2, 7)),
        rand.normal(size=(2, study.N_CONTEXT)),
        rand.normal(size=(2, 9, study.N_HISTORY)),
        x,
        rand.normal(size=(*shape, 7)),
        rand.normal(size=(2, 5)),
        rand.normal(size=shape),
        np.ones(shape, bool),
        rand.normal(size=shape),
        {},
    )
    models = json.loads((study.HERE / "home_forecast_fit.json").read_bytes())["models"]
    first = {k: study.predict(d, k, models) for k in study.MODELS}
    d.goal[:] = np.nan
    d.target[:, 1:] = np.nan
    d.exact_cost[:] = np.nan
    d.fixed[:] = np.nan
    for k, q in first.items():
        other = study.predict(d, k, models)
        np.testing.assert_array_equal(other, q)
        if k.endswith("_rest"):
            np.testing.assert_array_equal(q[:, 0], d.rest)
    d.target[:, 0] = np.nan
    for k in ["ridge", "snapshot", "gru"]:
        np.testing.assert_array_equal(study.predict(d, k, models), first[k])


def test_zero_and_permuted_actions_have_the_same_anchor():
    model = study.Network("gru_rest")
    with torch.no_grad():
        base = torch.randn(3, study.N_HISTORY + study.N_CONTEXT + len(study.KEYS))
        past = torch.randn(3, 9, study.N_HISTORY)
        choices = torch.randn(3, 4, study.N_ACTION)
        choices[:, 2] = 0
        out = model(base, past, choices)
        torch.testing.assert_close(
            out[:, 2], torch.zeros_like(out[:, 2]), atol=1e-6, rtol=0
        )
        idx = [1, 2, 0, 3]
        torch.testing.assert_close(model(base, past, choices[:, idx]), out[:, idx])


def test_release_rule_checks_each_dimension():
    m = {"agreement": 0.97, "mean_regret": 0.01}
    r = {"summary": {"gru_rest": m}, "solves": {"reduction": 0.5}}
    assert study.passes(r)
    for k, v in [("agreement", 0.96999), ("mean_regret", 0.01001)]:
        assert not study.passes(dict(r, summary={"gru_rest": dict(m, **{k: v})}))
    assert not study.passes(dict(r, solves={"reduction": 0.49999}))
