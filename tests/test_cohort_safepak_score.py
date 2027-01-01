"""Outcome checks with fabricated data and frozen aggregate references only."""

from __future__ import annotations

import json

import numpy as np
import pytest

from tools.evidence import cohort_safepak as sp
from tools.evidence import cohort_safepak_learn as fit
from tools.evidence import cohort_safepak_score as sc
from tools.evidence import cohort_safepak_visits as follow


class LabSheet:
    def __init__(self):
        self.cols = {}
        for i, j, p, q in follow.PAIRS:
            self.cols[i] = (
                "LDL_v3" if i == 168 else p + "_V3",
                [8.0, 7.9, 8.5, 0, 8.0, 0],
                [2, 2, 2, 5, 2, 2],
            )
            self.cols[j] = (
                q + "_V4",
                [7.0, "  7.9 ", 8.5, 0, 8.0, 0],
                [2, 1, 2, 5, 2, 2],
            )
        self.cols[202] = (
            "Visit_4_completed",
            ["Yes"] * 3 + [0, "Yes", 0],
            [1, 1, 1, 5, 1, 5],
        )
        for k in (154, 215):
            self.cols[k][1][:] = [147.0, "131.5", 141.0, 0, 144.0, 12.0]

    def cell_value(self, r, c):
        assert r == 0
        return self.cols[c][0]

    def col_values(self, c, start):
        assert start == 1
        return self.cols[c][1]

    def col_types(self, c, start):
        assert start == 1
        return self.cols[c][2]


def test_error_cells_are_missing_even_when_excel_codes_them_zero():
    sheet = LabSheet()
    y, miss, done = follow.visits(sheet)
    np.testing.assert_array_equal(done, np.isfinite(y[24][:, 0]))
    assert y[24][1, 0] == 7.9
    assert y[24][1, 1] == 131.5
    assert np.isnan(y[24][3:6:2]).all()
    assert miss["a1c_24"] == {"outside": 1, "missing": 1}
    assert miss["fpg_24"] == {"outside": 1, "missing": 1}
    assert follow.repeats(sheet).sum(axis=1).tolist() == [1, 18, 18, 0, 18, 18]
    sheet.cols[151] = sheet.cols[154]
    with pytest.raises(ValueError, match="heading"):
        follow.visits(sheet)


def test_pairing_bootstrap_and_missing_outcome_extremes():
    start = np.arange(26) / 32 + 8
    y = start - 0.7
    y[-3:] = np.nan
    mine = start - 0.6
    common = start - 0.5
    s = sc.primary(y, mine, common)
    assert s["n"] == 23 and s["improvement"]
    assert s["bootstrap"] == {"delta": -0.1, "lo": -0.1, "hi": -0.1}
    assert s["lower"] == -0.1
    assert s["upper"] == pytest.approx(-2 / 26, abs=1e-7)
    assert sc.primary(y, common, mine)["lower"] == pytest.approx(-s["upper"])
    y[-3:] = start[-3:]
    assert sc.primary(y, mine, common)["bootstrap"]["delta"] == s["upper"]
    with pytest.raises(ValueError):
        sc.primary(y[:10], mine[:10], common[:10])
    mine[3] = np.nan
    with pytest.raises(ValueError):
        sc.primary(y, mine, common)


def test_leave_one_out_matches_direct_refits_even_with_offset_and_tied_columns():
    g = np.random.default_rng(85)
    z = g.normal(size=(42, 6))
    z[:, 0] = 8 + z[:, 0]
    z[:, -1] = z[:, 1]
    a = g.random(42) < 0.5
    y = 8 - 0.4 * a + g.normal(size=42)
    offset = g.normal(size=42) * a
    for w in (np.zeros(42), offset):
        p = fit.loo(z, y, w)
        for j in range(42):
            keep = np.arange(42) != j
            x = fit.design(z)
            # Independent augmented least squares, penalty only on slopes.
            mat = np.vstack((x[keep], np.sqrt(12) * np.eye(7)[1:]))
            rhs = np.r_[(y - w)[keep], np.zeros(6)]
            beta = np.linalg.lstsq(mat, rhs, rcond=None)[0]
            assert p[j] == pytest.approx(x[j] @ beta + w[j], abs=5e-11)
            other = y.copy()
            other[j] += 500
            assert fit.loo(z, other, w)[j] == pytest.approx(p[j], abs=5e-11)
    other = fit.other_mean(y, a)
    for i in range(len(a)):
        assert other[i] == pytest.approx(
            y[(a == a[i]) & (np.arange(len(a)) != i)].mean()
        )
    with pytest.raises(ValueError):
        fit.loo(z, y, np.ones((42, 1)))
    with pytest.raises(ValueError):
        fit.loo(z, y[:-1])


