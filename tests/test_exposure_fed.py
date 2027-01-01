"""Keep the primary fed result distinct from alternative clocks and transfers."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_fed_audit as audit
from tools.evidence import exposure_fed_inputs as f
from tools.evidence import exposure_fed_test as t

DATA = json.loads(t.OUT.read_text())
CHECK = json.loads(audit.OUT.read_text())


def test_registration_and_rules_are_stable():
    assert len(list(f.resources())) == 5
    assert len({sha for _, _, sha in f.resources() if len(sha) == 64}) == 5
    for k, nda in (("tablet", "204629"), ("fixed", "206111")):
        a = f.read_figure(nda)
        base = DATA["profiles"][k]["rows"]["4"]["release"]
        np.testing.assert_allclose([a[h] for h in t.d.W.CLOCK], base["history"])
        np.testing.assert_allclose([a[h] for h in base["time"]], base["observed"])
        shifted = f.read_figure(nda, [1, -1, 0, 0])
        assert shifted[1] < a[1] and shifted[2] > a[2]
        assert shifted[4] == a[4] and shifted[24] == a[24]
    assert 159 - 0.1 < f.read_figure("204629")[1] < 159.1
    with pytest.raises(ValueError):
        f.read_figure("unknown")
    with pytest.raises(ValueError):
        f.read_figure("204629", [7, 0, 0, 0])


def test_label_a_conditional_success_and_a_two_input_loss():
    assert DATA["source"] == f.c.COMMIT and DATA["lock"] == t.LOCK
    assert DATA["speed"] == 4
    assert set(DATA["profiles"]) == {"tablet", "seman", "macha", "fixed", "chen"}
    assert t.PRIMARY == ("tablet", "seman")
    scores = t.d.combine(DATA["profiles"], t.PRIMARY)
    for cut, results in scores.items():
        for k, r in results.items():
            assert r == pytest.approx(DATA["matched"][cut][k])
    assert DATA["verdict"] == t.judge(scores, len(t.PRIMARY)) == "passed"
    assert t.judge(scores, 1) == "inconclusive"
    assert t.judge({"4": scores["2"]}, 2) == "failed"
    y = scores["4"]["release"]
    assert y["normalized"] == pytest.approx(0.07404728)
    assert y["inside"] == 8 and y["n"] == 11
    assert scores["2"]["release"]["normalized"] > scores["2"]["regional"]["normalized"]
    assert scores["2"]["regional"]["normalized"] < y["normalized"]
    assert y["bias"] == pytest.approx(y["mae"])
    for k in t.PRIMARY:
        item = DATA["profiles"][k]
        for cut, p in item["rows"].items():
            assert min(p["release"]["time"]) > float(cut)
            assert p["release"]["time"] == p["regional"]["time"]
            assert p["release"]["observed"] == p["regional"]["observed"]
            assert p["release"]["error"] < 1.0e-7
            assert max(p["release"]["cumulative_parent"]) < item["mg"]
    assert DATA["reading"]["tablet"]["wins"] == 81
    assert DATA["reading"]["tablet"]["pooled_difference"][1] < 0
    assert DATA["reading"]["fixed"]["wins"] < 81
    assert DATA["fasted_macha"]["4"]["normalized"] < 0.03


def test_full_primary_reconstruction_and_log_decomposition():
    for k in t.PRIMARY:
        a = DATA["profiles"][k]
        r = a["rows"]["4"]["release"]
        y = dict(zip(t.d.W.CLOCK, r["history"], strict=True))
        y.update(zip(r["time"], r["observed"], strict=True))
        model = t.d.model.bank(tuple(y), a["events"], t.SPEED)
        b = audit.decomposition(model, a["mg"], y)
        stored = CHECK["anchor"][k]
        np.testing.assert_allclose(b["estimated"], stored["estimated"], atol=1.0e-7)
        np.testing.assert_allclose(b["total"], b["level"] + b["change"])
        assert b["slope_bias"] > b["level"] > 0
        assert b["observed_fall"] > b["estimated_fall"]
    a = CHECK["sensitivity"]
    assert a["3"]["release"]["mean"] == pytest.approx(DATA["matched"]["4"]["release"])
    assert (
        a["5"]["release"]["mean"]["normalized"]
        < a["5"]["regional"]["mean"]["normalized"]
    )
    assert (
        a["5"]["regional"]["mean"]["normalized"]
        < a["3"]["release"]["mean"]["normalized"]
    )
