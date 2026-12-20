"""No raw observations required. Regression, timing, masking and audit checks."""

import json
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parents[1] / "tools" / "evidence"


def test_aggregates_share_targets_and_person_splits():
    saved = json.loads((HERE / "proposal_results.json").read_text())
    prior = json.loads((HERE / "replay_results.json").read_text())
    assert saved["protocol"].startswith("4625ff6")
    assert saved["minutes"] == [30, 60, 120] and saved["penalty"] == 4
    for site, n in [("brno", 56), ("duke", 15)]:
        actual = saved[site]
        assert actual["weights"] == prior[site]["weights"]
        assert actual["selected_people"] == n
        common = {}
        assert set(actual["policies"]) == {"repeat", "hindsight", "alternating"}
        for policy, values in actual["policies"].items():
            assert values["people"] <= n
            assert 0 < values["issued"] < prior[site]["immediate"]["counts"]["issued"]
            previous = 0
            for h in saved["minutes"]:
                groups = values["by_horizon"][str(h)]
                all_rows = groups["all"]
                selected = groups["affected"]
                assert all_rows["issued"] == values["issued"]
                assert previous <= selected["issued"] <= all_rows["issued"]
                previous = selected["issued"]
                assert (
                    common.setdefault(h, all_rows["joint"]["mean"]["history"])
                    == all_rows["joint"]["mean"]["history"]
                )
                for g in [all_rows, selected]:
                    for k in ["glucose", "pulse"]:
                        channel = g[k]
                        assert channel["scored"] <= channel["observed"] <= g["issued"]
                        assert g["people"] <= channel["people_with_target"] <= n
                        if g["people"] >= 5 and g is selected:
                            assert 0 <= channel["mean_weight"] <= 1
                    if g["people"] < 5:
                        assert "joint" not in g
                        continue
                    for key in ("glucose", "pulse", "joint"):
                        means = g[key]["mean"]
                        for pair, stats in g[key]["paired"].items():
                            m, b = pair.split("-")
                            assert stats["delta"] == pytest.approx(
                                means[m] - means[b], abs=2e-6
                            )
                            assert 0 <= stats["lower"] <= g["people"]
                            assert stats["bounds"][0] <= stats["bounds"][1]
                    for method, score in g["joint"]["mean"].items():
                        assert score == pytest.approx(
                            (
                                g["glucose"]["mean"][method] / 20
                                + g["pulse"]["mean"][method] / 15
                            )
                            / 2,
                            abs=2e-6,
                        )
            if policy == "repeat":
                outcome = values["by_horizon"]["60"]["all"]["joint"]["paired"]
                assert outcome["weighted-literal"]["bounds"][1] < 0
                assert outcome["weighted-history"]["bounds"][0] > 0


@pytest.fixture
def proposal():
    np = pytest.importorskip("numpy")
    pytest.importorskip("pandas")
    from tools.evidence import rollout_proposals as p

    return p, np


def test_learn_from_arrival_not_issuance(proposal):
    p, np = proposal
    rng = np.random.default_rng(82)
    origins = np.array([0, 6, 12, 30, 36, 42, 58, 61, 67, 78, 180, 300])
    x = rng.normal(size=(len(origins), 24, 2))
    residual = rng.normal(size=x.shape) * 3
    residual[2:6, :, 0] = np.nan
    weights = p.fit(origins, x, residual)
    assert not weights[0].any()
    for n, t in enumerate(origins):
        for j in range(24):
            for k in [0, 1]:
                y = residual[:, j, k]
                keep = (origins + j + 1 <= t) & np.isfinite(y)
                v = x[keep, j, k]
                expected = np.clip(v @ np.clip(y[keep], -2, 2) / (4 + v @ v), 0, 1)
                assert weights[n, j, k] == pytest.approx(expected)
    with pytest.raises(ValueError):
        p.fit(origins[::-1], x, residual)


def test_positive_diary_masks_and_local_day(proposal):
    p, np = proposal
    log = np.zeros((601, 16))
    log[:, 12:] = 1
    log[3, 2:6] = [1, 2, 1, 1]
    log[5, 6] = 0.4
    log[6, 11] = 0.8
    log[7, 2:6] = [1, 3, 1, 1]
    log[7, 13] = 0
    log[289, 9] = 0.9
    t = np.array([288, 576, 601])
    a = p.propose(log, t, "repeat")
    assert a.shape == (3, 24, 16)
    assert not a[0, :3].any()
    assert a[0, 3, 2:].tolist() == [1, 2, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0]
    assert a[0, 5, 14] == 1 and a[0, 5, 6] == 0.4 and a[0, 5, 15] == 0
    assert a[0, 6, 15] == 1 and a[0, 6, 14] == 0
    assert not a[0, 7, 3:6].any() and a[0, 7, 12] == 1
    b = p.propose(log, t, "hindsight")
    assert b[0, 1, 9] == 0.9 and not b[2].any()
    c = p.propose(log, t, "alternating")
    np.testing.assert_array_equal(c[0], b[0])
    np.testing.assert_array_equal(c[1:], a[1:])
    with pytest.raises(ValueError):
        p.propose(log, np.array([287]), "repeat")
    with pytest.raises(ValueError):
        p.propose(log, t, "invalid")


def test_repeat_prediction_survives_truncation(proposal):
    p, np = proposal
    r = p.replay
    net, _ = r.train.restore(json.loads(r.train.FIT.read_text()))
    log = np.zeros((801, 16), dtype=np.float32)
    log[:, 12:] = 1
    log[7::29, 6] = 1
    log[15::31, 2:4] = [1, 0.6]
    series = np.column_stack(
        [
            110 + 30 * np.sin(np.arange(len(log)) / 7),
            72 + 18 * np.cos(np.arange(len(log)) / 12),
        ]
    )
    series[416:419, 1] = np.nan
    session = r.Session(1, 4, series, log)
    out = p.paths(session, net)["repeat"]
    assert out.origins[0] >= session.start + 288
    assert np.isnan(out.final[-1]).any()
    assert np.all(out.literal[~out.affected] == out.history[~out.affected])
    assert np.any(out.literal != out.history)
    assert not out.weight[0].any()
    short = r.Session(1, 4, series[:520], log[:520])
    old = p.paths(short, net)["repeat"]
    for key in ("origins", "affected", "history", "literal", "weight", "weighted"):
        np.testing.assert_allclose(
            getattr(old, key), getattr(out, key)[: len(old.origins)], atol=1e-5, rtol=0
        )
    # Only the part of yesterday's diary actually used can move a prediction.
    altered = log.copy()
    altered[288:] = 0
    change = p.paths(r.Session(1, 4, series, altered), net)["repeat"]
    earlier = out.origins <= session.start + 2 * 288 - 24
    np.testing.assert_array_equal(out.weighted[earlier], change.weighted[earlier])
    suppression = p.summarize([out])["by_horizon"]["60"]["all"]
    assert "joint" not in suppression and "mean" not in suppression["pulse"]


def test_browser_proposals_without_network():
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_proposals.cjs"))],
        check=True,
        timeout=45,
    )


def test_plan_ledger_versions_and_atomic_changes():
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_plan_ledger.cjs"))],
        check=True,
        timeout=45,
    )