def test_residual_loss_and_brier_use_their_declared_units():
    a = np.array([True, False, True, False])
    m = np.full(4, 7.25)
    y = m + (a.astype(float) - 0.5) * -0.5
    np.testing.assert_array_equal(fit.squared_loss(m, y, a, -0.5), 0.0)
    np.testing.assert_allclose(fit.squared_loss(m, y, a, 0.0), 0.0625)
    assert sc.brier(y, np.full(4, 7.0)) == {"rate": 0.5, "brier": 0.25}
    assert sc.brier(y, np.full(4, 50.0))["brier"] == 0


def test_interaction_uses_arm_subtraction_and_suppresses_small_cells():
    a = np.tile([True, False], 50)
    g = np.arange(100) < 50
    x = {k: np.full(100, 8.0) for k in sp.response.LIMITS}
    x.update(female=g, active=a)
    tau = np.where(g, -1.0, -0.25)
    y = x["a1c"] + a * tau + g * 1.5
    out = sc.gradients(x, y, tau)
    assert out["female"]["model"] == out["female"]["observed"] == -0.75
    assert out["age_ge55"] == {"suppressed": True}
    y[:12] = np.nan
    assert sc.gradients(x, y, tau)["female"] == {"suppressed": True}


def test_summary_agrees_with_frozen_comparisons_and_publication():
    d = json.loads(sc.FILE.read_bytes())
    assert d["source"] == sp.DOI and d["sha256"] == sp.SHA
    assert d["precommit"].startswith("1df63ef3")
    assert "[" not in sc.FILE.read_text()
    raw = d["audit"]["before_screen"]["a1c"]["cells"]
    assert [raw[k]["n"] for k in sc.ARM] == [87, 84]
    assert [round(raw[k]["change"], 2) for k in sc.ARM] == [-0.79, -0.91]
    assert d["audit"]["completion_disagreement"] == 0
    p = d["primary"]
    assert p["n"] == 72 and p["eligible"] == 112
    assert p["individual"]["mae"] == pytest.approx(1.0166226)
    assert p["common"]["mae"] == pytest.approx(1.0289021)
    m = d["visits"]["24"]["a1c"]["cells"]["active"]["models"]
    assert p["individual"] == m["equal"] and p["common"] == m["common"]
    assert not p["improvement"]
    assert p["lower"] < 0 < p["upper"]
    assert p["bootstrap"]["lo"] < 0 < p["bootstrap"]["hi"]
    assert p["bootstrap"]["delta"] == pytest.approx(
        m["equal"]["mae"] - m["common"]["mae"]
    )
    for x in d["gradients"].values():
        assert x["lo"] < 0 < x["hi"]
    assert d["gradients"]["larger_model_effect"]["observed"] > 0
    assert d["gradients"]["larger_model_effect"]["model"] < 0
    for w in ("12", "24"):
        for name in follow.KINDS:
            v = d["visits"][w][name]
            assert v["contrast"] == pytest.approx(
                v["cells"]["active"]["change"] - v["cells"]["usual"]["change"], abs=2e-7
            )
    s = d["post_hoc"]["sensitivity"]
    assert d["post_hoc"]["same_18_all"] == 39
    assert [s[t]["excluded"] for t in ("all_18", "both_plus_13", "both")] == [
        33,
        40,
        41,
    ]
    for row in (d["paired"], *(z["followup"] for z in s.values())):
        for arm in sc.ARM:
            a = row["a1c"][arm]
            assert a["n"] >= sc.MIN_CELL
            assert a["models"]["last"]["mae"] < a["models"]["original"]["mae"]
            assert a["update_vs_last"]["lo"] <= 0 <= a["update_vs_last"]["hi"]
    assert (
        d["internal"]["residual_loss"]["zero"]
        < d["internal"]["residual_loss"]["individual"]
    )
