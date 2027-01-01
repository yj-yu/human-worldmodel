"""Checks on new publications, common clocks and conditional contrasts."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_tail_test as b


def clock(d):
    return {float(h): v for h, v in d.items()}


@pytest.mark.parametrize("order", [3, 5])
def test_rebuild_external_scores_from_every_group_and_sample(order):
    path = b.OUT if order == 3 else b.OUT.with_name("exposure_tail_test_refined.json")
    snapshot = json.loads(path.read_text())
    assert snapshot["plan"] == b.PLAN and snapshot["order"] == order
    assert set(b.r.PRIMARY).isdisjoint(b.t.STUDIES)
    rows = snapshot["groups"]
    assert set(rows) == set(b.FILES) | {"shared"}
    assert rows["chen_fed"]["later"]["72.0"] == 0.0
    for k, v in rows.items():
        v["early"] = clock(v["early"])
        v["later"] = clock(v["later"])
        if k.startswith("gem"):
            assert 23 in v["early"] and 24 not in v["early"]
            assert 47 in v["later"] and 48 not in v["later"]
        for name, fit in v["fit"].items():
            y = clock(fit["later"]) | clock(fit["earlier"])
            actual = b.evaluate(v, y)
            for score in ["malr", "mlr", "first", "bias", "mae"]:
                assert actual[score] == pytest.approx(fit[score], abs=1e-8)
            v["fit"][name] = actual
    for field in ["early", "later"]:
        for h, value in rows["shared"][field].items():
            assert value == pytest.approx(
                (rows["rif0"][field][h] + rows["prob0"][field][h]) / 2
            )
    result = b.summary(rows)
    assert result["verdict"] == snapshot["verdict"]
    assert result["verdict"]["exchange"]["wins"] == 1
    assert not any(d["passed"] for d in result["verdict"].values())
    assert result["above_zero"]["n"] == 17
    for name in b.METHODS:
        assert result["overall"][name] == pytest.approx(
            snapshot["overall"][name], abs=1e-8
        )
        assert result["above_zero"][name]["factor"] == pytest.approx(
            result["overall"][name]["factor"]
        )
    for subset in ("omit_last", "hour36", "above_zero"):
        a = result[subset]
        assert a["base"]["mae"] < a["exchange"]["mae"]
    for group in b.AGENTS:
        stats = result["contrasts"][group]
        assert stats["hours"] == [36, 47 if group == "gem" else 48]
        for key in ("observed", "malr"):
            assert stats[key] == pytest.approx(
                snapshot["contrasts"][group][key], abs=1e-8
            )
    gem = result["contrasts"]["gem"]
    assert min(gem["observed"]) >= 2.99999 and max(gem["estimates"]["exchange"]) < 1.0


def test_profile_uses_only_first_three_draws_and_valid_weights():
    weights = b.frozen()
    with pytest.raises(ValueError):
        b.banks("fast", {"bad": {"absent": 1.0}}, 1)
    nets = b.banks("fast", weights, 1)
    y = b.predict(nets, weights, 10, [70.0, 95.0, 45.0])
    assert set(y) == set(b.METHODS)
    assert np.all(np.array(list(y["exchange"].values()))[1:] > 0)
    bad = {"x": {b.a.code(b.a.BASE): 0.9}}
    with pytest.raises(ValueError):
        b.predict(nets, bad, 10, [70.0, 95.0, 45.0])
    with pytest.raises(ValueError):
        b.predict(nets, weights, 10, [70.0, 95.0, 45.0, 8.0])
    with pytest.raises(ValueError):
        b.evaluate({"early": {6: 20.0, 12: 5.0}, "later": {36: 0.0}}, y["exchange"])
