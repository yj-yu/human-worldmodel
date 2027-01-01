"""Simulation arithmetic, immutable trial means and common-control contrasts."""

import itertools

import numpy as np
import pytest

from human_worldmodel.trials import parallel
from tools.evidence import cohort_browser as browser
from tools.evidence import cohort_dispersion as audit


def test_total_variance_for_random_enrollment_matches_explicit_enumeration():
    # Four iid recruits taken with replacement, then completely randomized
    # to a one-person arm, a two-person arm, and one more arm.
    w = np.array([0.25, 0.5, 0.25])
    u = np.array([1.0, 4.0, 6.0])
    v = np.array([0.0, 0.5, -0.2])
    zero = audit.variance(u, v, w, 1, 2, 4, 0)
    conditional = 0.0
    recruit = 0.0
    for cells in itertools.product(range(3), repeat=4):
        ix = np.array(cells)
        weight = w[ix].prod()
        conditional += weight * parallel.variance(u[ix], v[ix], 1, 2)
        recruit += weight * ((u[ix] - v[ix]).mean() - w @ (u - v)) ** 2
    assert conditional == pytest.approx(zero["allocation"])
    assert recruit == pytest.approx(zero["recruitment"])
    assert conditional + recruit == pytest.approx(zero["total"])
    with_sd = audit.variance(u, v, w, 1, 2, 4, 0.6)
    assert with_sd["allocation"] == pytest.approx(conditional + 0.36 * 1.5)
    assert with_sd["recruitment"] == zero["recruitment"]
    with pytest.raises(ValueError):
        audit.variance(u, v, w, 1, 2, 2, 0.6)


def test_all_historical_forecasts_and_sample_sizes_are_unchanged():
    a = audit.read()
    b = audit.s.locked()
    c = audit.s.read()
    assert a["draws"] == 20000 and set(a["studies"]) == set(b["fixed"])
    assert b["stepped"] not in a["studies"]
    assert len(list(a["studies"])) == 10
    for k, v in a["studies"].items():
        assert v["n"] == {m: arm["n"] for m, arm in c[k]["arms"].items()}
        means = {
            m: r["predicted"]["matched"] for m, r in b["studies"][k]["arms"].items()
        }
        means["0"] = 0
        for key, r in v["contrasts"].items():
            x, y = key.split("-")
            assert r["paired"] == pytest.approx(means[x] - means[y], abs=1.1e-7)
            assert r["observed"] == pytest.approx(
                c[k]["arms"][x]["change"] - c[k]["arms"][y]["change"]
            )
            ref = audit.scale(c[k]["direct"].get(x) if y == "0" else None)
            if ref is None:
                assert r["reference_scale"] is None
            else:
                assert r["reference_scale"] == pytest.approx(ref, abs=1e-8)
            for d in r["scenarios"].values():
                var = d["variance"]
                assert var["recruitment"] + var["allocation"] == pytest.approx(
                    var["total"], abs=2e-9
                )
                assert d["sd"] ** 2 == pytest.approx(var["total"], abs=2e-9)
                assert d["mean"] == pytest.approx(r["paired"], abs=0.002)
                assert d["mc_sd"] == pytest.approx(d["sd"], abs=0.002)
                assert d["outside"] == (not d["q"][0] <= r["observed"] <= d["q"][2])
    q = a["studies"]["NCT01734785"]["contrasts"]["25-10"]
    assert q["observed"] == 0.09 and q["paired"] < 0
    assert q["scenarios"]["0.6"]["above_zero"] == 3105
    assert q["scenarios"]["0.6"]["at_least_observed"] == 613


def test_plane_of_errors_keeps_a_shared_placebo():
    a = audit.read()
    site = browser.dispersion()
    assert [len(site["contrasts"][s]) for s in ("10-0", "25-0", "25-10")] == [9, 8, 7]
    assert [v["outside"] for v in site["stats"]] == [12, 8, 4]
    for i, (z, summary) in enumerate(a["summaries"].items()):
        pairs = summary["pairs"]
        assert pairs["studies"] == 7
        assert summary["control"]["sd_scale_count"] == 16
        assert summary["active"]["n"] == 7
        common = []
        between = []
        for info in a["studies"].values():
            c = info["contrasts"]
            if "25-10" not in c:
                continue
            x, y = [c[k]["error"] for k in ["10-0", "25-0"]]
            a1, a2 = [c[k]["scenarios"][z]["sd"] ** 2 for k in ["10-0", "25-0"]]
            shared = (float(z) ** 2) / info["n"]["0"]
            common.append([((x + y) / 2) ** 2, (a1 + a2 + 2 * shared) / 4])
            between.append([(y - x) ** 2, a1 + a2 - 2 * shared])
        for k, terms in (("common", common), ("between", between)):
            q = pairs[k]
            want = np.sqrt(np.mean(terms, axis=0))
            np.testing.assert_allclose(site["stats"][i][k], want, atol=2e-8)
            assert q["mc_rms"] == pytest.approx(q["root_mean_variance"], abs=0.001)
    base = a["summaries"]["0.6"]["pairs"]
    assert base["common"]["observed"] > base["common"]["mc_q"][-1]
    assert (
        base["between"]["mc_q"][0]
        < base["between"]["observed"]
        < base["between"]["mc_q"][-1]
    )
    assert (
        a["summaries"]["1.0"]["pairs"]["common"]["mc_q"][-1]
        > base["common"]["observed"]
    )


def test_replay_one_study_with_rounded_reference_scale():
    k = "NCT01734785"
    q = audit.g.generate(audit.f.N, seed=audit.f.SEED)
    p = audit.f.models(q)
    d, w = audit.population(q, p, audit.s.locked(), k)
    records = audit.s.read()[k]
    r, _ = audit.study(d, w, records, audit.SEED + int(k[3:]), audit.DRAWS)
    expected = audit.read()["studies"][k]
    assert audit.simplify(r, 9) == expected
    assert audit.scale(
        {"level": 95, "estimate": 0, "interval": [-1.96, 1.96]}
    ) == pytest.approx(1, abs=2e-5)
    with pytest.raises(ValueError):
        audit.scale({"level": 95, "estimate": 10, "interval": [-1, 1]})
