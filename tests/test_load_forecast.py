"""Synthetic numerical checks for a timed oral glucose forecast."""

import json

import numpy as np
import pytest

from tools.evidence import load_forecast as job
from tools.evidence import load_forecast_data as data
from tools.evidence import load_forecast_fit as model
from tools.evidence import load_forecast_scores as score
from tools.evidence import load_forecast_verify as second


def toy():
    t = {name: [] for name in data.COLUMNS}
    for i in range(1, 10):
        t["DEMO"].append(
            {
                "SEQN": i,
                "RIDAGEYR": 80 if i == 1 else 20 if i == 8 else 79,
                "RIAGENDR": 1 + (i % 2),
                "SDMVSTRA": 2 if i <= 7 else 1,
                "SDMVPSU": 1 + i % 2,
            }
        )
        t["GLU"].append({"SEQN": i, "LBXGLU": i + 90})
        t["BMX"].append({"SEQN": i, "BMXBMI": 25})
        t["GHB"].append({"SEQN": i, "LBXGH": 5 if i != 7 else np.nan})
        t["OGTT"].append(
            {
                "SEQN": i,
                "LBXGLT": 230,
                "WTSOG2YR": 0 if i == 2 else 1,
                "GTXDRANK": int(i != 3),
                "GTDCODE": int(i == 4),
                "GTDDR2MN": {5: 104, 6: 136, 8: 105, 9: 135}.get(i, 120),
            }
        )
    return t


def test_eligibility_keys_masked_units_and_analyzer():
    t = toy()
    t["GLU"].reverse()
    s, c = data.assemble(t)
    assert c == {
        "demographics": 9,
        "age": 8,
        "weight": 7,
        "completed": 5,
        "timed": 3,
        "eligible": 2,
    }
    assert s.x.tolist() == [[98, 20, 25, 5], [99, 79, 25, 5]]
    assert s.frame.tolist() == [[1, 1], [1, 2], [2, 1], [2, 2]]
    matched = s.bridge()
    np.testing.assert_array_equal(matched.x[:, 1:], s.x[:, 1:])
    np.testing.assert_allclose(matched.x[:, 0], 0.9776 * np.array([98, 99]) + 0.4994)
    np.testing.assert_allclose(matched.y, 0.9776 * 230 + 0.4994)
    np.testing.assert_array_equal(s.y, [230, 230])
    assert s.minute.tolist() == [105, 135]
    assert s.sex.tolist() == [1, 2]
    assert matched.sex is s.sex and matched.weight is s.weight
    t["GHB"].append(t["GHB"][-1])
    with pytest.raises(ValueError, match="duplicated"):
        data.assemble(t)
    t["GHB"][-1] = {"SEQN": 22, "LBXGH": 5}
    with pytest.raises(ValueError, match="Unmatched"):
        data.assemble(t)


def test_zero_psu_contributions_are_retained():
    pytest.importorskip("scipy.stats")
    s, _ = data.assemble(toy())
    z = score.contrast(s, np.array([3.0, -1.0]))
    assert z["df"] == 2
    assert z["delta"] == 1 and z["se"] == 2 and z["better"] == 0.5


def test_partition_and_fail_closed():
    for keys in ["EGH", "I", "EFGI", "H", "EGGI", ""]:
        with pytest.raises(ValueError, match="cycles"):
            job.train({}, keys)
    for weights in [[], [0, 1], [1, -1], [np.inf, 1], [1, np.nan]]:
        with pytest.raises(ValueError):
            model.weights(weights)
    for dim in (2, 5):
        with pytest.raises(ValueError):
            model.design([[90, 24, 25, 5]], dim)
    with pytest.raises(ValueError):
        model.design([[90, 24, 25, np.nan]], 4)
    np.testing.assert_array_equal(
        model.design([[900, 5, 27, np.nan]], 3), [[1, 5, -3, 0]]
    )
    with pytest.raises(ValueError, match="Too few"):
        score.compare({}, np.zeros((29, 3)), np.zeros(29), np.ones(29))


@pytest.mark.parametrize("size", [15, 111])
def test_smooth_pinball_derivative_including_bias_and_regularization(size):
    rng = np.random.default_rng(173)
    z = np.column_stack([np.ones(13), rng.normal(size=(13, 4))])
    y = rng.normal(size=13)
    w = model.weights(np.arange(1, 14))
    p = rng.normal(size=size) * 0.25
    loss, grad = model.objective(p, z, y, w)
    assert loss > 0 and grad.shape == p.shape
    numerical = []
    for h in np.eye(size) * 1e-6:
        above = model.objective(p + h, z, y, w)[0]
        below = model.objective(p - h, z, y, w)[0]
        numerical.append((above - below) * 5e5)
    np.testing.assert_allclose(grad, numerical, rtol=1e-5, atol=2e-8)


def test_asymmetric_calibration_sorts_hits_first_weight_and_keeps_point():
    # A queue of tied lower scores reaches exactly 80% at 2.
    assert model.quantile([15, 2, 1], [2, 5, 3], 0.8) == 2
    raw, cross = model.predict({"n": 1, "members": [[1, -5, 0, 0, 0, 0]]}, [[100]])
    assert cross.tolist() == [True]
    np.testing.assert_allclose(raw, [[0, 120, 160]])
    q = np.array([[92, 100, 150], [98, 100, 110], [2, 3, 20]], float)
    y = np.array([84, 103, 0.0])
    assert model.multiplier(q, y, [3, 1, 1]) == 2
    new = model.interval(q, 2)
    np.testing.assert_array_equal(new, [[84, 100, 200], [90, 100, 120], [0, 3, 37]])
    with pytest.raises(ValueError):
        model.interval(q, -0.01)
    m = score.interval_stats(np.array([83.0, 120.0, 39.0]), new, np.ones(3) / 3)
    assert m["coverage"] == m["above"] == m["below"] == 1 / 3
    assert m["score"] == pytest.approx((116 + 30 + 37 + 10 + 20) / 3)


def test_scalar_xport_and_six_frozen_models():
    assert second.ibm(bytes.fromhex("4110000000000000")) == 1
    assert second.ibm(bytes.fromhex("c2200000")) == -32
    assert np.isnan(second.ibm(b".\0"))
    assert second.ibm(bytes(8)) == 0
    frozen = json.loads(job.FIT.read_text())
    report = json.loads(job.REPORT.read_text())
    assert frozen["plan"] == report["plan"] == data.PLAN
    assert frozen["cycles"] == list("EFG") and frozen["calibration"] == "H"
    assert frozen["levels"] == [0.1, 0.5, 0.9]
    assert frozen["median"] == 104 and len(frozen["models"]) == 6
    assert report["main"]["n"] == 1585 and report["material"] is False
    assert report["groups"]["outcomeHigh"]["models"]["a1c_net"]["above"] > 0.5
    x = np.array(
        [[100, 50, 27, 5.5], [85, 79, 23, 4.1], [230, 40, 19, 9.5], [45, 20, 68, 4.1]]
    )
    for k, m in frozen["models"].items():
        assert len(m["members"]) == (3 if k.endswith("_net") else 1)
        v = model.predict(m, x)[0]
        np.testing.assert_allclose(
            v, [second.replay(m, row) for row in x], rtol=0, atol=1e-10
        )
        summary = report["main"]["models"][k]
        assert summary["before"]["score"] < summary["score"]
        assert summary["before"]["width"] < summary["width"]
