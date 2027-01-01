"""Control early-only replays, the delayed state and the external data firewall."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_mixture_score as s

m, f, d = s.fit, s.f, s.dev


def test_three_condition_forecasts_keep_future_draws_out():
    rows = d.load()
    v = d.evaluate()
    assert not v["passed"]
    assert v["rules"] == {
        "single": True,
        "combined": True,
        "partner": False,
        "single_changes": True,
        "combined_sign": True,
    }
    assert v["step_error"] < 0.01 and v["start_error"] < 1e-7
    assert v["scores"]["partner"][f.CHOSEN]["late"][1] == pytest.approx(
        -53.329, abs=0.001
    )
    for arm, fit in rows.items():
        assert tuple(d.OBS[arm][:5]) == f.EARLY[arm]
        assert len(fit["main"]) == 4
        for key, rec in fit["main"].items():
            out = f.forecast(arm, f.EARLY[arm][0], key, rec["rate"], rec["k"])
            assert out["samples"] == pytest.approx(rec["samples"], abs=1e-6)
            ledger = np.array(out["ledger"])
            np.testing.assert_allclose(
                ledger[:, 0], np.sum(ledger[:, 1:5], axis=1), atol=1e-8
            )
            assert np.min(ledger[:, 5]) >= 0
            if not key.endswith("delay"):
                assert np.max(ledger[:, 5]) == 0
                assert min(out["glucose"]) >= out["glucose"][0]
            assert min(out["glucose"]) > 0


def test_no_late_values():
    pytest.importorskip("scipy")
    with pytest.raises(ValueError):
        f.calibrate("single", d.OBS["single"], f.BASE)


def test_monotone_input():
    for duration in (0, 120, 140, 144):
        for rate in (0.5, 2.0, 6.0):
            values = [f.appearance(rate, j / 60.0, duration) for j in range(360)]
            assert min(np.diff(values)) >= -1e-12
            assert values[0] == 0 and max(values) <= 1.0
    for h in (0, 3, 99):
        with pytest.raises(ValueError):
            f.forecast("partner", 145.0, f.CHOSEN, 1.0, 0.3, steps=h)


def test_development_weight_and_marker_identity():
    assert m.learn() == pytest.approx(0.6022417895)
    assert m.mixture([1, 2], [3, 4], 0.5) == [2, 3]
    with pytest.raises(ValueError):
        m.mixture([0], [1], -0.1)
    actual = s.evaluate()
    frozen = json.loads(s.OUT.read_text())
    assert frozen["mae"] == pytest.approx(actual["mae"])
    assert not actual["passes"] and not actual["decisions"]["beats_equal"]
    assert actual["mae"]["mixture"] == pytest.approx(17.1087, abs=0.0001)
    assert len(actual["early"]) == 30
    assert actual["early_pooled_flips"][m.FIRST] == 11
    assert actual["pooled_bounds"]["equal"][0] > 0
    assert actual["pooled_bounds"][f.BASE][1] < 0
    assert actual["late_bounds"]["square"][f.BASE][0] > 0
    assert actual["plot_labels"]["triangle"] != actual["keys"]["triangle"]
    assert actual["plot_labels"]["square"] != actual["keys"]["square"]
    for mark, z in s.archive().items():
        early = m.values(m.Y[s.KEYS[mark]])
        assert early == pytest.approx(z["early"])
        assert len(early) == 5 and len(z["shifted"]) == 10
        assert actual["observed"][mark][:5] == pytest.approx(early)
        assert z["models"][m.KEY]["samples"] == pytest.approx(
            m.mixture(
                z["models"][m.FIRST]["samples"],
                z["models"][m.SECOND]["samples"],
                m.learn(),
            )
        )


def test_refitting_accepts_only_the_conditioning_window(monkeypatch):
    pytest.importorskip("scipy")
    fit = s.archive()["triangle"]
    weight = m.learn()
    monkeypatch.setattr(s, "LATER", None)
    monkeypatch.setattr(d, "OBS", None)
    path = m.fit(fit["early"], weight)
    for key in path:
        assert path[key]["samples"] == pytest.approx(
            fit["models"][key]["samples"], abs=0.001
        )
