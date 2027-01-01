"""Published PBPK comparison, fixed adult scenarios, same clock and log scores."""

import json
from statistics import fmean

import numpy as np
import pytest

from tools.evidence import exposure_external as x
from tools.evidence import exposure_external_svg as svg


@pytest.fixture(scope="module")
def scores():
    return json.loads(x.OUT.read_text())


def test_external_reproduction_release_ledger_and_figures(scores):
    r = x.read_external()
    truth = x.groups()
    assert len(r) == len(truth) == len(scores["context"]) == 27
    assert {s["study"] for s in truth.values()} == {
        "Macha2014",
        "Macha2014b",
        "Macha2014f",
        "Macha2013d",
        "Sarashina2014",
        "Seman2013",
        "Li2020",
        "Chen2020",
    }
    assert scores["revision"] == x.REV and scores["plan"] == x.PLAN
    for k, z in r.items():
        assert z["times"] == x.clock(truth[k])
        assert z["max_plasma_difference"] < 0.01 and z["max_parent_difference"] < 0.001
        for d in (z["released"], z["same_number"]):
            if d is None:
                continue
            assert d["mass_error"] < 1e-7
            assert len(d["plasma"]) == len(z["times"]) == len(d["parent"])
            assert d["plasma"][0] == d["parent"][0] == 0
            assert min(d["plasma"][1:]) > 0
            assert np.all(np.diff(d["parent"]) >= -1e-8) and d["parent"][-1] < 100
        if k.startswith(("jp_", "ckd_")):
            assert z["released"]["gfr"] == pytest.approx(
                truth[k]["egfr"] * z["released"]["bw"] / 75
            )
            assert z["same_number"]["gfr"] == pytest.approx(truth[k]["egfr"])
    account = json.loads(svg.CHECK.read_text())
    assert len(account) == 24 and sum(z["n"] for z in account.values()) == 399
    assert max(z["nearest_pt"] for z in account.values()) < 0.16
    assert max(z["after_day"] for z in account.values()) < 0.03
    assert account["jp_severe_plasma"]["max_pt"] > 3


def test_matching_windows_and_metric_reversal(scores):
    target = x.h.cases()
    j = scores["primary"]
    b = j["blood"]
    assert b.keys() == j["recovery"].keys() == target.keys()
    assert sum(len(v["observed"]) for v in b.values()) == 23
    assert b["jp_mild"]["hours"] == [36, 48, 72]
    ext = x.read_external()
    for k, v in b.items():
        r = ext[k]
        assert r["times"][-1] == 96
        assert j["recovery"][k]["prediction"]["released"] == pytest.approx(
            r["released"]["parent"][-1]
        )
        pred = np.array(v["prediction"]["released"])
        at = r["released"]["plasma"][r["times"].index(24)]
        assert v["prediction"]["released_anchor"] == pytest.approx(
            pred * target[k]["early"][24] / at
        )
        for m, z in v["prediction"].items():
            score = x.metrics(z, v["observed"])
            assert score == pytest.approx(v["metrics"][m], abs=1e-7)
    p = j["plasma_scores"]
    a, c = (p[m]["pooled"] for m in ("released", "regional"))
    assert a["mae"] > c["mae"] and a["factor"] < c["factor"]
    assert round(c["mae"], 4) == 4.5492 and round(a["factor"], 4) == 1.4168
    assert np.isclose(
        c["mae"], fmean(v["metrics"]["regional"]["mae"] for v in b.values())
    )
    assert round(p[x.h.BOTH]["pooled"]["mae"], 4) == 2.1504
    assert round(j["urine_scores"]["released"]["pooled"]["mae"], 4) == 3.3224
    for k in ("plasma_scores", "urine_scores"):
        for m in j[k]:
            assert scores["refined"][k][m]["pooled"] == pytest.approx(
                j[k][m]["pooled"], abs=0.0001
            )
    for s in scores["quadrature"].values():
        assert s["regional"]["later"] < 0.001
        assert s["regional"]["mass_error"] < 1e-7


def test_recompute_direct_reference_arm():
    v = x.groups()["ckd_severe"]
    ts = tuple(x.clock(v))
    profile = x.region(v["meal"], v["egfr"], None, 3, ts)
    j = json.loads(x.OUT.read_text())["primary"]
    tail = [v["mg"] * profile["plasma"][ts.index(t)] for t in v["later"]]
    assert tail == pytest.approx(
        j["blood"]["ckd_severe"]["prediction"]["regional"], abs=2e-7
    )
    assert profile["parent"][-1] == pytest.approx(
        j["recovery"]["ckd_severe"]["prediction"]["regional"], abs=2e-7
    )
    _, path, _ = next(x.h.e.r.prior("fast", 3))
    assert (
        np.max(abs(x.propagate(path, x.h.CLOCK) - x.h.m.propagate(path, x.h.CLOCK)))
        < 1e-8
    )


def test_pairs_and_a_digitized_zero(scores):
    arms = scores["pairs"]["pairs"]
    assert set(arms) == set(x.PARTNERS)
    assert arms["gem"]["hours"] == [36, 47] and arms["gem"]["anchor"] == 23
    r = arms["rif"]
    assert r["observed"][-1] < 1 and r["prediction"]["released"][-1] > 1.9
    assert arms["vera"]["prediction"]["released"] == pytest.approx([1, 1])
    for z in arms.values():
        for name, estimate in z["prediction"].items():
            expected = np.exp(np.abs(np.log(np.array(estimate) / z["observed"])).mean())
            assert expected == pytest.approx(z["metrics"][name]["factor"], abs=1e-7)
    assert (
        scores["pairs"]["scores"]["anchored"]["factor"]
        < scores["pairs"]["scores"]["carry"]["factor"]
    )
    q = scores["context"]["chen_fed"]["later"]["released"]
    assert q["n"] == 3 and q["n_factor"] == 2
    assert x.metrics([3, 3], [0, 1], allow_zero=True) == pytest.approx(
        {"mae": 2.5, "bias": 2.5, "factor": 3}
    )
    for truth in ([0], [0, 0], [-1, 1], [float("nan"), 1]):
        with pytest.raises(ValueError):
            x.metrics([3, 3], truth, allow_zero=True)


def test_wrong_release_rejected(tmp_path):
    file = tmp_path / "release.json"
    file.write_text("{}")
    with pytest.raises(ValueError):
        x.sources(tmp_path)
    with pytest.raises(ValueError):
        x.propagate(None, [0, 1 / 3])
