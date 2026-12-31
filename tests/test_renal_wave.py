"""Regression checks on artificial curves, with no individual MRI data."""

import json
import shutil

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import renal_wave as m
from tools.evidence import renal_wave_source as src
from tools.evidence import renal_wave_verify as scalar


def toy():
    ans = {}
    for p in range(6):
        for side in range(2):
            for repeat in range(2):
                if (p, side) == src.EXCLUDED and repeat:
                    continue
                time = np.arange(0.0, 700.0, 2)
                # Shift the two locations. The target is a perfect 60%
                # residual transfer from the opposite initial artery.
                base = 220 + 30 * side + 11 * repeat
                y = base + (p - 2) * (0.6 if repeat else 1) * (10 + np.sin(time / 43))
                ans[p, side, repeat] = src.Trace(time, y)
    return ans


def test_trace_uses_one_color_and_a_single_panel_scale():
    box = (2, 102, 1, 81)
    colors = np.zeros((86, 112), float)
    colors[30:33, 2:103] = -64
    colors[29:34, 21:26] = 0
    colors[50:53, 2:103] = 145
    a = src.columns(colors, box, 1, False, 55)
    b = src.columns(colors, box, 1, True, 55)
    assert a.sample()[0] == 500 and b.sample()[0] == 300
    assert not a.visible([210])[0] and a.sample([210])[0] == 500
    colors[50:53] = 0
    colors[69:73, 2:103] = 100
    assert np.array_equal(src.columns(colors, box, 1, False, 55).sample(), a.sample())
    assert np.allclose(src.columns(colors, box, 1, True, 55).sample(), 105)
    assert len(src.BOXES) == 10 and all(len(row) == 2 for row in src.BOXES)
    with pytest.raises(ValueError):
        src.traces(np.zeros((100, 100, 3), dtype=np.uint8))


def test_source_side_and_participant_normalization():
    original = toy()
    d = m.pairs(original)
    assert len(d) == 11 and d.n == 6
    assert len(m.pairs(original, "red")) == 10
    assert len(m.pairs(original, "same")) == 11
    actual = d.x[(d.person == 3) & (d.side == 0)]
    assert np.allclose(actual, original[3, 1, False].sample())
    assert d.weights()[d.person == 3].sum() == pytest.approx(1 / 6)
    assert d.weights()[d.person == 2].sum() == pytest.approx(1 / 6)
    model = m.fit(d)
    assert model.weight == pytest.approx(0.6)
    points = {k: t.sample() for k, t in original.items()}
    assert scalar.learn(scalar.data(points, "cross"))[0] == pytest.approx(0.6)
    pred, _ = m.heldout(d)
    assert np.allclose(pred["shrink"], d.y)
    assert m.swap(d)["better"] == 15
    assert m.refits(d)["favorable"] == 6


def test_neither_target_artery_can_change_its_own_heldout_prediction():
    d = m.pairs(toy())
    x = d.person == 2
    raw = m.heldout(d)[0]
    d.y[x] += np.linspace(-100, 700, 61)
    for key, value in m.heldout(d)[0].items():
        assert np.array_equal(raw[key][x], value[x]), key
    # No measured predictor points in one phase for any subject.
    d.visible[:, 4] = False
    q = m.heldout(d)[0]
    assert np.allclose(q["visible"][:, 4], q["mean"][:, 4])


@pytest.mark.skipif(
    not shutil.which("node"), reason="Install Node to replay the nominal velocity"
)
def test_pulse_timing_and_direction():
    templates = m.bank(src.GRID, m.pulse())
    fit = json.loads(m.FIT.read_text())
    assert fit["ms"] == src.GRID.tolist()
    assert fit["order"] == ["right", "left"]
    assert fit["weight"] == pytest.approx(0.685322, abs=1e-6)
    for v in fit["pulse"].values():
        assert np.allclose(
            v["curves"], templates[m.DELAY == v["ms"]][0] * v["multiplier"], rtol=1e-8
        )
    d = m.pairs(toy())
    # Recover a positive 25-ms delay on a known template.
    d.y[:] = templates[m.DELAY == 25][0][d.side] * 0.7
    k, b = m.calibrate(d, templates)["delayed"]
    assert m.DELAY[k] == 25 and b == pytest.approx(0.7)


def test_frozen_decision_applies_to_one_contrast():
    a = json.loads(m.RESULT.read_text())
    assert a["sha256"] == src.HASH and a["plan"] == m.REVISION
    assert a["cross"]["pairs"] == 19 and a["red"]["pairs"] == 18
    c = a["cross"]["comparison"]
    assert c["positive"] and c["better"] == 8 and c["interval"][1] < 0
    assert c["difference"] == pytest.approx(c["shrink"] - c["mean"])
    assert a["robust"]["color35"]["better"] == 7
    assert "positive" not in a["same"]["comparison"]
    assert a["swap"]["pairs"] == 45 and a["swap"]["better"] == 41
    assert a["cross"]["metrics"]["visible"]["mae"] < 47
    assert a["cross"]["metrics"]["pulse"]["peakTimeMAE"] == 98
