"""Synthetic journal replay, late updates and branch invariance."""

from __future__ import annotations

import json
from dataclasses import FrozenInstanceError

import pytest

np = pytest.importorskip("numpy")

from human_worldmodel.learning.timeline import Activity, Meal, Timeline


def history(*, meal=False, missing=False):
    stream = Timeline(360)
    for t in range(5, 151, 5):
        stream.advance(t)
        if t == 120 and meal:
            stream.post("pie", Meal(120, 15, 50, 14, 4))
        if not missing or t != 140:
            stream.observe(t, glucose=98 + max(0, t - 130) * 0.6, pulse=66)
    return stream


def test_late_meal_matches_timely_insertion_and_no_fictitious_past_credit():
    live = history()
    old = live.issue(30)
    shifted = live.fork()
    shifted.post("pie", Meal(150, 15, 50, 14, 4))
    assert shifted.issue(30).points == old.points
    moved = shifted.issue(30, with_plan=True)
    live.post("pie", Meal(120, 15, 50, 14, 4))
    revised = live.issue(30)
    assert revised.points == history(meal=True).issue(30).points
    assert old.points != revised.points and moved.points != revised.points
    assert live.forecasts == (old, revised)
    with pytest.raises(FrozenInstanceError):
        old.points[0].pulse = 0
    assert not live.scores
    live.advance(180)
    scores = live.observe(180, glucose=130)
    assert [x.serial for x in scores] == [1, 2]
    assert scores[0].estimate == old.points[-1].glucose
    assert scores[1].estimate == revised.points[-1].glucose
    assert scores[1].error == pytest.approx(scores[1].estimate - 130)
    assert not shifted.scores
    assert shifted.forecasts[-1] == moved
    live.advance(195)
    later = live.observe(180, pulse=75)
    assert all(x.received == 195 and x.signal == "pulse" for x in later)
    assert live.scores == scores + later
    assert not old.notes


def test_late_measurement_rebuilds_prefix_and_cannot_change_issued_predictions():
    s = history(meal=True, missing=True)
    frozen = s.issue()
    before = s.dump()
    s.advance(155)
    s.observe(140, glucose=104, pulse=66)
    actual = s.issue()
    assert actual.points != frozen.points
    ref = history(meal=True)
    ref.advance(155)
    assert actual.points == ref.issue().points
    assert s.forecasts[0] == frozen
    assert Timeline.load(s.dump(), through=150).dump() == before
    assert s.scores == ()


def test_forked_activities_and_correction_preserve_identical_prefix():
    base = history()
    base.post("walk", Activity(170, 20, "walk"))
    other = base.fork()
    other.post("walk", Activity(170, 10, "walk"))
    a, b = (z.issue(with_plan=True) for z in (base, other))
    assert a.points[:6] == b.points[:6]
    assert a.points[6:] != b.points[6:]
    for z in (base, other):
        z.advance(190)
        z.observe(190, pulse=90)
    old = base.issue()
    base.post("walk", Activity(170, 10, "walk"))
    assert base.issue().points == other.issue().points
    assert base.forecasts[1] == old
    base.post("walk", None)
    control = history()
    control.advance(190)
    control.observe(190, pulse=90)
    assert base.issue().points == control.issue().points
    assert other.actions["walk"].duration == 10


def test_pending_dose_is_delivered_exactly_once_across_issues():
    once = history()
    split = once.fork()
    once.post("one", Meal(145, 20, 60, 10, 14))
    split.post("first", Meal(145, 5, 15, 2.5, 3.5))
    split.post("second", Meal(150, 15, 45, 7.5, 10.5))
    now = once.issue(with_plan=True)
    assert now.points == split.issue(with_plan=True).points
    assert "custom_intake_duration" in now.notes
    # The ongoing meal is known through its end, the later start is hidden.
    assert once.issue().points != split.issue().points
    for state in (once, split):
        state.advance(155)
    assert once.issue().points == split.issue().points


def test_checkpoint_restores_sources_receipts_scores_and_pending():
    s = history()
    s.post("breakfast", Meal(136.5, 10.5, 35, 4, 7))
    prior = s.issue()
    assert "sub_bin_intake" in prior.notes
    s.advance(160)
    s.observe(155, glucose=105)
    s.post("walk", Activity(161, 11, "walk"))
    s.issue(with_plan=True)
    duplicate = Timeline.load(s.dump())
    assert duplicate.dump() == s.dump()
    assert duplicate.forecasts == s.forecasts
    assert duplicate.scores == s.scores
    for stream in (s, duplicate):
        stream.advance(175)
        stream.observe(170, pulse=90, glucose=128)
        stream.post("walk", None)
        stream.issue(60)
    assert duplicate.forecasts == s.forecasts and duplicate.scores == s.scores
    doc = json.loads(s.dump())
    doc["model"] = "mismatched"
    with pytest.raises(ValueError):
        Timeline.load(json.dumps(doc))


def test_rejected_edits_are_atomic():
    s = Timeline(0)
    s.post("a", Meal(5, 15, 140, 1, 0))
    s.advance(10)
    s.observe(5, pulse=80)
    before = s.dump()
    bad = [
        lambda: s.post("b", Meal(9, 5, 15, 0, 0)),
        lambda: s.advance(5),
        lambda: s.advance(12),
        lambda: s.post("b", None),
        lambda: s.issue(0),
        lambda: s.issue(125),
        lambda: s.observe(15, pulse=75),
        lambda: s.observe(5, glucose=101, pulse=87),
        lambda: s.observe(10, glucose=30),
        lambda: s.post("a", Meal(120, 20, 300, 84, 24)),
        lambda: s.observe(10, glucose=float("nan")),
    ]
    for request in bad:
        with pytest.raises(ValueError):
            request()
        assert before == s.dump()
    s.observe(5, glucose=101)
    assert "insufficient_sensor_history" in s.issue().notes
    with pytest.raises(ValueError):
        Timeline(0, diary=(True, False)).post("walk", Activity(5, 10, "walk"))
