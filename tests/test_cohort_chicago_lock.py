"""Keep the forecast file and its time boundary stable."""

import hashlib
import json

import pytest

from tools.evidence import cohort_chicago as audit
from tools.evidence import cohort_chicago_score as scoring


def test_interim_lock_excludes_final_month():
    plan = json.loads(audit.PLAN.read_bytes())
    lock = json.loads(audit.LOCK.read_bytes())
    assert lock["plan_sha256"] == hashlib.sha256(audit.PLAN.read_bytes()).hexdigest()
    assert lock["through_month"] == 18
    assert lock["training_periods"] == 174 and lock["forecast_periods"] == 172
    assert list(lock["forecasts"]) == list(audit.metrics.SCORED)
    for k, v in lock["illustration_only"].items():
        assert len(v) == len(plan["models"][k])
    assert lock["forecasts"]["update"] == {"mean": 8.4490835, "sd": 1.2275997}


def test_final_month_is_not_requested_on_an_invalid_lock(monkeypatch):
    def fail(*args, **kwargs):
        raise ValueError("Mismatch")

    def reached(*args, **kwargs):
        pytest.fail("Read after failure")

    monkeypatch.setattr(audit, "run", fail)
    monkeypatch.setattr(scoring.src, "read", reached)
    with pytest.raises(ValueError, match="Mismatch"):
        scoring.score(None, None)
