"""Prevent accidental access to outcome data in the baseline forecast."""

import hashlib
import json
from copy import deepcopy

import numpy as np
import pytest

from human_worldmodel.trials import generator as g
from tools.evidence import cohort_baselines as b
from tools.evidence import cohort_forecast as f
from tools.evidence import cohort_validation as v


def locked():
    assert (
        hashlib.sha256(f.OUT.read_bytes()).hexdigest()
        == "a26a0989de8baa780a7bc2f829cb3ce2010cfe14736133f1d198c07a35fc86f9"
    )
    return json.loads(f.OUT.read_bytes())


def test_guarded_fields(monkeypatch):
    d = locked()

    class Guard:
        def __init__(self, k):
            self.k = k

        def __getitem__(self, key):
            assert key == "baselineCharacteristicsModule"
            return self.k

    def measure(k, i, title, unit, category=None):
        rec = d["baseline"][k]
        targets = rec["targets"]
        if i == 0:
            return targets["age"]
        if i == 1:
            n = round(targets["female"] * rec["n"])
            return float(n if category == "Female" else rec["n"] - n)
        matches = [t for t, desc in b.ADDITIONAL[k].items() if desc == (i, title, unit)]
        assert len(matches) == 1
        return targets[matches[0]]

    monkeypatch.setattr(b, "record", lambda folder, k: Guard(k))
    monkeypatch.setattr(b, "measure", measure)
    assert b.extract(None) == d["baseline"]
    altered = deepcopy(d["baseline"])
    altered[b.PRIMARY[0]]["targets"]["observed"] = 0.5
    with pytest.raises(ValueError, match="input field"):
        f.forecast(altered)


def test_diagnostics_and_balancing():
    d = locked()
    assert not set(b.STUDIES) & set(b.BARON)
    assert tuple(d["fixed"]) == b.PRIMARY
    assert sum(len(q["arms"]) for k, q in d["studies"].items() if k != b.STEP) == 17
    for k, study in d["studies"].items():
        assert study["balance"]["effective"] > 9000
        assert study["balance"]["max_gap"] < 1.0e-7
        for key, val in d["baseline"][k]["targets"].items():
            assert study["balance"]["means"][key] == pytest.approx(val)
        for item in study["arms"].values():
            assert set(item["predicted"]) == set(f.LABELS)
            assert item["sample"]["delta_a1c"]["mean"] == item["predicted"]["matched"]
            assert abs(item["replication"] - item["predicted"]["matched"]) < 0.008
            assert ("group_sensitivity" in item) == (k == b.STEP)
    sample = g.generate(3000)
    k = b.STEP
    mask = f.eligible(sample, k)
    targets = d["baseline"][k]["targets"]
    w = f.match(sample, mask, targets)
    assert np.isclose(w.sum(), 1) and np.all(w[mask] > 0) and np.all(w[~mask] == 0)
    for name, val in targets.items():
        assert w @ sample[name] == pytest.approx(val, abs=1.0e-8)
    with pytest.raises(ValueError, match="support"):
        f.match(sample, mask, {"age": 80})


def test_archived_survey_errors():
    d = v.load()
    assert d["n"] == 383 and d["fasting"] == 201
    assert d["scores"]["joint"]["correlation"] == pytest.approx(0.0560482)
    assert d["scores"]["joint"]["group"] < d["scores"]["pooled"]["group"]
    assert d["scores"]["joint"]["age"] > d["scores"]["pooled"]["age"]
    assert set(d["blocks"]["fast"]["groups"]) == {
        "F",
        "M",
        "45-64",
        "65-79",
        "white",
        "hispanic",
    }
    assert sum(len(r["correlations"]) for r in d["blocks"].values()) == 21
    assert all(
        gp["n"] >= 30 for r in d["blocks"].values() for gp in r["groups"].values()
    )
    assert "SEQN" not in v.OUT.read_text()
