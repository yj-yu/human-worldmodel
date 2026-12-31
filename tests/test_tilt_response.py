"""Synthetic tests of the posture reconstruction and its time boundary."""

import json

import numpy as np
import pytest

from tools.evidence import tilt_response_labels as labels
from tools.evidence import tilt_response_model as m
from tools.evidence import tilt_response_source as s
from tools.evidence import tilt_response_study as study
from tools.evidence.ejection_clock_fit import serial


def fixture_panel(n=12):
    rng = np.random.default_rng(336)
    x = rng.normal([62, 90, 305, 112, 85, 71], [7, 6, 14, 9, 3, 2], (n, 6))
    y = x[:, None, :] * np.ones((n, s.STEPS, 6))
    ramp = 1 - np.exp(-0.09 * np.arange(s.STEPS))
    y += ramp[None, :, None] * [18, -17, -36, 3, 4, 6]
    y += rng.normal(size=y.shape)
    return s.Panel(x, m.flow(y))


def test_marks_and_resampling_leave_gaps_out():
    v = np.full(4500, 3.4)
    v[200:310] = v[800:804] = v[1830:1870] = 0
    holds = s.buttons(v, 100)
    np.testing.assert_allclose(holds, [[2, 3.1], [18.30, 18.70]])
    assert s.buttons(v[:1600], 100) is None
    v[2800:2850] = 0
    assert s.buttons(v, 100) is None
    t = np.arange(0.25, 330, 0.5)
    data = np.tile([68.0, 80, 300, 110, 90, 70], (len(t), 1))
    b = s.Record(t, data, data[:, 0] * 0.08, None, [])
    u = s.Record(t, data.copy(), data[:, 0] * 0.08, holds, [])
    p = {(0, "Resting"): b, (0, "TiltUp"): u}
    z, status = s.panel(p, "up")
    assert len(z) == status["complete"] == 1
    np.testing.assert_allclose(z.targets[0, :, -1], 5.44)
    u.x[(t > 19) & (t < 30), 3] = np.nan
    assert len(s.panel(p, "up")[0]) == 0
    assert len(s.panel(p, "up", 2)[0]) == 1


def test_hold_out_the_entire_person():
    d = fixture_panel()
    preds = m.heldout(d)
    for k, v in preds.items():
        np.testing.assert_allclose(v[..., 0] * v[..., 1] * 0.001, v[..., 6])
        if k in ("pulse", "carry", "joint"):
            np.testing.assert_array_equal(v[:, :6], preds["prior"][:, :6])
    d.targets[2, 6:] *= 1.32
    new = m.heldout(d)
    for k in preds:
        np.testing.assert_array_equal(preds[k][2], new[k][2])
    assert np.max(abs(preds["prior"][4] - new["prior"][4])) > 0
    d.targets[2, 5, 1] += 12
    last = m.heldout(d)
    for k in ("pulse", "prior", "mean", "constant", "anchor"):
        np.testing.assert_array_equal(preds[k][2], last[k][2])
    assert last["carry"][2, 15, 1] == pytest.approx(preds["carry"][2, 15, 1] + 12)


def test_only_allow_the_specified_early_observation():
    d = fixture_panel()
    fit = m.fit(d)
    with pytest.raises(ValueError):
        m.predict(fit, d.initial, d.targets[:, 5, :-1], "pulse")
    with pytest.raises(ValueError):
        m.predict(fit, d.initial, d.targets[:, 5, :1], "joint")
    with pytest.raises(ValueError):
        m.predict(fit, d.initial, np.full((len(d), 1), np.nan), "pulse")
    with pytest.raises(ValueError):
        s.Panel(d.initial[:5], d.targets)
    o = d.targets[:, 5, :1]
    earlier = m.predict(fit, d.initial, o, "pulse")
    later = m.predict(fit, d.initial, o + 6, "pulse")
    np.testing.assert_array_equal(earlier[:, :6], later[:, :6])
    assert np.max(abs(earlier[:, 6:] - later[:, 6:])) > 0


def test_zero_dispersion_and_single_clock():
    x = np.ones((20, 3))
    y = np.arange(60.0).reshape(20, 3)
    v = m.coefficients(x, y)
    np.testing.assert_array_equal(v[:, 0], np.mean(y, 0))
    assert not v[:, 1:].any()
    r = fixture_panel()
    z = np.column_stack(
        [r.initial[:, 1], r.initial[:, 0], r.targets[:, 5, 0], r.targets[:, 5, 1]]
    )
    before = labels.learn(z, -0.2)
    assert before["time"][2:] == [0, 0]
    assert before["frozen"] == [0, 1, 0.2, -0.2]


def test_published_results_and_monitor_limits():
    fit = json.loads(study.FIT.read_bytes())
    results = json.loads(study.RESULT.read_bytes())
    assert fit["digest"] == results["digest"] == study.HASH
    assert serial(fit) == study.FIT.read_text()
    assert sum(row["records"] for row in results["coverage"].values()) == 71
    for name, n in [("up", 17), ("down", 21)]:
        z = results[name]["main"]
        assert z["n"] == n
        assert np.shape(fit[name]["prior"]) == (21, 6, 5)
        assert np.shape(fit[name]["pulse"]) == (15, 6, 5)
        assert all(not any(guard.values()) for guard in z["safe"].values())
    u = results["up"]["main"]
    assert not u["criterion"]
    assert u["late"]["pulse"][1] > u["late"]["prior"][1]
    assert u["late"]["pulse"][0] < u["late"]["prior"][0]
