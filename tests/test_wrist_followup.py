"""Disclosure at the forecast boundary, weighting and median-based screens."""

from __future__ import annotations

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import wrist_followup as f


def example(n=8):
    state = np.zeros((n, 24, 4))
    state[:] = [100, 70, 33, 1]
    logs = np.zeros((n, 24, 6))
    logs[:, :, 4:] = 1
    logs[:, [2, 14, 15, 19], :4] = [1, 0.5, 0.25, 0.3]
    return f.d.Windows(np.arange(n), np.arange(n), state, logs)


def test_only_supplied_meals_are_revealed_after_issue():
    logs = example().logs
    orig = logs.copy()
    for action in f.FOOD:
        out = f.log_policy(logs, action)
        np.testing.assert_array_equal(logs, orig)
        if action == "absent":
            assert not out.any()
            continue
        np.testing.assert_array_equal(logs[:, :12], out[:, :12])
        if action == "full":
            np.testing.assert_array_equal(out, logs)
        elif action == "starts":
            assert not out[:, 12:, 1:4].any()
            np.testing.assert_array_equal(out[:, 12:, 0], logs[:, 12:, 0])
            assert not out[:, [14, 15, 19], 5].any() and out[:, 13, 5].all()
        elif action == "past":
            assert not out[:, 12:].any()
        else:
            cut = 12 if action == "empty" else 15
            np.testing.assert_array_equal(out[:, :cut], logs[:, :cut])
            assert not out[:, cut:, :4].any() and out[:, cut:, 4:].all()


def test_meal_comparison_uses_identical_origins_with_complete_endpoints():
    w = example()
    w.state[0, 23, 0] = np.nan
    w.state[1, 14, 1] = np.nan
    w.state[2, 17, 2] = np.nan
    w.state[3, 16, 3] = np.nan
    w.logs[4, 14, :4] = 0
    w.state[5, 0, 2] = np.nan
    assert f.matched(w).person.tolist() == [3, 6, 7]


def test_contact_audit_at_target_is_separate_from_history():
    w = example()
    w.state[0, 11, 2] = 29.99
    w.state[1, 8, 3] = 0.04
    w.state[2, 14, 2] = 20
    w.state[3, 14, 3] = 0
    w.state[4, 5, 3] = 0
    w.state[5, 6, 2:] = 30, 0.05
    w.state[6, 6, 2:] = 40, 60
    keys = f.subgroups(w)
    assert keys["temperature"].sum() == 7
    assert keys["both"].sum() == 6 and keys["both"][2]
    assert keys["including_target"].sum() == 4
    for key in ("temperature", "both", "including_target"):
        assert (keys[key] != keys["other_" + key]).all()


def test_replacement_of_past_temperature_changes_only_the_requested_values():
    x = example().state
    x[0, :12, 2] = np.arange(24, 36)
    x[1, 0, 2] = 15
    x[1, 1:12, 2] = 45
    for tag in f.THERMAL:
        s, clipped = f.thermal(x, tag)
        np.testing.assert_array_equal(x[:, 12:], s[:, 12:])
        np.testing.assert_array_equal(x[:, :, [0, 1, 3]], s[:, :, [0, 1, 3]])
        assert clipped == int(tag == "mean32")
        if tag == "mean32":
            assert s[0, :12, 2].mean() == pytest.approx(32)
        elif tag == "reverse":
            np.testing.assert_array_equal(s[0, :12, 2], np.arange(35, 23, -1))
        else:
            assert np.all(
                s[0, :12, 2] == {"constant32": 32, "median": 29.5, "terminal": 35}[tag]
            )


def test_each_recording_per_person_gets_equal_weight():
    q = example()
    q.person[:3] = 0
    q.session[1] = 0
    y = np.full(8, 70.0)
    x = y.copy()
    x[:2] = 76
    r, e = f.estimates(q, y, {"x": x, "y": y}, [("x", "y")])
    assert r["people"] == 6 and r["recordings"] == 7
    assert e["x"][0] == 3 and r["mae"]["x"] == 0.5
    b, _ = f.estimates(q, y, {"x": x}, [], joint_sessions=True)
    assert b["mae"]["x"] == pytest.approx(4 / 6)
    p, _ = f.estimates(q.take(slice(5)), y[:5], {"x": x[:5]}, [])
    assert p == {"people": 3, "recordings": 4, "origins": 5}
