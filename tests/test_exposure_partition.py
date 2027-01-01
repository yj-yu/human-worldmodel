"""Redistribution at fixed AUC and tests of the finite-time renal mass identity."""

import itertools
import json
from dataclasses import replace

import numpy as np
import pytest

from tools.evidence import exposure_partition as p
from tools.evidence import exposure_split_audit as audit


def test_clearance_constraints_hold_through_portal_reparameterization():
    for _, ref, _ in p.model.w.prior("fast", 1):
        for g in (
            ref,
            replace(ref, absorbed=1.0),
            replace(ref, cardiac=0.4, hct=0.66, renal=12.0, hepatic=46.0),
            replace(ref, absorbed=0.001),
        ):
            d = g.disposition()
            lo, hi = g.renal_window()
            assert lo - 1.0e-10 <= d["renal_clearance"] <= hi + 1.0e-10
            for cr in (lo, hi, (lo + hi) * 0.5, d["renal_clearance"]):
                v = g.partition(cr)
                b = v.disposition()
                assert b["availability"] == pytest.approx(d["availability"])
                assert b["auc"] == pytest.approx(d["auc"])
                assert b["renal_clearance"] == pytest.approx(cr, abs=1.0e-10)
                assert b["urine"] == pytest.approx(b["auc"] * cr / 1000)
                assert v.capacity() == g.capacity()
                assert 0.001 <= v.absorbed <= 1
                assert abs(sum(b[n] for n in p.model.regional.SINK) - 1) < 1e-12
            assert g.partition(d["renal_clearance"]).renal == pytest.approx(g.renal)
            for bad in (True, float("inf"), float("nan"), lo - 0.001, hi + 0.001):
                with pytest.raises(ValueError):
                    g.partition(bad)


def test_transient_integral_predicts_routing_without_reusing_urinary_sink():
    ix = p.model.regional.INDEX
    for _, a, _ in p.model.w.prior("fast", 1):
        path = a.partition(0.06 * p.CENTER)
        for events in [1, 5]:
            n = p.model.solve(
                path, (0.0, 0.5, 1.0, 2.0, 4.0, 6.0, 12.0, 24.0), events, (1,)
            )[0][0]
            pieces = [p.balance(path, x, y) for x, y in itertools.pairwise(n)]
            all_day = p.balance(path, n[0], n[-1])
            for k in all_day:
                assert all_day[k] == pytest.approx(sum(u[k] for u in pieces))
            assert all_day["urinary"] == pytest.approx(
                n[-1, ix["urine"]] - n[0, ix["urine"]]
            )
            assert all_day["arterial_term"] == pytest.approx(
                all_day["artery"] * p.CENTER * 0.06 / 1000
            )
            assert pieces[0]["storage_term"] > 0
            assert pieces[-1]["storage_term"] < 0
            with pytest.raises(ArithmeticError):
                p.balance(path, n[1], n[0])


def test_multiple_routes_optional_one_collection_before_the_prediction():
    v = p.design(1, "varied", order=1)
    assert len(v.candidates) == 15
    assert v.net.weights.sum() == pytest.approx(1.0)
    h = [85.0, 99.0, 50.0]
    small = p.predict(v, 10, h, (4, 3.0, 0.16))
    large = p.predict(v, 10, h, (4, 7.0, 0.16))
    assert small["rate"] < large["rate"]
    assert small["recovery"][-1] < large["recovery"][-1]
    for current in (small, large):
        assert current["recovery"][0] == 0
        assert np.min(np.diff(current["recovery"])) >= 0.0
        assert 0 < current["fraction"] <= 1
        assert current["interval"][0] < current["interval"][1]
    for bad in ((4, 101, 0.16), (4, -1, 0.16), (24, 16, 0.16), (4, 12.0, 0.0)):
        with pytest.raises(ValueError):
            p.predict(v, 10, h, bad)
    clipped, bound = p.split(v.candidates[0], 499.0)
    assert bound and clipped.hepatic == pytest.approx(0, abs=1e-11)


def test_study_review_keeps_cumulative_and_incremental_outcomes_separate():
    a = json.loads(audit.OUT.read_text())
    old = json.loads(p.r.OUT.read_text())
    for k, row in a["cases"].items():
        expected = old["cases"][k]["urine"]["at24"]["entry"]
        actual = row["estimates"]["linked"]
        assert actual["dose_percent"] == pytest.approx(expected)
        assert actual["flux"]["urinary"] == pytest.approx(
            expected * old["cases"][k]["mg"] / 100
        )
    for h in (4, 12):
        score = audit.increments(a["cases"], h)
        assert score["varied"]["mae"] < score["urine" + str(h)]["mae"]
        assert score["varied"]["mae"] == pytest.approx(
            a["increments"][str(h)]["varied"]["mae"]
        )
    assert a["comparison"]["urine4"]["mae"] == pytest.approx(1.502718, abs=2.0e-6)
    assert a["comparison"]["varied"]["mae"] == pytest.approx(2.527335, abs=2.0e-6)
