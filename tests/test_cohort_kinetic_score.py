"""Audit numerical summaries without clinical rows in the checkout."""

import json
from hashlib import sha256

import numpy as np
import pytest

from tools.evidence import cohort_kinetic_cases as probes
from tools.evidence import cohort_kinetic_lock as lock
from tools.evidence import cohort_kinetic_plan as plan
from tools.evidence import cohort_kinetic_score as scoring


def test_scored_endpoints_match_the_aggregate_forecasts():
    d = json.loads(scoring.FILE.read_bytes())
    a = json.loads(lock.FILE.read_bytes())
    assert d["forecast_sha256"] == sha256(lock.FILE.read_bytes()).hexdigest()
    assert d["credit"] == plan.CREDIT and d["reuse"].endswith("by-sa/4.0/")
    for test in ["primary", "ten_dose_sensitivity"]:
        p = d[test]
        assert p["n"] == 6 and p["targets"] == 24
        assert set(a["aggregate_predictions"]) == set(p["summary"])
        for k, row in p["summary"].items():
            assert row["mae"] == pytest.approx(np.mean(row["mae_by_time"]), abs=1.1e-7)
            assert abs(row["bias"]) <= row["mae"] + 1e-7 <= row["rmse"] + 2e-7
            if test == "primary":
                pred = a["aggregate_predictions"][k]
                expected = np.mean(np.array(pred["mean_ng_ml"]) - p["mean_observed"])
                assert row["bias"] == pytest.approx(expected, abs=1.6e-7)
                if "inside" in row:
                    assert row["mean_width"] == pred["mean_width"]
            if k == "all_five":
                continue
            change = p["differences"]["all_five-" + k]
            assert change["mean"] == pytest.approx(
                p["summary"]["all_five"]["mae"] - row["mae"], abs=1.6e-7
            )
            assert change["drop_one"][0] <= change["mean"] <= change["drop_one"][1]
            assert change["better"] + change["worse"] <= 6
        for k, r in p["linkage"].items():
            assert r["permutations"] == 720
            assert r["min"] <= r["actual"] <= r["max"]
            assert r["actual"] == p["summary"][k]["mae"]
            assert r["excess"] == pytest.approx(r["mean"] - r["actual"], abs=1.5e-7)
    p = d["primary"]
    assert p["summary"]["all_five"]["inside"] == 7
    assert p["summary"]["prior"]["inside"] == 17
    assert p["differences"]["all_five-prior"]["better"] == 5
    assert p["differences"]["all_five-scale"]["worse"] == 5
    assert p["linkage"]["scale"]["no_higher"] == 3
    assert p["linkage"]["all_five"]["no_higher"] == 60


def test_cannot_score_before_verifying_stage_one(monkeypatch):
    received = []
    monkeypatch.setattr(scoring.source, "read", lambda *args, **kw: received.append(kw))
    monkeypatch.setattr(lock, "forecasts", lambda *args: {})
    with pytest.raises(ValueError, match="before scoring"):
        scoring.read(None)
    assert not received


def test_aggregate_decomposition_matches_closed_form_interactions():
    values = []
    for i in probes.MASKS:
        values.append(
            7.0 + (3 if i & 1 else 0) - (1 if i & 2 else 0) + (4 if i & 6 == 6 else 0)
        )
    assert probes.explain(values) == pytest.approx([3.0, 1.0, 2.0, 0.0, 0.0])
    r = np.random.default_rng(704)
    bank = r.uniform(3, 40, (80, 9))
    x = bank[:6, :5] + 1.4
    z = bank[:6, 5:] - 2
    result = probes.subsets(bank, x, z, probes.methods.predict(bank, x))
    assert len(result["by_mask"]) == 32
    assert result["by_mask"]["31"]["hours"] == [0, 0.5, 1.0, 1.5, 2.0]
    assert result["by_mask"]["30"]["hours"] == [0.5, 1.0, 1.5, 2.0]


def test_diagnostic_on_all_subsets_never_changes_original_forecast():
    r = json.loads(probes.FILE.read_bytes())
    z = json.loads(scoring.FILE.read_bytes())
    assert (
        r["status"] == "posthoc"
        and r["score_sha256"] == sha256(scoring.FILE.read_bytes()).hexdigest()
    )
    d = r["observations"]
    rows = d["by_mask"]
    for name, idx in {"prior": [], **plan.RULES}.items():
        item = rows[str(sum(2**j for j in idx))]
        assert item["hours"] == [j / 2 for j in idx]
        assert item["mae"] == z["primary"]["summary"][name]["mae"]
    effects = d["mean_marginal_mae"]
    np.testing.assert_allclose(
        effects, probes.explain([rows[str(k)]["mae"] for k in range(32)]), atol=1.2e-7
    )
    assert sum(effects) == pytest.approx(
        z["primary"]["differences"]["all_five-prior"]["mean"], abs=4e-7
    )
    assert all(rows[str(j + 1)]["mae"] > rows[str(j)]["mae"] for j in range(0, 32, 2))
    assert d["include_predose"]["higher_n"] == 24
    assert d["include_predose"]["higher_than_observed_n"] == 20
    assert d["predose_ratio"]["above_p90"] == 4
    for sim in r["synthetic"].values():
        assert sim["predose_minus_omit"] < 0
        assert sim["mae"]["all_five"] < sim["mae"]["scale"]
    assert z["primary"]["differences"]["all_five-scale"]["mean"] > 0


def test_independent_generated_trajectories_and_shortened_last_interval():
    pytest.importorskip("scipy")
    n = 12
    y = probes.simulated(n, 102)
    expected = plan.bank(n, 102)
    noise = np.random.default_rng(104).normal(size=(n, 9))
    np.testing.assert_allclose(
        y[:, 0], expected + noise * np.hypot(0.207 * expected, 0.465)
    )
    assert np.median(y[:, 1, 0]) > np.median(y[:, 0, 0])
    outcome = probes.stress(plan.bank(32, 117), y)
    assert set(outcome) == {"matched", "short_gap"}
