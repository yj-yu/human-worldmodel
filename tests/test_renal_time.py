"""Graph digitization, conservative mixing and held-person reconstruction."""

from dataclasses import replace
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import renal_time_figure as figure
from tools.evidence import renal_time_model as m
from tools.evidence import renal_time_source as s
from tools.evidence import renal_time_study as study


def test_tiff_marks_are_matched_once_and_no_future_rows_appear():
    panels = s.series()
    assert [len(t.at) for t in panels] == [16, 12, 16, 12, 8]
    assert [len(t.rates) for t in panels] == [12, 11, 12, 10, 5]
    assert [t.times[-1] for t in panels] == [60, 60, 60, 60, 25]
    r = s.comparison()
    assert r["paired"] == 48 and r["single"] == [[2, 35, 4], [5, 20, 4]]
    assert r["max_abs_mg_min"] < 0.8
    for t, a, b in zip(panels, s.series("fig3"), s.series("fig4"), strict=True):
        assert np.all(t.rates >= 0)
        for minute, v in zip(t.times, t.rates, strict=True):
            obs = [
                c.rates[c.times == minute].item() for c in (a, b) if minute in c.times
            ]
            assert v == pytest.approx(np.mean(obs))
    assert panels[0].filtration == pytest.approx(0.0679)
    assert 4.9 < panels[0].plasma[0] < 5.1
    assert 58 < panels[0].rates[0] < 60
    with pytest.raises(ValueError):
        s.series("A")


def test_escape_curve_units_and_history():
    f = 0.12
    g = np.linspace(0, 50, 1401)
    v = m.spilled(g, f, m.ORIGINAL)
    assert v[0] == 0
    assert np.all(v <= g * m.MOLAR * f)
    assert np.all(v[1:] > v[:-1])
    assert v[-1] == pytest.approx(g[-1] * m.MOLAR * f - 337 * 120 / 139 * (1 - m.TRACE))
    assert m.spilled(1000 / m.MOLAR, f, m.ORIGINAL) == pytest.approx(0.036)
    t = s.series()[0]
    a, b = m.responses(t)
    np.testing.assert_array_equal(a[0], b[0])
    altered = replace(t, plasma=np.where(t.at > 10, 3 * t.plasma, t.plasma))
    x, y = m.responses(altered)
    np.testing.assert_allclose(x[:, :, :2], a[:, :, :2], atol=1e-10)
    np.testing.assert_allclose(y[:, :, :2], b[:, :, :2], atol=1e-10)
    assert np.max(np.abs(b - y)) > 20
    assert m.plasma(t, 0, True) == t.plasma[1]
    assert m.plasma(t, -1, True) == t.plasma[0]


def test_equal_pools_steady_state_and_nonnegative_washout():
    assert all(study.audit(s.series()).values())
    for delay in (0.5, 1.5, 5, 15):
        v = (7 * delay / 2,) * 2
        p, end, amount = m.advance(v, 7, delay, 0.25)
        assert p == pytest.approx(v)
        assert end == pytest.approx(7)
        assert amount == pytest.approx(7 * 0.25)
        total = 0
        for _ in range(600):
            p, end, amount = m.advance(p, 0, delay, 1.0)
            assert min(*p, end, amount) >= 0
            total += amount
        assert total == pytest.approx(sum(v))
    with pytest.raises(ValueError):
        m.advance((2, -3), 0, 5, 1)


def test_blinding_one_loss_curve_cannot_change_its_predictions():
    data = s.series()
    original = study.evaluate(data)
    for k in range(5):
        new = data.copy()
        new[k] = replace(new[k], rates=new[k].rates + 28)
        changed = study.evaluate(new)
        assert changed["fits"][k] == original["fits"][k]
        for label in study.LABELS:
            assert (
                original["reconstruction"][k][label]
                == changed["reconstruction"][k][label]
            )
    assert study.integrate(
        np.array([0, 10, 20, 31]), np.array([0, 10, 20, 31])
    ) == pytest.approx(300)
    with pytest.raises(ValueError):
        study.integrate(np.array([8, 25]), np.ones(2))


def test_results_and_original_figure():
    import json

    r = json.loads(study.REPORT.read_bytes())
    assert r["source"] == sha256(s.PIXELS.read_bytes()).hexdigest()
    assert r["main"] == study.stable(study.evaluate(s.series()))
    assert figure.FILE.read_text() == figure.render()
    assert r["stress"]["draws"] == 256
    assert r["stress"]["pools_lower"] == 0
    assert r["main"]["pools_minus"]["instant"]["improved"] == 4
    assert (
        r["main"]["mae"]["zero"]
        < r["main"]["mae"]["instant"]
        < r["main"]["mae"]["pools"]
    )
