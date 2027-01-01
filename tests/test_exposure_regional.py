"""Regional circulation checks independent of the calibration objective."""

import json
import math
from dataclasses import replace

import numpy as np
import pytest

from human_worldmodel.biology.regional import (
    BRANCH,
    HCT,
    INDEX,
    INPUT,
    SINK,
    STATES,
    VOLUME,
    Circulation,
    circulation,
    perfusion,
)
from tools.evidence import exposure_regional as r

DATA = json.loads(r.OUT.read_text())
A = Circulation(**DATA["fast"])
B = replace(A, site="fat")


def test_closed_circuit_and_two_routes_into_liver():
    assert math.fsum(VOLUME.values()) == 70.0
    assert sum(BRANCH.values()) == pytest.approx(1.0)
    assert A.hct == pytest.approx(HCT)
    assert A.ratio == pytest.approx(1.0 - 0.63 * HCT)
    for work in (1.0, 4.0, 0.1, 8.0):
        q = perfusion(work)
        net = {s: 0.0 for s in (*VOLUME, "segment")}
        edges = {}
        for i, j, v in circulation(q):
            net[i] -= v
            net[j] += v
            edges[i, j] = v
        assert max(map(abs, net.values())) < 1.0e-10
        assert edges["lungs", "artery"] == pytest.approx(
            312.0 * (1.0 + 0.191 * (work - 1.0))
        )
        assert edges["portal", "liver"] == pytest.approx(56.472)
        assert edges["liver", "vein"] == pytest.approx(70.824)
        assert edges["kidney", "vein"] == pytest.approx(54.6)
        assert ("gut", "vein") not in edges


def test_all_mass_is_counted_once_and_pass_labels_add():
    amounts = list(range(len(STATES)))
    mass = A.ledger(amounts)
    assert len(mass) == len(VOLUME) + len(SINK) + 1
    assert sum(mass.values()) == sum(amounts)
    assert mass["oral"] == sum(INDEX[k] for k in INPUT)
    for k in ("portal", "liver"):
        assert mass[k] == INDEX[k] + INDEX["new_" + k]
    assert mass["muscle"] == INDEX["muscle"] + INDEX["segment"] + INDEX["store"]
    for k in ("artery", "vein", "portal"):
        s = A.sample(amounts, k)
        assert s["whole"] == pytest.approx(
            s["cells"] * A.hct + s["plasma"] * (1.0 - A.hct)
        )
        assert s["free"] + s["bound"] == pytest.approx(s["plasma"])
        assert s["whole"] * VOLUME[k] / 1000.0 == pytest.approx(mass[k])
    for h in (0.0, 0.001, 0.25, 2.0, 24.0, 72.0, 1e4):
        s = A.at(h, 10.0)
        assert min(s["mass"].values()) >= 0
        assert sum(s["mass"].values()) == pytest.approx(10.0, abs=1.0e-12)
        if f"{h:g}" in DATA["results"]["traces"]["muscle"]["time"]:
            prev = DATA["results"]["traces"]["muscle"]["time"][f"{h:g}"]
            assert prev["plasma"] == pytest.approx(s["plasma"])
            for key, value in s["mass"].items():
                assert prev["mass"][key] == pytest.approx(value)
    assert A.at(1.0, 10.0, "portal")["plasma"] > A.at(1.0, 10.0)["plasma"]
    assert A.at(0.0, 10.0)["mass"]["oral"] == 10.0


@pytest.mark.parametrize(
    "p",
    [
        A,
        B,
        Circulation(**DATA["fed"]),
        replace(A, work=6.0, cells=0.1, kidney_k=8.0),
        replace(B, cardiac=0.45, hct=0.6, renal=0.0),
        replace(A, hepatic=0.0, liver_k=3.0),
    ],
)
def test_flow_inverse_versus_analytic_clearance_and_long_time(p):
    d = p.disposition()
    x = r.integrals(p)
    for key in ("artery", "vein"):
        assert x["means"][key] / p.ratio == pytest.approx(d["auc"], rel=1.0e-11)
    assert x["auc"] == pytest.approx(d["auc"], rel=1.0e-11)
    assert sum(d[z] for z in SINK) == pytest.approx(1.0)
    lim = p.at(50000.0, 1.0)["mass"]
    for z in SINK:
        assert lim[z] == pytest.approx(d[z], abs=1.0e-10)
    for key in ("kidney", "liver"):
        pk = x["occupancy"][key] / p.capacity()[key]
        if key == "kidney":
            assert pk * p.renal == pytest.approx(d["urine"])
        else:
            assert pk * p.hepatic == pytest.approx(d["first_loss"] + d["other_loss"])


