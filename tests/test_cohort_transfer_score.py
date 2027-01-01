"""Reproduce post-lock transfer findings and check the loss-ranking algebra."""

from __future__ import annotations

import math
from hashlib import sha256

import numpy as np
import pytest

from human_worldmodel.trials import margins, transfer
from tools.evidence import cohort_transfer as sim
from tools.evidence import cohort_transfer_cases as cases
from tools.evidence import cohort_transfer_outcomes as outcomes
from tools.evidence import cohort_transfer_score as score


def test_numeric_extraction_separate_from_forecast():
    assert sha256(sim.FILE.read_bytes()).hexdigest() == score.PIN
    d = outcomes.read()
    assert d["lock_commit"].startswith("ddeeac5c")
    assert len(d["extra"]) == 7
    assert d["japan"]["registry"] == d["japan"]["a1c_se"]
    assert d["japan"]["registry_spread"] == "Standard Deviation"
    assert d["japan"]["paper_spread"] == "SE"
    assert (d["fdc"]["methods"], d["fdc"]["figure4_axis"]) == ("<7", ">7")
    assert d["italy"]["caption"] != d["italy"]["text"]
    assert d["fdc"]["fpg_change_mmol"]["6"]["n"] == 1276
    assert sum(d["fdc"]["daily_tablets"].values()) == d["fdc"]["fas"]
    assert d["early"]["itt_change_se"] == [-1.45, 0.21]
    assert d["early"]["7.0"]["yes"] == 96
    assert d["early"]["6.5"]["yes"] == 75
    with pytest.raises(ValueError):
        outcomes.match("n=30, n=99", r"n=(\d+)")


def test_lower_loss_direction_and_primary_targets_never_pooled():
    report = score.read()
    d = report["primary"]
    assert list(d) == ["fdc", "italy"]
    assert d["fdc"]["reported"] == 58.9
    assert d["italy"]["reported"] == 16.5
    assert d["fdc"]["pairs"]["wide__adjusted"]["difference"] == pytest.approx(
        -2.08174528
    )
    assert d["italy"]["pairs"]["wide__adjusted"]["difference"] == pytest.approx(
        6.4167411
    )
    assert report["mean_absolute_pp"]["adjusted"] == pytest.approx(10.5415614)
    for k, v in d.items():
        for method in transfer.MODELS:
            assert report["mean_absolute_pp"][method] == pytest.approx(
                sum(a["absolute"][method] for a in d.values()) / 2
            )
            assert v["forecast"][method] == pytest.approx(
                v["outside_pp"]
                + v["in_range_rates"][method] * (1 - v["outside_pct"] / 100)
            )
        for first, second in sim.PAIRS:
            z = v["pairs"][first + "__" + second]
            assert z["difference"] == pytest.approx(
                v["absolute"][first] - v["absolute"][second]
            )
            assert z["rounding"]["lo"] <= z["difference"] <= z["rounding"]["hi"]
        assert v["pairs"]["wide__adjusted"]["common_weights"]["lower_loss"] == (
            "first" if k == "fdc" else "second"
        )
        assert v["forecast"]["wide"] == pytest.approx(
            v["sensitivity"]["replication"]["forecast"]["wide"], abs=0.09
        )


def test_certificates_use_shared_weights_and_allow_inconclusive_results():
    def endpoints(a, b):
        return {"lo": a, "hi": b, "dual_lo": a - 0.00001, "dual_hi": b + 0.00001}

    def verdict(a, b, w=0.05):
        return score.robustness({"difference": a, "midpoint": b}, 50, w)["lower_loss"]

    pos, neg, zero = (
        endpoints(0.04, 0.12),
        endpoints(-0.18, -0.01),
        endpoints(-0.04, 0.07),
    )
    above, below, cross = (
        endpoints(0.6, 0.7),
        endpoints(0.1, 0.4),
        endpoints(0.48, 0.55),
    )
    assert verdict(pos, above) == verdict(neg, below) == "second"
    assert verdict(neg, above) == verdict(pos, below) == "first"
    assert verdict(pos, cross) == verdict(zero, below) == "reversible"
    assert verdict(pos, cross, 5) == verdict(zero, cross) == "unresolved"
    assert verdict(endpoints(0, 0.1), above) == "unresolved"
    # The same target must be used in both terms of the loss.
    assert score.gap_bounds(40.0, 60.0, 30.0, 80.0) == {"lo": -20.0, "hi": 20.0}


