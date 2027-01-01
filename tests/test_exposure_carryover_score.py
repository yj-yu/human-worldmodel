"""The score consumes exact frozen bytes and reports all discrepancies."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_carryover_crosscheck as x
from tools.evidence import exposure_carryover_score as s


def test_locked_clocks_and_primary_denominator(tmp_path):
    f = s.locked()
    bad = tmp_path / "not-the-lock"
    bad.write_bytes(s.m.OUT.read_bytes() + b"\n")
    with pytest.raises(ValueError, match="Changed forecasts"):
        s.locked(bad)
    for i in s.Y:
        h, ctrl = s.p.series(i)
        z = f["predictions"][s.p.IDS[i]]
        y = s.measured(i)
        np.testing.assert_allclose(y[np.isin(h, s.m.REVEAL)], z["early"], atol=1.0e-7)
        for measure in (y[1:], np.r_[y[:-1], np.nan]):
            with pytest.raises(ValueError):
                s.metrics(h[: len(measure)], measure, np.ones(len(measure)))
        shift = s.measured(i, (1, 0, -1, 1))
        assert shift[0] < y[0] and (shift[h > 2] < y[h > 2]).all()
        np.testing.assert_array_equal(shift[h == 1], y[h == 1])
        assert shift[h == 2] > y[h == 2]
        row = s.metrics(h, y, np.array(z["plasma"]["trough"]))
        assert row["mae"] / max(y) == pytest.approx(row["normalized"])
        assert row["last"] == pytest.approx(z["plasma"]["trough"][-1] - y[-1])
        assert ctrl[-1] != y[-1]


def test_reading_counts_and_case_losses():
    d = s.analyze()
    s.m.a.same(d, json.loads(s.OUT.read_text()))
    assert [r["n_future"] for r in d["cases"].values()] == [8, 8, 7]
    assert [r["pass"] for r in d["cases"].values()] == [True, True, False]
    assert d["all"]["pass"] and d["other_two"]["pass"]
    assert d["all"]["reading"]["settings"] == 81**3
    assert d["all"]["reading"]["pass"] == 357025
    assert d["other_two"]["reading"]["pass"] == 1614
    assert d["all"]["scores"]["trough"]["mae"] == pytest.approx(6.9821, abs=0.0001)
    assert (
        d["all"]["scores"]["trough"]["factor"]
        > d["all"]["scores"]["reference"]["factor"]
    )
    assert (
        d["other_two"]["scores"]["tight"]["mae"]
        > d["other_two"]["scores"]["trough"]["mae"]
    )
    for r in d["cases"].values():
        assert len(r["differences"]) == 81
        assert r["reading"]["max"][2] < 0
        assert r["scores"]["trough"]["last"] < 0
    assert d["cases"]["10079507"]["fed"]["trough"]["factor"] > 1


def test_spectral_conservation_and_context_checks():
    rows = json.loads(x.OUT.read_text())
    f = s.locked()
    for code, case in f["predictions"].items():
        z = x.profile(x.pinned(), "rif0", case["factors"]["trough"])
        s.m.a.same(z, rows[code]["models"]["trough"]["combined"])
    for k, v in rows.items():
        projected = v["models"]["trough"]["combined"]
        assert abs(projected["auc"] / v["reported"]["auc"] - 1) < 0.04
        assert projected["peak"] < v["reported"]["peak"]
        assert 0 < projected["urine"] < 25
        if k != "10432875":
            w = v["secondary"]
            assert w["scores"]["trough"]["mae"] < w["scores"]["two"]["mae"]
            assert np.max(abs(np.asarray(w["log"]) / w["linear"] - 1)) < 0.08
    assert (
        rows["10432875"]["reported_ratios"]["peak"][0]
        < 1
        < rows["10432875"]["models"]["trough"]["ratio"]["peak"]
    )


def test_sensitivity_replay():
    pytest.importorskip("scipy")
    s.m.a.same(x.compare(), json.loads(x.OUT.read_text()))
