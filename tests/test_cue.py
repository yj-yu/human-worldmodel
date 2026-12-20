"""Small synthetic controls for the exploratory movement-cue experiment."""

from __future__ import annotations

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import cue_score as study
from tools.evidence import cue_train as train


def toy():
    logs = np.zeros((60, 48, 16))
    obs = np.full((60, 48, 2), 70.0, dtype="f")
    s = np.full((60, 48), 30.0)
    s[:, 0] = np.nan
    s[:, 1] = 0
    s[:, 2] = 2000
    obs[:, 2, 1] = np.nan
    obs[:, 24:, 1] += np.arange(60)[:, None] % 20
    s[:, 24:] = np.where(np.tile(np.arange(10), 6)[:, None] >= 5, 301, 40)
    return np.repeat(np.arange(6), 10), logs, obs, s


def test_only_preorigin_data_no_other_channel():
    ids, logs, obs, steps = toy()
    a = train.prepare(ids, logs, obs, steps)
    assert a.x.shape == (60, 24, 6)
    np.testing.assert_array_equal(a.x[0, :3, -2:], [[0, 0], [0, 1], [4, 1]])
    np.testing.assert_array_equal(a.x[0, 2, 2:4], [0, 0])
    obs[:, :24, 0] = 125
    obs[:, 24:, 1] = 123
    steps[:, 24:] = 0
    logs[:, :, 2:] = 1
    logs[:, 24:, :] = 3
    b = train.prepare(ids, logs, obs, steps)
    np.testing.assert_array_equal(a.x, b.x)
    assert not (a.y == b.y).any() and a.high.any() and not b.high.any()
    with pytest.raises(ValueError):
        train.features(logs[:, :, :2], obs[:, :, 1], steps, steps)


def test_ordered_heads_shape_pulse_ablation_and_deterministic_update():
    torch = pytest.importorskip("torch")
    g = train.prepare(*toy())
    for v in train.VARIANTS:
        parameters, loss = train.fit(g, v, 1701, epochs=2)
        assert len(loss) == 2 and np.isfinite(loss).all()
        again, h = train.fit(g, v, 1701, epochs=2)
        assert h == loss
        raw, p = train.predict(g.x, v, [parameters, again])
        assert raw.shape == (60, 3, 3, 3) and p.shape == (60, 3)
        assert (np.diff(raw, axis=-1) > 0).all() and ((p > 0) & (p < 1)).all()
        x = g.x.copy()
        x[:, :, -2:] = 0.33
        other, _ = train.predict(x, v, [parameters])
        assert np.array_equal(raw, other) == (v == "pulse")
    torch.manual_seed(7)
    net = train.model("steps")
    outputs = net(torch.from_numpy(g.x))
    outputs[0].retain_grad()
    train.loss(
        outputs, torch.from_numpy(g.y), torch.zeros((60, 3), dtype=torch.bool)
    ).backward()
    grad = outputs[0].grad
    assert grad[:, :, train.DIRECT].abs().sum() > 0
    assert grad[:, :, train.LOW].abs().sum() > 0
    assert grad[:, :, train.HIGH].abs().sum() == 0


def test_calibration_sparsity_signed_residual_and_median_safety():
    g = train.prepare(*toy())
    initial = np.tile(np.array([50.0, 70.0, 100.0]), (60, 3, 1))
    test = initial[:3].copy()
    test[:, train.LOW] = [69, 70, 100]
    y = np.full(60, 70.0)
    q, f = study.calibrate(test, g.ids, initial, y, g.high[:, 0])
    np.testing.assert_array_equal(f, [False, False])
    # Negative score shrinks the interval, retaining an asymmetric median.
    np.testing.assert_allclose(q[:, 0], np.tile([70, 70, 80], (3, 1)))
    assert (q[:, train.LOW, 0] == 70).all()
    q, f = study.calibrate(test, g.ids, initial, y, np.arange(60) < 30)
    assert f[0] and f[1]  # 30 windows but only three people.
    a = study.metrics(np.array([69, 80, 82]), q[:, 0])
    np.testing.assert_array_equal(a[:, 1], [0, 1, 0])
    np.testing.assert_array_equal(a[:, 3], [30, 10, 50])
    np.testing.assert_array_equal(a[:, 4:6], [[1, 0], [0, 0], [0, 1]])


