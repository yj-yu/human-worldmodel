"""Calibration representation across unseen hand movement codes."""

import json

import numpy as np
import pytest

from tools.evidence import finger_goal as g
from tools.evidence import wrist_channel as w


def test_wrist_channel_maps_hold_out_all_other_actions():
    people = []
    for i in range(3):
        x = np.tile(np.array([-3.0, -1.0, 0.0, 2.0, 4.0])[:, None], (1, 22))
        y = x * float(i + 1)
        y[:, 20] = x[:, 20] ** 2 * (0.3 + i)
        y[:, 21] = x[:, 21] ** 2 * np.sign(x[:, 21])
        person = {k: [(x, y.copy())] for k in g.ACTIONS}
        people.append(person)
    pitch, yaw = w.audit(people)["channels"][-2:]
    assert pitch["square"]["max_error"] < w.TOL
    assert pitch["square"]["within_tolerance_people"] == 3
    assert pitch["square"]["distinct_scales"] == 3
    assert pitch["linear"]["within_tolerance_people"] == 0
    assert yaw["square"]["within_tolerance_people"] == 0
    # A changed test record must count as one exception without
    # changing the fitted coefficient or any other frame.
    people[0]["C9"][0][1][1, 20] += 2
    table = w.audit(people)
    r = table["channels"][20]["square"]
    assert r["max_error"] == pytest.approx(2)
    assert r["within_tolerance_people"] == 2
    assert r["within_tolerance_frames"] == table["counts"]["test_frames"] - 1
    with pytest.raises(ValueError, match="scale"):
        w.fit(np.zeros((9, 22)), np.ones((9, 22)))


def test_wrist_pitch_is_the_only_exact_quadratic():
    audit = json.loads(w.OUTPUT.read_text())
    c = audit["counts"]
    assert c["people"] == 63
    assert c["training_trials"] == 1472
    assert c["test_trials"] + c["training_trials"] == 14881
    assert (
        c["test_frames"]
        == 4129488
        == sum(q["frames"] for q in audit["test_families"].values())
    )
    channels = audit["channels"]
    assert [x["channel"] for x in channels if x["square"]["max_error"] <= w.TOL] == [21]
    assert len(channels) == 22
    pitch = channels[20]
    assert pitch["people_both_to_nonnegative"] == 63
    assert pitch["negative_offset"] == 2534801 and pitch["negative_recalibrated"] == 0
    assert pitch["square"]["within_tolerance_frames"] == c["test_frames"]
    assert pitch["square"]["distinct_scales"] == 2
    for key in ("linear", "absolute"):
        assert pitch[key]["within_tolerance_people"] == 0
    assert channels[21]["square"]["within_tolerance_people"] == 0
    for i in g.ANGLES:
        assert channels[i]["negative_offset"] == channels[i]["negative_recalibrated"]
        assert channels[i]["linear"]["within_tolerance_frames"] == c["test_frames"]
