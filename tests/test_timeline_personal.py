"""Construct artificial unit fixtures. Never use these readings as study evidence."""

from __future__ import annotations

import pytest

np = pytest.importorskip("numpy")

from human_worldmodel.learning import personal
from human_worldmodel.learning.timeline import Activity, Meal, Timeline


def setup():
    diary = Timeline(1375)
    for end in range(5, 121, 5):
        diary.advance(end)
        diary.observe(end, glucose=95 + end / 20, pulse=72)
    diary.post("shorthand", Meal(105, 15, 65, 10, 25))
    diary.post("pause", Activity(80, 25, "walk"))
    return diary


def get(diary, at, c="glucose", lead=30):
    rows = [
        r
        for r in diary.personal(measured=True)
        if r.signal == c and r.at == at and r.end - r.at == lead
    ]
    assert len(rows) == 1
    return rows[0]


def test_simulated_prefix_rejected_and_explicit_when_unmarked():
    x = setup()
    x.issue()
    for option in (False, None, 1, "true"):
        with pytest.raises(ValueError, match="measured=True"):
            x.personal(measured=option)
    y = x.fork()
    y.mark_simulated()
    with pytest.raises(ValueError, match="Simulated"):
        Timeline.load(y.dump()).personal(measured=True)
    assert len(x.personal(measured=True)) == 6


def test_measurement_and_plan_paths_and_leads_do_not_share_labels():
    z = setup()
    z.issue(with_plan=True)
    z.issue(15)
    z.issue(30)
    z.issue(120)
    z.issue(120)
    rows = z.personal(measured=True)
    assert len(rows) == 6
    assert get(z, 120).serial == 3
    assert get(z, 120, lead=60).serial == 4
    for r in rows:
        assert r.prior == 0 and r.fixed == r.offset == r.context == r.action
        assert r.received is None
    for i in range(125, 181, 5):
        z.advance(i)
        if i == 150:
            z.observe(i, pulse=80)
        else:
            z.observe(i, glucose=120, pulse=70)
        if i == 155:
            z.issue()
        if i == 160:
            z.observe(150, glucose=160)
            z.issue()
    assert get(z, 155).prior == 0
    assert get(z, 155, "pulse").prior == 1
    assert get(z, 160).prior == 1
    assert get(z, 160, lead=60).prior == 0
    assert get(z, 120).received == 160 and get(z, 120).measured == 160
    assert get(z, 120, "pulse").received == 150
    assert get(z, 160).offset.point > get(z, 160).fixed.point
    z.issue()
    assert get(z, 180, lead=60).prior == 1
    assert get(z, 180).prior == 1
    assert get(Timeline.load(z.dump(), through=155), 120).measured is None


def test_later_food_edits_cannot_rewrite_a_personal_estimate():
    d = setup()
    d.issue()
    for i in range(125, 181, 5):
        d.advance(i)
        d.observe(i, glucose=139, pulse=70)
        if i in (150, 180):
            d.issue()
    before = d.dump()
    archive = d.forecasts
    expected = d.personal(measured=True)
    assert expected == Timeline.load(before).personal(measured=True)
    assert d.dump() == before and d.forecasts == archive
    later = d.fork()
    later.post("shorthand", None)
    later.post("pause", Activity(150, 12, "cycle"))
    later.issue()
    assert later.personal(measured=True) == expected
    later.advance(185)
    later.observe(185, glucose=120, pulse=80)
    later.issue()
    assert later.personal(measured=True)[: len(expected)] == expected
    assert d.personal(measured=True) == expected
    assert get(d, 180).action != get(d, 180).context
    assert get(d, 180).action.adjusted_radius != get(d, 180).fixed.radius


def test_missing_priming_data_and_recent_delivery_boundaries():
    d = Timeline(0)
    d.issue()
    assert not d.personal(measured=True)
    a = personal._exposure(
        120,
        [
            Meal(82.5, 15, 50, 20, 25),
            Meal(119, 15, 15, 0, 0),
            Activity(88, 7, "walk"),
            Activity(98, 10, "sleep"),
        ],
    )
    np.testing.assert_allclose(a, [0.52, 0.5, 0.5, 5 / 30, 10 / 30])