def test_holdout_recalibration_cannot_use_own_label_or_outcome(monkeypatch):
    g = train.prepare(*toy())
    monkeypatch.setattr(train, "restore", lambda *_: [])

    def model(x, *_):
        return np.tile([60.0, 76.0, 85.0], (len(x), 3, 3, 1)), np.full(
            (len(x), 3), 0.25
        )

    monkeypatch.setattr(train, "predict", model)
    before = study.predict(g, "pulse", None, np.ones(3) / 2)
    g.y[g.ids == 2] = 180
    g.high[g.ids == 2] = ~g.high[g.ids == 2]
    after = study.predict(g, "pulse", None, np.ones(3) / 2)
    for a, b in zip(before, after, strict=True):
        np.testing.assert_array_equal(a[g.ids == 2], b[g.ids == 2])
    assert not np.array_equal(before[1], after[1])


def test_cue_is_an_expectation_over_both_realized_states():
    g = train.prepare(*toy())
    high = g.high[:, 0]
    pulse = np.where(high, 120.0, 72.0)
    a = study.metrics(pulse, np.tile([60.0, 70.0, 80.0], (60, 1)))
    b = study.metrics(pulse, np.tile([100.0, 120.0, 140.0], (60, 1)))
    out = study.cue(g.ids, high, a, b)
    assert out["A"]["score"] < 0 and out["B"]["score"] > 0
    assert out["grid"][0]["ppv"] is None
    assert out["grid"][-1]["overall"]["score"] == pytest.approx(b[:, 3].mean())
    v = out["grid"][3]
    assert v["s"] == 0.8 and v["f"] == 0.05
    assert v["ppv"] == pytest.approx(0.8 / 0.85)
    probability = np.where(high, 0.8, 0.05)[:, None]
    for k, expected in zip(
        study.METRICS, (probability * b + (1.0 - probability) * a).mean(0), strict=True
    ):
        assert v["overall"][k] == pytest.approx(expected)
    assert out["threshold_at_80"]["root"] == pytest.approx(
        -0.8 * out["A"]["score"] / out["B"]["score"]
    )
    assert study.switch_point(-1.0, 0.0)["root"] is None
    assert not study.switch_point(-10.0, 1.0)["possible"]
    assert study.cue(g.ids, high & (g.ids < 4), a, b) is None


def test_published_cue_terms_recover_all_reported_grid_results():
    import json
    from hashlib import sha256

    raw = train.RECORD.read_bytes()
    data = json.loads(study.OUT.read_text())
    assert data["fit"] == sha256(raw).hexdigest()
    assert data["protocol"] == json.loads(raw)["protocol"] == train.PLAN
    for key in ("development", "survey", "early", "italy"):
        for horizon in train.MINUTES:
            d = data[key][horizon]
            v = d["cue"]
            if d["eligible"] < 5:
                assert v is None and "high" not in d["steps"]["direct"]
                continue
            for cell in v["grid"]:
                s, f = cell["s"], cell["f"]
                for metric in study.METRICS:
                    estimate = (
                        v["baseline"][metric] + s * v["A"][metric] + f * v["B"][metric]
                    )
                    assert estimate == pytest.approx(
                        cell["overall"][metric], abs=2.1e-6
                    )
                    rate = (1 - s) * v["high_baseline"][metric] + s * v[
                        "high_positive"
                    ][metric]
                    assert rate == pytest.approx(cell["high"][metric], abs=1.5e-6)
            cutoff = v["threshold_at_80"]["root"]
            assert cutoff == pytest.approx(
                -0.8 * v["A"]["score"] / v["B"]["score"], abs=1e-6
            )