def test_boundaries_and_oral_anchor():
    model = r.m.load()[1]["exchange"]
    d = A.disposition()
    assert d["availability"] == pytest.approx(0.75)
    assert d["urine"] == pytest.approx(model.urine_oral)
    assert d["auc"] == pytest.approx(1000.0 / model.fast.clearance)
    assert DATA["fed_trace"]["peak"] / DATA["results"]["traces"]["muscle"][
        "peak"
    ] == pytest.approx(model.extent * model.fed.peak()[1] / model.fast.peak()[1])
    assert Circulation(**DATA["fed"]).disposition()["auc"] == pytest.approx(
        d["auc"] * model.extent
    )
    assert DATA["fit"]["points"] == 63
    assert 0.041 < np.mean(DATA["fit"]["by_dose"]) < 0.043
    radio = r.radiolabel(A)
    assert -0.011 < radio["modeled_urine_parent_error_pp"] / 100.0 < -0.010
    for assumption, fa in (
        ("all_excluded_recovered_as_parent", 0.659),
        ("intact_with_missing", 0.614),
        ("excluded_in_feces_or_missing", 0.544),
    ):
        f = radio["min_F_if_" + assumption]
        p = Circulation.from_apparent(
            availability=f,
            clearance=model.fast.clearance,
            parent=model.urine_oral,
            scale=0.6,
            slow=10.0,
            ps=1.0,
            transit=3.0,
            ka=1.0,
        )
        assert p.absorbed == pytest.approx(fa)
    for bad in (
        {"unbound": 2.0},
        {"ps": -1.0},
        {"site": "heart"},
        {"cells": float("inf")},
        {"transit": False},
        {"hct": float("nan")},
        {"scale": 0.0},
        {"renal": 0.0, "hepatic": 0.0},
    ):
        with pytest.raises(ValueError):
            replace(A, **bad)
    for f in (1.0, 0.1):
        with pytest.raises(ValueError):
            Circulation.from_apparent(
                availability=f,
                clearance=10.0,
                parent=0.2,
                scale=0.6,
                slow=10.0,
                ps=1.0,
                transit=3.0,
                ka=1.0,
            )
    with pytest.raises(ValueError):
        A.at(1.0, 1.0, "liver")
    with pytest.raises(ValueError):
        A.at(1.0, -1.0)
    with pytest.raises(ValueError):
        A.ledger([1.0])
    with pytest.raises(ValueError):
        A.ledger([-1.0] * len(STATES))


def test_exchange_is_a_generator_permutation():
    perm = list(range(len(STATES)))
    i, j = INDEX["fat"], INDEX["segment"]
    perm[i], perm[j] = j, i
    np.testing.assert_array_equal(r.generator(A)[perm][:, perm], r.generator(B))
    assert not np.allclose(
        r.generator(replace(A, work=2.0))[perm][:, perm],
        r.generator(replace(B, work=2.0)),
    )
    a, b = [p.at(24.0, 10.0) for p in (A, B)]
    assert a["plasma"] == pytest.approx(b["plasma"], abs=1e-10)
    assert a["mass"]["urine"] == pytest.approx(b["mass"]["urine"], abs=1e-10)
    assert b["mass"]["fat"] / a["mass"]["fat"] > 7.0
    assert a["mass"]["muscle"] - b["mass"]["muscle"] == pytest.approx(
        b["mass"]["fat"] - a["mass"]["fat"]
    )
    assert DATA["results"]["interventions"][0]["peak_muscle_gap_mg"] > 0.58
    assert all(v["peak_vein_gap"] > 1.0 for v in DATA["results"]["interventions"][1:])


def test_volume_changes_can_hide_large_local_errors():
    for s in ("liver", "kidney"):
        x, y = [r.integrals(replace(A, **{s + "_k": k})) for k in (0.5, 2.0)]
        assert x["auc"] == pytest.approx(y["auc"])
        assert y["means"][s] == pytest.approx(4 * x["means"][s])
    low = replace(A, cardiac=0.5).disposition()
    ref = A.disposition()
    assert low["renal_clearance"] < ref["renal_clearance"]
    assert low["availability"] < ref["availability"]


def test_retrospective_replay_no_hidden_normalization_from_observations():
    rows = json.loads(r.OUT.with_name("exposure_forward.json").read_text())["trials"]
    for key in r.REFERENCES:
        v = rows[key]
        p = Circulation(**DATA[v["meal"]])
        blind = r.replay(p, {**v, "observed": [1.0] * len(v["time"])})
        saved = DATA["replay"][key]
        assert blind["predicted"] == pytest.approx(saved["predicted"], rel=1.0e-7)
        assert saved["bias_future"] == pytest.approx(-saved["mae_future"])
    assert sum(v["n_future"] for v in DATA["replay"].values()) == 22
    assert np.mean(
        [v["normalized_future"] for v in DATA["replay"].values()]
    ) == pytest.approx(0.1471248, abs=1e-6)
