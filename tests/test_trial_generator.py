"""Transport, range, reproducibility and separation tests for synthetic cohorts."""

import hashlib
import json

import numpy as np
import pytest

from human_worldmodel.trials import generator as g
from tools.evidence import cohort_sources as s


def test_frozen_aggregates_and_support():
    raw = g.FILE.read_bytes()
    assert (
        hashlib.sha256(raw).hexdigest()
        == "c01e7297722b7dd02654b7156c5b0fe0e1134f9ba7ad804d45f195ed7ed43cdb"
    )
    d = json.loads(raw)
    assert not {"SEQN", "RIDRETH3", "LBXGH", "names"}.intersection(d)
    assert "SEQN" not in raw.decode()
    assert d["training"]["n"] == sum(d["training"]["group_n"]) == 1547
    assert d["training"]["fasting"] == 707
    assert d["training"]["effective"] == [653.8, 297.5]
    mass = np.array(d["age_mass"])
    assert mass.shape == (5, 2, 60) and np.all(mass > 0) and np.isclose(mass.sum(), 1)
    assert np.all(np.diff(d["grid"]) > 0)
    assert np.all(np.diff(d["curves"]) >= 0)
    assert np.all(np.asarray(d["pooled"]["mean"])[:, 4:] == 0)
    for key in ("joint", "pooled"):
        L = np.array(d[key]["scale"])
        assert np.all(L == np.tril(L)) and np.all(np.diag(L) > 0)
    assert set(s.HASHES["survey"]) == set(s.links("fit")["survey"]) | set(
        s.links("validation")["survey"]
    )
    assert len(s.links("fit")["survey"]) == 24 and not any(
        "_L." in f for f in s.links("fit")["survey"]
    )


def test_restricted_support_and_replay():
    for mode in g.MODES:
        q = g.generate(8000, mode=mode, seed=2**32 - 1)
        again = g.generate(33, mode=mode, seed=2**32 - 1, offset=50)
        for k, a in again.items():
            np.testing.assert_allclose(q[k][50:83], a, atol=1.0e-11)
        for key, (lo, hi) in zip(g.TRAITS, g.BOUNDS, strict=True):
            top = q["age"] - 20 if key == "duration" else hi
            assert np.all((q[key] >= lo) & (q[key] <= top))
        np.testing.assert_allclose(q["weight"], q["bmi"] * (q["height"] * 0.01) ** 2)
        if mode == "joint":
            assert np.corrcoef(q["fpg"], q["a1c"])[0, 1] > 0.4
            assert np.corrcoef(q["age"], q["egfr"])[0, 1] < -0.4
        if mode == "independent":
            assert abs(np.corrcoef(q["fpg"], q["a1c"])[0, 1]) < 0.06
        assert np.max(np.abs(q["effects"].mean(axis=0))) < 0.04


def test_custom_recruitment_keeps_deterministic_noise():
    q = g.generate(16000, female_share=0.6, mix=[1, 2, 3, 4, 0], low=45, high=68)
    assert np.all((q["age"] >= 45) & (q["age"] <= 68))
    np.testing.assert_allclose(
        np.bincount(q["group"]) / 16000, [0.1, 0.2, 0.3, 0.4], atol=0.012
    )
    assert q["female"].mean() == pytest.approx(0.6, abs=0.015)
    pooled = []
    for j, name in enumerate(g.GROUPS):
        a = g.generate(200, mix=name, female_share=1, low=20, high=20, mode="pooled")
        assert np.all(a["group"] == j) & np.all(a["age"] == 20) & np.all(a["female"])
        assert not np.any(a["duration"])
        np.testing.assert_array_equal(a["effects"], q["effects"][:200])
        pooled.append(a)
        for key in g.TRAITS:
            np.testing.assert_array_equal(a[key], pooled[0][key])


@pytest.mark.parametrize(
    "kw",
    [
        {"high": 80},
        {"low": 19},
        {"low": 56, "high": 55},
        {"seed": -1},
        {"seed": np.nan},
        {"seed": 2**32},
        {"n": 0},
        {"n": True},
        {"n": g.MAX_N + 1},
        {"offset": -1},
        {"mode": "unknown"},
        {"female_share": 1.1},
        {"mix": [0] * 5},
        {"mix": [1, -1, 0, 0, 0]},
        {"mix": [1, None, 0, 0, 1]},
        {"mix": [np.nan] * 5},
        {"mix": "unknown"},
    ],
)
def test_no_silent_projection_of_invalid_designs(kw):
    with pytest.raises(ValueError):
        g.generate(**kw)


def test_cache_checks_are_local(tmp_path):
    with pytest.raises(ValueError, match="outside"):
        s.checked(s.ROOT, "survey", "GLU_G.xpt")
    (tmp_path / "GLU_G.xpt").write_bytes(b"invalid")
    with pytest.raises(ValueError, match="revision"):
        s.checked(tmp_path, "survey", "GLU_G.xpt")


def test_bridge_and_agreement_with_core_kidney_engine():
    pytest.importorskip("pandas")
    from human_worldmodel.biology.clinical_indices import compute_egfr_ckd_epi_2021
    from tools.evidence import cohort_survey as v

    assert v.bridge("L", 1, 110) == v.bridge("P", 1, 110) == (1, 110)
    assert v.bridge("I", 1, 110) == pytest.approx((1.01758, 110))
    assert v.bridge("H", 1, 110) == pytest.approx((1.01758, 112.0192))
    for female in (False, True):
        for age, cr in [(20, 0.65), (55, 1.3), (78, 2.5)]:
            expected = compute_egfr_ckd_epi_2021(
                age_years=age,
                sex="female" if female else "male",
                serum_creatinine_mg_dl=cr,
            )
            assert v.egfr(age, female, cr) == pytest.approx(expected.egfr_cr_only)
