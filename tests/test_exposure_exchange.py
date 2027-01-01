"""Residual separation and flux invariants in the reversible-store test."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_exchange as e


def test_exchange_matrix_preserves_donors_and_ratio():
    arc = e.h.d.pinned()
    v = np.array([1.23, 1.14, 0.91, 0.8])
    base = e.rates(arc, v)
    altered = e.rates(arc, np.r_[v, 1.8])
    diff = altered - base
    i, j = e.LINK
    np.testing.assert_allclose(diff.sum(axis=1), 0, atol=1.0e-10)
    assert np.count_nonzero(diff) == 4
    assert altered[i, j] / altered[j, i] == pytest.approx(base[i, j] / base[j, i])
    assert altered[i, j] / base[i, j] == pytest.approx(1.8)
    for op in (base, altered):
        x = e.h.states(op, 25, [0.0, 2.0, 6.0, 24.0, 48.0])
        np.testing.assert_allclose(x.sum(axis=1), 25)
    before = e.d.u.integrated(base, 1.0)
    after = e.d.u.integrated(altered, 1.0)
    assert after["steady"]["area"] == pytest.approx(before["steady"]["area"])
    assert after["first"]["area"] != pytest.approx(before["first"]["area"])
    for bad in ([], [*v, 0], [*v, np.nan], [*v, 4]):
        with pytest.raises(ValueError):
            e.rates(arc, bad)
    with pytest.raises(ValueError):
        e.Project(arc, 25, {1.0: 10.0, 2.0: 11.0, 6.0: 8.0, 24.0: 4.0})


def test_scores_reconstruct_without_refitting():
    result = e.generate()
    stored = json.loads(e.OUT.read_bytes())
    q = result["groups"]["control"]
    z = q["scores"]
    for name in e.NAMES:
        assert q["decision"][name] == {"day": False, "late": True, "urine": False}
        for k, case in result["paths"].items():
            np.testing.assert_allclose(
                case[name]["plasma"], stored["paths"][k][name]["plasma"], rtol=1.0e-7
            )
            if k in e.h.CONTROL:
                assert case[name]["urine"] > 0
            else:
                assert case[name]["urine"] is None
    # Retain the failure even though rounding a printed table can hide it.
    excess = z["day"]["F"]["normalized"] - z["day"]["D"]["normalized"]
    assert 0.001 < excess < 0.00102
    assert z["late"]["empirical"]["mae"] < z["late"]["F"]["mae"] < z["late"]["E"]["mae"]
    assert z["urine"]["constant"]["mae"] < z["urine"]["E"]["mae"]
    assert result["far"]["liver0"][0]["hour"] == 96


def test_refit_and_verification():
    pytest.importorskip("scipy")
    row = e.h.cohort()["jiang_test"]
    model = e.Project(e.h.d.pinned(), row["mg"], e.a.draws(row, e.a.SCHEDULES["D"]))
    fitted = {k: model.fit(k) for k in e.NAMES}
    fresh = e.forecast(model, fitted, row["hours"], row["through"], True)
    data = json.loads(e.OUT.read_bytes())["paths"]["jiang_test"]
    for k in e.NAMES:
        np.testing.assert_allclose(
            fresh[k]["plasma"], data[k]["plasma"], rtol=1.0e-4, atol=1.0e-5
        )
