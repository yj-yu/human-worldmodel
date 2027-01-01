"""Rebuild EFFISAEM diagnostics independently of the downloaded article."""

from __future__ import annotations

import itertools
from hashlib import sha256

import numpy as np
import pytest

from tools.evidence import cohort_effisaem as e
from tools.evidence import cohort_effisaem_bounds as bounds
from tools.evidence import cohort_effisaem_cases as cases
from tools.evidence import cohort_effisaem_outcomes as obs
from tools.evidence import cohort_effisaem_score as score
from tools.evidence import cohort_effisaem_source as src


def test_read_published_reductions_as_signed_changes_and_check_denominators():
    data = obs.read()
    assert data["lock"].startswith("3c70dc02")
    assert sha256(e.FILE.read_bytes()).hexdigest() == data["digest"]
    flow = data["flow"]
    assert (flow["enrolled_body"], flow["initiated_abstract"], flow["week6"]) == (
        1498,
        1449,
        1449,
    )
    assert flow["switched_by_end"] + flow["continued_at_10"] == flow["finished"] == 1340
    y = data["a1c"]
    assert len(y) == 14
    for q in [*y.values(), data["fpg_mmol"], data["post_hoc_two_hours_mmol"]]:
        assert q["lo"] <= q["change"] <= q["hi"] < 0
        assert q["consistent"] and q["change"] == pytest.approx(q["subtraction"])
        assert q["digits"] == 1
    assert y["female"]["change"] == -1.7
    assert y["male"]["change"] == -1.4
    assert y["high_bmi"]["lo"] == -1.52
    with pytest.raises(ValueError):
        obs.change("1.0 (1.3, 1.4)")
    with pytest.raises(ValueError):
        obs.change("1.0 (1.3, 1.4) p<0.01")


def test_point_score_and_contrast_stability_are_different_questions():
    res = score.read()
    assert score.build() == res
    sx = res["contrasts"]["sex"]
    age = res["contrasts"]["age"]
    assert sx["observed"] == -0.3 and sx["prediction"] > 0
    assert sx["absolute"] == pytest.approx(0.401437294)
    assert sx["interval_endpoints"]["lo"] == -0.6
    assert sx["interval_endpoints"]["hi"] == -0.1
    assert sx["independent_normal"]["lo"] == pytest.approx(-0.3 - np.hypot(0.15, 0.1))
    assert age["observed"] == -0.1 and age["prediction"] < -0.1
    assert age["vs_equal"] < 0
    assert age["rounding"]["vs_equal"]["lo"] < 0 < age["rounding"]["vs_equal"]["hi"]
    for contrast in (sx, age):
        for k in ("rounding", "interval_endpoints", "independent_normal"):
            z = contrast[k]
            grid = np.linspace(z["lo"], z["hi"], 10001)
            val = abs(contrast["prediction"] - grid) - abs(grid)
            assert (min(val), max(val)) == pytest.approx(
                (z["vs_equal"]["lo"], z["vs_equal"]["hi"])
            )
            if contrast is sx:
                assert val.min() > 0
    assert all(p["sex"]["prediction"] > 0 for p in res["sensitivity"].values())
    assert set(res["sensitivity"]) == set(e.read()["sensitivity"])
    for k, values in src.FAMILIES.items():
        row = res["partitions"][k]
        assert row["mae"] == pytest.approx(
            np.mean([res["cells"][i]["absolute"] for i in values])
        )
        assert row["centered_mae"] == pytest.approx(
            np.mean([abs(res["cells"][i]["centered_error"]) for i in values])
        )
    assert res["glucose_mg_dl"]["observed"] == pytest.approx(-3.0 * e.r.MM)


def test_sex_row_dispersion_cannot_pool_even_after_allowing_for_rounding():
    b = src.read()
    d = obs.read()
    report = cases.spread(b, d, "sex")
    low = ((703 * 1.25**2 + 635 * 1.15**2) / 1339) ** 0.5
    assert report["pooled_lo"] == pytest.approx(low)
    assert report["total_hi"] < low
    assert report["means_overlap"] and not report["possible"]
    assert cases.spread(b, d, "sex", end=False)["possible"]