def test_secondary_signs_estimands_and_units():
    data = score.read()["secondary"]
    f = data["fdc"]
    assert f["baseline"]["forecast"]["generated"] == pytest.approx(20.470815)
    assert f["months"]["6"]["fpg_change_mg_dl"][1]["reported"] == pytest.approx(
        -1.82 * 18.0156
    )
    assert f["gaps"]["age"]["methods"]["reported"] == 10.5
    assert f["gaps"]["age"]["axis_complement"]["reported"] == -10.5
    assert f["gaps"]["age"]["methods"]["forecast"]["wide"] == pytest.approx(-1.30884768)
    assert f["groups"]["baseline"]["higher"]["methods"]["error"]["wide"] < -29
    assert data["italy"]["product"]["reported"] == 14.2
    assert data["italy"]["mean"]["treatment_policy"]["reported"] == -0.4
    assert data["early"]["counts"]["7.0"]["reported"] == pytest.approx(100 * 96 / 136)
    assert data["early"]["fpg_mg_dl"]["reported"] == pytest.approx(-1.31 * 18.0156)
    j = data["japan"]
    assert j["a1c"]["standardized"]["reported"] == -0.22
    assert j["a1c"]["standardized"]["error"]["adjusted"] == pytest.approx(0.12466836)
    assert j["a1c"]["arm_specific"]["forecast"]["adjusted"] == pytest.approx(0.14803593)
    assert j["fpg"]["standardized"]["error"]["fpg"] == pytest.approx(-0.18562038)


def test_rounded_counts_and_unseen_outcome_switch():
    assert cases.counts(1719, 20.2, 1) == [347, 348]
    assert cases.counts(1719, 58.9, 1) == [1012, 1013]
    assert cases.counts(1000, 58.0, 0) == list(range(575, 586))
    with pytest.raises(ValueError):
        cases.counts(0, 0, 2)
    c = cases.read()["fdc"]["counts"]
    assert (c["baseline_inferred"], c["month6_inferred"]) == (348, 1012)
    assert c["month3_feasible"] == [835]
    assert c["baseline_split_possible"] == [[1327, 818, 392, 194]]
    assert c["minimum_lower_percent"] > c["maximum_lower_percent_from_q3"]
    assert c["incompatible_common_denominator"]
    assert (c["missing"], c["carried_forward_inferred"]) == (555, 308)
    assert c["observed_only"] == pytest.approx(100 * 704 / 1164)
    assert c["all_failure"] == pytest.approx(100 * 704 / 1719)
    v = score.read()["primary"]["fdc"]["forecast"]
    flip = c["ranking_tipping"]["wide__adjusted"]["first_integer_above"]
    assert flip == 25
    for add, wins in [(flip - 1, False), (flip, True)]:
        y = 100 * (704 + add) / 1719
        assert (abs(v["wide"] - y) < abs(v["adjusted"] - y)) == wins
    assert not c["target_tipping"]["simulated"]["in_missing_range"]


def test_kl_projection_has_an_independent_bernoulli_solution():
    x = np.array([0.0, 1.0, 0.0, 1.0])
    bal = margins.fit((x - 0.5)[:, None])
    feature = np.array([0.0, 0.0, 1.0, 1.0])
    r, w = cases.tilt(bal, feature - 0.8)
    want = 0.8 * math.log(1.6) + 0.2 * math.log(0.4)
    assert r["kl"] == pytest.approx(want)
    assert r["dual"] == pytest.approx(want)
    np.testing.assert_allclose(w, [0.1, 0.1, 0.4, 0.4], atol=1e-9)


def test_post_score_analyses_retain_endpoints_and_dual_bounds():
    d = cases.read()
    assert cases.same(cases.build(), d)
    s = score.read()["primary"]
    for key, v in d.items():
        x = v["decomposition"]
        assert x["upward_pp"] + x["downward_pp"] == pytest.approx(
            s[key]["forecast"]["wide"] - s[key]["forecast"]["adjusted"]
        )
        assert x["fallback_pp"] == pytest.approx(s[key]["outside_pp"])
        for label, r in v["nearest_ties"].items():
            assert (r["kl"] < sim.RADIUS) == (
                s[key]["pairs"][label]["common_weights"]["lower_loss"] == "reversible"
            )
            t = r[r["nearest"]]
            assert t["kl"] == pytest.approx(t["dual"], abs=1e-8)
            a, b = [100 * i for i in t["rates"]]
            assert abs(a - s[key]["reported"]) == pytest.approx(
                abs(b - s[key]["reported"]), abs=1e-7
            )
        hit = v["wide_hits_endpoint"]
        assert hit["percent"] == pytest.approx(s[key]["reported"])
        assert hit["kl"] > sim.RADIUS
    assert d["italy"]["decomposition"]["floor_minus_target_pp"] > 0.6
    assert d["italy"]["decomposition"]["min_supported_center"] > 6.5
    assert d["italy"]["decomposition"]["downward_pp"] == 0
    assert d["fdc"]["decomposition"]["downward_pp"] < 0
    assert d["fdc"]["translation"]["wide"]["change_after"] == pytest.approx(-1.6313404)
    assert d["fdc"]["translation"]["wide"]["rate_after"] == pytest.approx(46.5607771)
