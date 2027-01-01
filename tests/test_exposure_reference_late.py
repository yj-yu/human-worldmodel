"""The extended forecast does not need the later test data."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_reference_late as late


def test_freeze_uses_only_two_reference_files(monkeypatch):
    saved = json.loads(late.OUT.read_bytes())
    seen = []

    def standin(folder, case, arm):
        assert arm == "reference"
        seen.append(case)
        return np.array(saved["cases"][case]["reference_raw"])

    monkeypatch.setattr(late, "read", standin)
    result = late.generate("reference only")
    assert seen == list(late.HOURS)
    for k, r in result["cases"].items():
        assert r["closest"] == "alternative"
        assert r["hours"] == list(late.HOURS[k])
        assert (
            r["extra"]["closest"]
            == r["models"]["test"]["starts"]["alternative"]["plasma"]
        )
        for name in late.s.STARTS:
            for method, values in r["starts"][name].items():
                np.testing.assert_allclose(
                    values, saved["cases"][k]["starts"][name][method], atol=2.0e-9
                )
        for method, values in r["extra"].items():
            np.testing.assert_allclose(
                values, saved["cases"][k]["extra"][method], atol=2.0e-9
            )
    base, y = late.inputs()
    with pytest.raises(ValueError, match="Through-day boundary"):
        late.predict(
            {},
            "chen",
            base["cases"]["chen"],
            y["chen"] + [[36.0, 1.0]],
            np.ones(3),
            0.5,
        )


def test_matrices_against_an_independent_exponential():
    pytest.importorskip("scipy")
    late.generate(verify=True)
