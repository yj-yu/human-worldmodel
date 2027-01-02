"""Replay the summary curves with no network or personal records."""

from __future__ import annotations

import json
from hashlib import sha256

import numpy as np
import pytest

from tools.evidence import cohort_disposition_cases as cases
from tools.evidence import cohort_disposition_lock as plan
from tools.evidence import cohort_disposition_metrics as metrics
from tools.evidence import cohort_disposition_score as score
from tools.evidence import cohort_disposition_source as source


def test_error_crossings_and_sparse_windows():
    t = np.asarray([0.0, 2.0, 24.0])
    e = np.array([-2.0, 1.0, 1.0])
    assert metrics.absolute(t, e) == pytest.approx(22 + 5 / 3)
    y = np.array([2.0, 3.0, 5.0])
    w = metrics.windows(t, y, y + e)
    assert w["middle"]["mae"] is None
    assert w["rise"]["draws"] == 2 and w["late"]["draws"] == 1
    assert sum(z["absolute_area"] for z in w.values()) == pytest.approx(
        metrics.absolute(t, e)
    )
    for tt in [
        t[::-1],
        np.array([0.0, 1.0, 1.0]),
        np.array([0.0, 1.0, np.nan]),
        t[::2],
    ]:
        with pytest.raises(ValueError):
            metrics.evaluate(tt, y, y)
    with pytest.raises(ValueError):
        metrics.evaluate(t, y * 0, y)
    with pytest.raises(ValueError):
        metrics.evaluate(t, y, -y)


def test_all_arm_scores_are_reproducible_from_committed_grid():
    raw = score.FILE.read_bytes()
    d = json.loads(raw)
    assert (
        d["forecast_sha256"] == source.LOCK_SHA
        and d["forecast_commit"] == source.FORECAST
    )
    assert d["credit"] == plan.CREDIT and d["reuse"].endswith("by-sa/4.0/")
    assert len(d["profiles"]) == d["input_curves"] == 13
    assert {row["source"] for row in d["profiles"].values()} == set(
        source.locked()["git_blobs"]
    )
    n = 0
    for k, r in d["profiles"].items():
        assert r["primary"] == (k in plan.PRIMARY)
        t = np.array(r["hours"])
        v = np.array(r["ng_ml"])
        assert t[0] == 0 and (t[-1] == 24 or k == "sha_fourth")
        assert r["structural_zero"] == k.startswith("yang_single")
        n += len(t) + len(r["later_hours"]) - int(r["structural_zero"])
        ms = plan.MET if r["substance"] == "d3og" else plan.PARENT
        assert set(r["scores"]) == set(ms)
        for m in ms:
            pred = np.array(r["prediction"][m])
            a = r["scores"][m]
            for field, value in metrics.evaluate(t, v, pred).items():
                assert value == pytest.approx(a[field], abs=3e-8)
            w = r["windows"][m]
            assert sum(i["absolute_area"] for i in w.values()) == pytest.approx(
                a["absolute_area"], abs=1e-7
            )
            assert a["normalized"] + 2e-9 >= abs(a["relative_auc"])
    assert n == d["input_samples"] == 165
    z = metrics.primary(d["profiles"])
    assert z["delta"] == pytest.approx(-1.153626639)
    assert z["mean_normalized"]["one"] == pytest.approx(1.281858117)
    assert z["mean_normalized"]["virtual"] == pytest.approx(0.128231479)
    assert max(z["without_arm"].values()) < 0
    assert set(z["virtual_minus_one"]) == set(plan.PRIMARY)
    assert max(z["virtual_minus_one"].values()) < 0
    assert (
        d["profiles"]["imamura"]["scores"]["lag"]["normalized"]
        < d["profiles"]["imamura"]["scores"]["virtual"]["normalized"]
    )
    assert not d["profiles"]["cho"]["primary"]


