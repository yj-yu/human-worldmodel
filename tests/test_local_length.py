"""Every comparison scores the same times, after all 192 calibration outcomes."""

from __future__ import annotations

import json
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import local_length as study


def test_older_and_future_measurements():
    x = np.zeros((207, 11))
    x[:, 0] = 1
    target = np.ones(len(x))
    target[:96] = -1
    end = np.array([192, 193, 201])
    y = study.estimates(x, target, end, x[:3])
    assert np.all(y["action_prefix192"] == 0)
    assert np.allclose(y["action_first96"], -15.0)
    assert np.allclose(y["action_last96"], 15.0)
    assert np.allclose(y["action_rolling96"], 15.0)
    assert y["action_continue"][0] == 0 and y["action_continue"][2] > 0
    target[201:] = -9
    new = study.estimates(x, target, end, x[:3])
    for k in y:
        assert np.array_equal(new[k], y[k])
    with pytest.raises(ValueError, match="calibrated"):
        study.windows(np.array([191]), "continue")


def test_identical_people_and_frozen_prefixes():
    src = study.OUTPUT.read_bytes()
    assert (
        sha256(src).hexdigest()
        == "5c3b03585077d73d347826a2bd49a7aec24f8e97e4486c2cdb6154a342e61d7f"
    )
    r = json.loads(src)
    assert r["parent"] == study.sim.s.digest(study.earlier.OUTPUT)
    assert r["protocol"] == study.PLAN
    prev = json.loads(study.earlier.OUTPUT.read_text())
    for site in ("brno", "duke"):
        for group in ("meal", "all"):
            a = r[site][group]
            b = prev[site]["192"][group]
            for key in ("people", "issues"):
                assert a[key] == b[key]
            for key in ("fixed", "context", "action"):
                label = key if key == "fixed" else key + "_prefix192"
                assert a["mae"][label] == b["mae"][key]
            for first, second in study.contrasts():
                expected = a["mae"][first] - a["mae"][second]
                assert a["paired"][first + "-" + second]["mean"] == pytest.approx(
                    expected, abs=2e-8
                )
        low, high = r[site]["meal"]["paired"]["action_prefix192-action_last96"][
            "interval"
        ]
        assert low < 0 < high
