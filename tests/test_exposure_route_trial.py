"""The held-out parent estimates must be reproducible without new endpoint inputs."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_route_trial as t

p = t.p
s = t.src


def test_96_hours_requires_explicit_extension_and_agrees_with_independent_solver():
    for _, ref, _ in p.model.w.prior("fast", 1):
        for egfr in (20.8, 75.0, 108.0):
            path = p.kidney.variant(ref, egfr, "power")
            with pytest.raises(ValueError):
                p.model.solve(path, (0.0, 96.0), 1)
            with pytest.raises(ValueError):
                p.model.solve(path, (0.0, 96.01), 1, limit=96)
            a = p.model.solve(path, (0.0, 24.0, 72.0, 96.0), 1, (1,), limit=96)[0][0]
            assert np.all(np.diff(a[:, p.model.URINE]) > 0)
            assert a[-1, p.model.URINE] <= path.disposition()["urine"] + 1e-10
            np.testing.assert_allclose(
                a[-1], p.model.regional.matrix(path, 96.0)[0], atol=1e-9
            )
            z = p.balance(path, a[0], a[-1])
            assert z["urinary"] == pytest.approx(a[-1, p.model.URINE])
    with pytest.raises(ValueError):
        p.design(5, "fixed", t.CLOCK, order=1)


def test_future_labels_have_no_role_in_estimation():
    row = {
        "study": s.KIDNEY,
        "plasma": {1: 220.0, 2: 230.0, 6: 171.0, 8: 150.0, 24: 78.0},
        "urine": {4: 2.0, 12: 3.0, 24: 4.0, 96: 5.0},
        "egfr": 46.0,
        "mg": 50,
        "through": 96,
    }
    for key in t.MODES:
        test = t.fit(row, key, order=1)
        future = dict(
            row, plasma={**row["plasma"], 24: 54.0}, urine={24: 16.0, 96: 19.0}
        )
        again = t.fit(future, key, order=1)
        for k in ("percent", "rate", "area", "earlier", "interval", "fraction"):
            assert test[k] == again[k]
        assert test["plasma_mae"] != again["plasma_mae"]
        assert 0 < test["percent"] < 100
        assert list(test["earlier"].values()) == sorted(test["earlier"].values())
        if key == "fixed":
            assert test["rate"] == pytest.approx(34.5 * 0.46)
    assert t.fit(row, "varied", hour=4, order=1)["percent"] != test["percent"]
    with pytest.raises(ValueError):
        t.fit(row, "varied", hour=24, order=1)
    with pytest.raises(ValueError):
        t.fit(row, "no-op", order=1)
    with pytest.raises(ValueError):
        s.design(s.KIDNEY, "esrd")


def test_public_groups_are_matched_and_hashed():
    req = list(s.resources())
    assert len(req) == len(set(s.DIGEST)) == 37
    for path, url, key in req:
        assert path.endswith(".tsv") and url.startswith(s.c.BASE)
        assert url.endswith(path) and len(bytes.fromhex(key)) == 32
    for k in s.STRATA:
        assert s.DIGEST[s.s.name(k)] == s.s.HASH[k]
        file, sha = s.c.FILES[k]
        assert s.DIGEST[file] == sha
    assert s.design(s.JP, "severe")[3:5] == (8, 6)
    assert s.design(s.KIDNEY, "mild")[3:5] == (9, 9)
    with pytest.raises(ValueError):
        s.verify_registry(
            {"protocolSection": {"identificationModule": {"nctId": "different"}}}, s.JP
        )


def test_locked_failure_and_increment_checks_are_retained():
    import math

    from tools.evidence import exposure_route_diagnosis as audit

    saved = json.loads(t.OUT.read_text())
    assert saved["protocol"] == s.LOCK and saved["source"] == s.c.COMMIT
    assert not saved["success"]
    x = saved["overall"]
    assert x["linked"]["mae"] == pytest.approx(3.13625, rel=1e-5)
    assert x["varied"]["mae"] == pytest.approx(4.35886, rel=1e-5)
    assert x["varied"]["n"] == 6 and x["varied"]["plasma_count"] == 30
    assert x["varied"]["bias"] == x["varied"]["mae"]
    assert x["varied"]["width"] > 3 * x["linked"]["width"]
    for study in s.PRIMARY:
        rows = saved["profiles"][study]
        imp = [rows[k] for k in s.STRATA[1:]]
        score = t.compose(imp, t.MODES)
        for k, v in score.items():
            assert v == pytest.approx(saved["studies"][study][k], abs=1e-8)
            for row in imp:
                m = row["models"][k]
                assert m["earlier"]["72"] < m["percent"] < m["eventual"]
        assert not saved["increments"][study]
    assert saved["profiles"][s.HEPATIC]["severe"]["decreases"] == [96]
    inc = saved["increments"][s.HEPATIC]["12"]
    assert inc["ratio"]["total"] == inc["ratio"]["increment"]
    assert inc["joint"]["increment"] < inc["varied"]["increment"]
    assert x["varied"]["factor"] == pytest.approx(
        math.sqrt(math.prod(saved["studies"][k]["varied"]["factor"] for k in s.PRIMARY))
    )
    z = audit.analyze(saved)
    assert t.simplify(z) == json.loads(audit.OUT.read_text())
    for k, w in z["terms"].items():
        assert w["total"] == pytest.approx(x[k]["bias"])
        assert w["after96"] < 0
    assert z["terms"]["varied"]["rate"] > 5
    assert z["terms"]["varied"]["area"] < 0
    assert z["alternative72"]["varied"] > z["alternative72"]["linked"]
