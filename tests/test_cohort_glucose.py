"""Paired glucose error attribution and deliberately post hoc examples."""

import json
from copy import deepcopy

import numpy as np
import pytest

from tools.evidence import cohort_cases as c
from tools.evidence import cohort_glucose as a


def test_fasting_scores_and_exact_signed_terms():
    data = a.score(a.read(None))
    assert data == json.loads(a.OUT.read_bytes())
    assert len(data["rows"]) == 6 and sum(map(len, data["rows"].values())) == 11
    assert data["summary"]["model"]["mae"] == pytest.approx(5.9634, abs=0.0001)
    assert data["summary"]["hba1c"]["mae"] > data["summary"]["remaining"]["mae"]
    assert data["summary"]["hba1c"]["rmse"] < data["summary"]["remaining"]["rmse"]
    for items in data["rows"].values():
        for x in items.values():
            d = x["errors"]
            assert d["hba1c"] == pytest.approx(
                d["glucose_term"] + d["remaining"], abs=2.0e-8
            )
    assert data["rows"]["NCT03351478"]["25"]["observed_mg_dl"] == pytest.approx(
        -1.1 * 18.0156
    )
    fields = deepcopy(data["observations"])
    fields["NCT03351478"]["unit"] = "mg/dL"
    with pytest.raises(ValueError, match="Unit"):
        a.score(fields)


def test_additional_baseline_fields_leave_large_error():
    report = json.loads(c.OUT.read_bytes())
    data = report["extracted"]
    actual = c.compute(data)
    for mode, row in report["replay"].items():
        for label, v in row.items():
            np.testing.assert_allclose(actual["replay"][mode][label], v, atol=1.0e-6)
    assert actual["replay"]["expanded"]["error"] > 0.38
    assert actual["replay"]["original"]["remaining"] == pytest.approx(
        0.1075, abs=0.0001
    )
    assert actual["contrasts"]["10"]["ppg"] == pytest.approx(-56.32)
    assert actual["contrasts"]["10"]["fpg"] == pytest.approx(-20.05)
