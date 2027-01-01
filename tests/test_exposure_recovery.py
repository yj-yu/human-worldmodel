"""Recovery is measured over the last day, including after five events."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_recovery as r


def frozen():
    return json.loads(r.OUT.read_text())


def test_replay_uses_only_plasma_before_the_forecast():
    data = frozen()
    assert data["lock"] == r.LOCK and data["curation"] == r.src.c.COMMIT
    assert len(r.src.FILES) == 18
    for item in data["cases"].values():
        mg, events = item["mg"], item["repeats"]
        n = r.support(events)
        initial = dict(zip((1, 2, 4, 6), item["plasma"]["inputs"], strict=True))
        out = r.forecast(n, mg, initial)
        a = r.position(item["plasma"]["time"], n.clock)
        u = r.position(item["urine"]["time"], n.clock)
        for m, v in out["plasma"].items():
            np.testing.assert_allclose(v[a], item["plasma"]["methods"][m], rtol=1.0e-7)
        np.testing.assert_allclose(
            out["range"]["parent24"], item["urine"]["range"], rtol=1.0e-7
        )
        for m, v in out["urine"].items():
            assert v[0] == 0 and v[-1] < 100 and np.min(np.diff(v)) >= 0
            np.testing.assert_allclose(v[u], item["urine"]["methods"][m], rtol=1.0e-7)
            assert v[-1] == pytest.approx(item["urine"]["at24"][m])
        if events == 5:
            assert n.weights @ n.parent[:, 0] > 0.7
            assert out["urine"]["prior"][-1] == pytest.approx(
                100 * (n.weights @ (n.parent[:, -1] - n.parent[:, 0]))
            )
        changed = r.forecast(n, mg, initial | {4: initial[4] * 2})
        assert not np.allclose(changed["plasma"]["early"], out["plasma"]["early"])
        np.testing.assert_array_equal(changed["urine"]["entry"], out["urine"]["entry"])
        np.testing.assert_array_equal(
            changed["plasma"]["entry"], out["plasma"]["entry"]
        )
        with pytest.raises(ValueError):
            r.forecast(n, mg, initial | {24: 1})


def test_plasma_and_urine_can_disagree_and_a_meal_reverses_the_decision():
    data = frozen()
    assert data["main"]["criteria"] == {"plasma": "failed", "urine": "passed"}
    assert data["meal_sensitivity"]["criteria"]["urine"] == "failed"
    assert data["omit_seman"]["criteria"]["urine"] == "passed"
    assert data["flag"]["144"] > 28
    main = data["main"]
    assert main["plasma"]["n"] == 35 and main["plasma"]["inside"] == 30
    assert main["urine"]["n"] == 6 and main["urine"]["inside"] == 1
    assert len(main["plasma"]["trials"]) == 5 and len(main["urine"]["trials"]) == 4
    assert main["plasma"]["mean"]["entry"]["normalized"] == pytest.approx(
        0.010921, abs=1.0e-6
    )
    assert main["plasma"]["mean"]["scale"]["normalized"] == pytest.approx(
        0.007461, abs=1.0e-6
    )
    assert main["urine"]["mean"]["entry"]["mae"] == pytest.approx(3.047171, abs=1.0e-6)
    for v in main["urine"]["trials"].values():
        assert v["entry"]["mae"] == pytest.approx(v["entry"]["bias"])
    assert not data["cases"]["pio"]["urine"]["observed"]
    assert data["fda_sensitivity"]["n"] == 7
    assert not set(data["cases"]) - set(r.src.ARMS)
    assert (
        r.criteria(main["plasma"], {"trials": {}, "mean": main["urine"]["mean"]})[
            "urine"
        ]
        == "inconclusive"
    )


def test_aggregate_unit_conversion_requires_the_correct_substance(monkeypatch):
    g = r.src.ARMS["brand"]
    row = {
        "study": g.name,
        "group": g.group,
        "intervention": g.intervention,
        "count": "16",
        "substance": "empagliflozin",
        "time_unit": "hr",
        "measurement_type": "cumulative amount",
        "mean_unit": "mole",
        "value_unit": "mg",
        "tissue": "urine",
        "time": "24",
        "mean": "2.0e-5",
    }
    monkeypatch.setattr(r.src, "fields", lambda *_: [row])
    assert r.src.read(None, g, "x", "cumulative amount")[24.0] == pytest.approx(18.0364)
    row.update(mean_unit="µmole", mean="20.0")
    assert r.src.read(None, g, "x", "cumulative amount")[24.0] == pytest.approx(18.0364)
    row["substance"] = "C14-empagliflozin"
    with pytest.raises(ValueError):
        r.src.read(None, g, "x", "cumulative amount")