def test_interaction_peak_ratios_and_arm_grid_conventions():
    d = json.loads(score.FILE.read_bytes())
    for k in plan.PAIRS:
        a, b = (d["profiles"][k + s] for s in ("", "_paired"))
        g = d["interactions"][k]
        assert g["union"]["auc_ratio"] == pytest.approx(
            b["observed"]["auc"] / a["observed"]["auc"]
        )
        assert g["union"]["peak_ratio"] == pytest.approx(
            b["observed"]["peak"] / a["observed"]["peak"]
        )
        ta, tb = np.array(a["hours"]), np.array(b["hours"])
        _, i, j = np.intersect1d(ta, tb, return_indices=True)
        for model, v in a["prediction"].items():
            np.testing.assert_allclose(
                np.array(v)[i], np.array(b["prediction"][model])[j]
            )
        assert (g["common"] != g["union"]) == (k == "jang_fifth")
    assert d["interactions"]["kim_fifth"]["union"]["peak_ratio"] == pytest.approx(
        1.1928, abs=0.0001
    )
    assert d["interactions"]["kim_fifth"]["union"]["auc_ratio"] == pytest.approx(
        1.0022, abs=0.0001
    )
    assert "hours" not in d["primary"]


def test_prior_profile_and_peak_assumptions_are_kept_separate():
    raw = score.FILE.read_bytes()
    d = json.loads(raw)
    a = json.loads(cases.FILE.read_bytes())
    assert a["status"] == "posthoc" and a["score_sha256"] == sha256(raw).hexdigest()
    for m in plan.PARENT:
        obs = cases.summary(d, m)
        assert sum(obs["windows"].values()) == pytest.approx(obs["mean_normalized"])
        assert obs["matched_area_shape"] == pytest.approx(
            a["diagnostics"][m]["matched_area_shape"]
        )
    for k, v in a["peak"].items():
        assert v["observed_gap"] == pytest.approx(
            v["reported_mean"] - v["observed_peak_of_mean"]
        )
        assert v["virtual_gap"] == pytest.approx(
            v["virtual_mean"] - v["virtual_peak_of_mean"]
        )
        assert v["virtual_gap"] > 0 and v["observed_gap"] > 0
        assert v["n"] == d["profiles"][k]["n"]
    for k, v in a["absolute_crcl_sensitivity"].items():
        assert v["100"] == d["profiles"][k]["scores"]["virtual"]["normalized"]


def test_reject_changed_sources_and_mistaken_units(tmp_path, monkeypatch):
    key = "Jang2020/DAP10"
    data = (
        "study\tindividual\tcount\tintervention\tvalue\tmeasurement_type\tsubstance\ttissue\ttime_unit\tmean_unit\ttime\tmean"
        + "\n"
        + "".join(
            f"Jang2020\t\t16\tDAP10\t\tconcentration\tdapagliflozin\tplasma\thr\tmole/meter^3\t{h}\t0.0002\n"
            for h in (0, 1, 24)
        )
    ).encode()
    q = source.decode(key, data)
    assert q.ng_ml[0] == pytest.approx(81.7746)
    for before, after in [
        (b"mole/meter^3", b"ng/ml"),
        (b"hr", b"day"),
        (b"16", b"18"),
        (b"0.0002", b"nan"),
        (b"\t\t16", b"\tA\t16"),
        (b"\t1\t", b"\t24\t"),
    ]:
        with pytest.raises(ValueError):
            source.decode(key, data.replace(before, after))
    with pytest.raises(FileNotFoundError):
        source.content(tmp_path, key)
    (tmp_path / source.name(key)).write_bytes(data)
    with pytest.raises(ValueError, match="Unexpected Git object"):
        source.content(tmp_path, key)
    monkeypatch.setattr(source, "LOCK_SHA", "outdated")
    with pytest.raises(ValueError):
        source.locked()


def test_independent_convolution_and_quadrature():
    pytest.importorskip("scipy")
    from tools.evidence import cohort_disposition_verify as verify

    assert verify.verify_files() < 2e-9
