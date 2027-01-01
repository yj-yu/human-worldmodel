"""EFFISAEM input separation, exact synthetic balance and stress certificates."""

from __future__ import annotations

import numpy as np
import pytest

from tools.evidence import cohort_effisaem as e
from tools.evidence import cohort_effisaem_source as src


def test_no_supported_hba1c_distribution_matches_both_reported_moments(tmp_path):
    b = src.read()
    assert b["n"] == 1340
    assert (b["su"], b["metformin"]) == (34, 968)
    assert set(b) == {
        "doi",
        "pmcid",
        "sha256",
        "n",
        "baseline",
        "metformin",
        "su",
        "partitions",
        "threshold_note",
    }
    for k, v in b["partitions"].items():
        assert tuple(v) == src.FAMILIES[k]
        assert sum(z["n"] for z in v.values()) == b["n"]
        for z in v.values():
            assert set(z) == {"baseline", "n"}
            assert set(z["baseline"]) == {"mean", "sd"}
    report = e.support(b)
    assert not report["feasible"]
    assert report["sd_upper_rounding"] < report["sd_lower_reported"]
    assert report["required_max_rounding"] > 10.62
    assert report["largest_sd"] == pytest.approx((2.4 * 0.6 * 1340 / 1339) ** 0.5)
    path = tmp_path / "unexpected.xml"
    path.write_text("<article/>")
    with pytest.raises(ValueError, match="version"):
        src.extract(path)


def test_baseline_bands_do_not_leak_into_absolute_predictions():
    b = src.read()
    q = e.transported(b, n=3072)
    assert "group" not in q
    assert set(q["a1c"]) == {8.0, 9.25, 10.25}
    y = e.scenario(q, b)
    for k in ("a1c", "fpg", "auc"):
        assert np.all(np.isfinite(y[k]))
        for x in (6.5, 10.5):
            alt = {**q, "a1c": np.full(len(q["age"]), x)}
            np.testing.assert_array_equal(e.scenario(alt, b)[k], y[k])
    # A single 12-week run agrees with two 6-week phases at 10 mg.
    for weight, bg in zip((372, 934, 34), e.r.BACKGROUNDS[:3], strict=True):
        p = e.r.parameters(q, background=bg, variable=False)
        delta = e.r.response(p, 10, 12)["delta_a1c"]
        if bg == "none":
            mean = np.zeros_like(delta)
        mean += weight * delta / 1340
    assert np.allclose(mean, y["a1c"], rtol=0, atol=1e-12)
    assert np.all(e.scenario(q, b, switch=True)["a1c"] < y["a1c"])


def test_calibration_matches_population_moments_and_coarsened_contrasts():
    b = src.read()
    q = e.transported(b, n=8192)
    cols = e.constraints(q, b)
    assert len(cols) == 26
    w = e.margins.fit(e.matrix(cols)).weights
    labels = e.strata(q)
    proxy = np.choose(np.searchsorted([8.5, 10], q["a1c"]), [7.9, 9.3, 11.2])
    for field in ("age", "height", "bmi", "weight", "egfr", "fpg"):
        x = q[field] / e.r.MM if field == "fpg" else q[field]
        spec = b["baseline"]["fpg_mmol" if field == "fpg" else field]
        assert w @ x == pytest.approx(spec["mean"])
        assert w @ ((x - w @ x) ** 2) * 1340 / 1339 == pytest.approx(spec["sd"] ** 2)
    for rows in b["partitions"].values():
        offsets = []
        for k, v in rows.items():
            mask = labels[k]
            mass = w @ mask
            assert mass == pytest.approx(v["n"] / 1340)
            offsets.append((w * mask) @ proxy / mass - v["baseline"]["mean"])
        assert np.ptp(offsets) < 1e-8
    y = e.scenario(q, b)
    c = e.contrasts(q, w, y)
    paired = e.paired(q, w, y, b)
    for k, z in paired.items():
        assert z["fixed_profiles"] + z["composition"] == pytest.approx(z["total"])
        assert z["total"] == pytest.approx(c["sex"]["delta_" + k])


def test_locked_extrema_have_matching_dual_values_and_same_published_moments():
    data = e.read()
    ref = data["main"]
    assert ref["balance"]["candidates"] == 65536
    assert ref["balance"]["effective"] > 15000
    assert ref["groups"]["low_bmi"]["effective"] < 100
    assert ref["groups"]["all"]["a1c"] == pytest.approx(-0.708022, abs=1e-6)
    for keys in src.FAMILIES.values():
        values = [ref["groups"][k] for k in keys]
        assert sum(v["share"] for v in values) == pytest.approx(1)
        assert sum(v["share"] * v["a1c"] for v in values) == pytest.approx(
            ref["groups"]["all"]["a1c"]
        )
    for family, stress in ref["stress"].items():
        assert abs(stress["null"]["contrast"]["delta_a1c"]) < 1e-8
        assert (stress["null"]["kl"] < 0.05) == (family == "sex")
        primary = ref["contrast"][family]["delta_a1c"]
        for which in ("free", "egfr", "fpg", "both"):
            case = stress[which]["0.05"]
            assert case["lower"]["gap"] < primary < case["upper"]["gap"]
            for side in ("lower", "upper"):
                d = case[side]
                assert d["kl"] == pytest.approx(0.05)
                assert d["dual"] == pytest.approx(d["gap"], abs=1e-8)
                assert d["max_gap"] < 1e-6
                for v in ("fpg", "egfr"):
                    if which in (v, "both"):
                        assert d[v] == pytest.approx(ref["contrast"][family][v])
        assert (
            stress["both"]["0.05"]["width"]
            < stress["fpg"]["0.05"]["width"]
            < stress["free"]["0.05"]["width"]
        )
        assert stress["free"]["0.01"]["width"] < stress["free"]["0.05"]["width"]
        for study in (
            stress["free"],
            data["sensitivity"]["replication"]["envelope"][family],
        ):
            row = study["0.05"]
            assert row["lower"]["gap"] < 0
            assert (row["upper"]["gap"] > 0) == (family == "sex")
    assert data["sensitivity"]["survey"]["balance"]["flag"] is True


def test_groups_and_interval_boundaries():
    q = {
        "age": np.array([20, 50, 51, 70]),
        "female": np.array([0, 1, 0, 1], bool),
        "egfr": np.array([30, 60, 90, 135]),
        "a1c": np.array([7.5, 8.5, 10.0, 10.5]),
        "bmi": np.array([18.0, 23.0, 27.5, 48.0]),
    }
    masks = e.strata(q)
    assert masks["young"].tolist() == [True, True, False, False]
    for k in ("egfr", "bmi", "a1c"):
        assert masks["low_" + k].tolist() == [True, False, False, False]
        assert masks["mid_" + k].tolist() == [False, True, False, False]
        assert masks["high_" + k].tolist() == [False, False, True, True]
