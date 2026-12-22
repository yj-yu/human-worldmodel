"""Information barriers for the two-clock repeat comparison. Synthetic only."""

from __future__ import annotations

from dataclasses import replace
from datetime import datetime, timedelta

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("scipy", minversion="1.11")
from tools.evidence import repeat_change as r


def episode(day=0, omit=None):
    t = datetime(2000, 1, 1) + timedelta(days=day)
    return [
        (t + timedelta(minutes=m), 110 + m) for m in range(-30, 151, 5) if m != omit
    ]


def test_alignment_and_overlap():
    s = episode()
    assert r.extract(s[:-1])[0] == "span"
    assert r.extract(episode(omit=10))[0] == "prefix"
    assert r.extract(episode(omit=35))[0] == "outcome"
    assert r.extract(episode(omit=20)) == r.extract(s)
    selected = episode(omit=35)
    mid = s[13][0]
    selected.extend([(mid, "err"), (mid, 410), (mid, 119), (mid, 121)])
    assert r.extract(selected) == (
        "included",
        (105, 120, 125, 120, 150, 155, 160, 165, 170),
    )
    visits, counts = r.select(
        {
            (0, "PB", 1): s,
            (0, "PB", 2): s,
            (1, "PB", 1): s,
            (1, "PB", 2): episode(2),
            (2, "Bar", 2): episode(omit=10),
            (3, "CF", 1): episode(omit=50),
        }
    )
    assert counts == {"included": 2, "prefix": 1, "outcome": 1, "span": 0, "overlap": 2}
    assert visits[0].state == r.rt.MealState((51, 20, 18), 105, 120, 125)
    assert r.rt._Panel.assemble(visits).first.tolist() == [0]


def test_error_change_and_arithmetic_when_shifting_baseline():
    visits = list(r.rt.sample())
    p = r.rt._Panel.assemble(visits)
    pred, error = r.compare_fit(p)
    assert error < 1e-9
    _, report = r.rt.train(visits)
    for use35, ref in ((False, report.repeat), (True, report.after_35)):
        k = r.summarize([p], [pred], [(0, 0)], use35)
        for method, loss in ref.items():
            assert loss.mae == pytest.approx(k["pairs"]["models"][method]["mae"])
            assert loss.rmse == pytest.approx(k["pairs"]["models"][method]["rmse"])
        # Common offset to every later reading leaves future increments fixed.
        shift = np.arange(len(p.ids), dtype=float)[:, None]
        q = replace(p, y=p.y + shift)
        new = r.summarize([q], [pred], [(0, 0)], use35)
        assert (
            new["single"]["models"]["zero"]["mae"]
            == pytest.approx(k["single"]["models"]["zero"]["mae"])
        ) is use35


def test_weight_by_person_not_rows():
    ids = np.array([0, 0, 0, 1])
    one = np.array([[[0, 0], [0, 0], [0, 0], [12, 12]]], float)
    result = r.loss(
        ids, {"direct": np.zeros_like(one), "zero": one}, [("direct", "zero")]
    )
    assert result["models"]["zero"]["mae"] == 6
    assert result["models"]["zero"]["rmse"] == pytest.approx(np.sqrt(72))
    c = result["differences"]["direct_minus_zero"]
    assert c["delta"] == -72 and c["lower"] == 1
    assert c["omit_one"] == [-144, 0]


def test_single_and_two_sensor_comparisons():
    first = list(r.rt.sample())
    second = [replace(v, later=tuple(x + 1 for x in v.later)) for v in first]
    a, b = map(r.rt._Panel.assemble, (first, second))
    p, q = map(r.rt._held_out, (a, b))
    cross = r.summarize([a, b], [p, q], [(0, 1), (1, 0)], False)
    swap = r.summarize([b, a], [q, p], [(0, 1), (1, 0)], False)
    # Compare at the same precision as the released aggregate, since
    # reversing the sensors changes floating-point summation order.
    assert r.d.h.prior.rounded(cross) == r.d.h.prior.rounded(swap)
    held = r.summarize([a, b], [p, q], [(0, 0)], False)
    assert (
        held["single"]["models"]["joint"]["rmse"]
        < cross["single"]["models"]["joint"]["rmse"]
    )