def test_allocation_envelope_matches_exhaustive_selection_with_fixed_total():
    values = np.array([3.1, -4, -0.9, 0.0, 7, -3.0])
    for i in range(7):
        v = [sum(x) / 6 for x in itertools.combinations(values, i)]
        assert cases.sorted_bound(np.ones(6) / 6, values, i / 6) == pytest.approx(
            (min(v), max(v))
        )
    w = np.array([0.2, 0.1, 0.7])
    assert cases.sorted_bound(w, np.array([3.0, 1.0, -3.0]), 0.25) == pytest.approx(
        (-0.75, 0.65)
    )
    with pytest.raises(ValueError):
        cases.sorted_bound(w, values, 0.8)
    with pytest.raises(ValueError):
        cases.sorted_bound(w[:2], values[:2], 0.3)


def test_post_hoc_cases_replay_without_refitting_the_original_forecast():
    a = cases.read()
    assert cases.same(cases.build(), a)
    d = a["selection"]["a1c"]
    assert 0 < d["sex"]["lo"] < d["sex"]["independent"] < d["sex"]["hi"]
    assert d["all"]["lo"] > -0.72
    for name in e.CONTRASTS:
        assert a["nearest"][name]["contrast"]["delta_a1c"] == pytest.approx(
            score.read()["contrasts"][name]["observed"]
        )
        assert a["nearest"][name]["overall"] > -0.71
    assert a["nearest"]["sex"]["kl"] > 0.6 and a["nearest"]["age"]["kl"] < 0.05
    diag = a["transfer"]
    assert diag["turnover_cap"] == pytest.approx(3.0 * e.r.RATIO)
    assert diag["rounding_excess"] > 0
    assert diag["glucose_term"] + diag["remaining"] == pytest.approx(
        score.read()["cells"]["all"]["error"]
    )


def test_affine_ceilings_verify_every_box_and_outward_rounded_intercepts():
    result = bounds.certify()
    assert result == bounds.read()
    assert result["boxes"] == 1085280
    assert result["bounds"]["any_25"]["a1c"] < 1.403
    assert result["bounds"]["fixed_10"]["a1c"] < 1.081
    lo, hi = bounds.grid()
    np.testing.assert_allclose(lo.min(axis=0), [18, 30, 75])
    np.testing.assert_allclose(hi.max(axis=0), [48, 135, 260])
    np.testing.assert_allclose(np.prod(hi - lo, axis=1).sum(), 30 * 105 * 185)
    for k, record in result["bounds"].items():
        assert record["a1c"] == pytest.approx(record["mmol"] * e.r.RATIO)
        assert record["rounding"] == pytest.approx(
            sum(map(abs, record["slopes"])) * 0.05
        )
        intercepts = np.array(record["intercepts"])
        c = max(intercepts) if k.startswith("any") else result["weights"] @ intercepts
        assert record["mmol"] == pytest.approx(c + record["rounding"])


def test_box_calculation_dominates_direct_turnover_at_corners_and_interiors():
    grid0, grid1 = bounds.grid()
    rnd = np.random.default_rng(36112)
    for age in (20, 21, 42, 70):
        which = rnd.integers(0, len(grid0), size=4096)
        lo, hi = grid0[which], grid1[which]
        u = rnd.uniform(size=lo.shape)
        u[:512, :] = np.array(list(itertools.product([0.0, 1.0], repeat=3)) * 64)
        bmi, kidney, fpg = (lo + u * (hi - lo)).T
        q = {
            "bmi": bmi,
            "egfr": kidney,
            "fpg": fpg,
            "age": np.full(len(lo), age),
            "duration": rnd.integers(0, age - 19, len(lo)),
            "female": rnd.integers(2, size=len(lo)).astype(bool),
            "a1c": np.full(len(lo), 8.0),
        }
        for mg in (10, 25):
            upper = bounds.upper(age, lo, hi, mg)
            for j, bg in enumerate(e.r.BACKGROUNDS):
                for smoking in e.r.SMOKING:
                    p = e.r.parameters(
                        q, background=bg, smoking=smoking, variable=False
                    )
                    target = -e.r.turnover(p, mg)[0]
                    assert np.all(target <= upper[j] + 1e-12)
                    f, h = e.r.transition(p, 10, 6 * 168, 0.0, 0.0)
                    f, h = e.r.transition(p, mg, 6 * 168, f, h)
                    assert np.all(-f <= target + 1e-12)
                    assert np.all(-h <= -f * e.r.RATIO + 1e-12)
