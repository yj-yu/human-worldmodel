"""Chair transfer timing, visibility and forward-only predictions."""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import chair_controls as C
from tools.evidence import chair_transfer as T


def movement(rate=100):
    t = np.arange(rate * 9) / rate
    down = np.clip((t - 1.8) / 1.2, 0, 1)
    up = np.clip((t - 5.5) / 1.2, 0, 1)
    h = 1 - down + up
    lean = 0.4 * np.sin(h * np.pi)
    a = np.zeros((len(t), 5, 2, 3))
    a[:, :, :, 0] = [0.1, -0.1]
    a[:, 0, :, 1] = -0.3 * (1 - h[:, None])
    a[:, 0, :, 2] = 0.56 + 0.39 * h[:, None]
    a[:, 1, :, 1] = a[:, 0, :, 1] + 0.46 * np.sin(lean[:, None])
    a[:, 1, :, 2] = a[:, 0, :, 2] + 0.46 * np.cos(lean[:, None])
    a[:, 2, :, 2] = 0.08
    a[:, 3:, :, 2] = 0.03
    a[:, 3, :, 1] = -0.04
    a[:, 4, :, 1] = 0.22
    return a


@pytest.mark.parametrize("rate", [100, 200])
def test_two_way_transfer_and_crossing_times(rate):
    a = movement(rate)
    counts = Counter()
    up, down = T.shapes(a, rate, counts)
    assert counts == {"rise": 1, "lower": 1}
    np.testing.assert_allclose(up.curves, down.curves[:, ::-1], atol=1e-9)
    np.testing.assert_allclose(up.curves[0, [25, 50, 75], 0], [10, 50, 90])
    np.testing.assert_allclose(
        T.minimum_jerk()[0, [25, 50, 75], 0], [10, 50, 90], atol=0.001
    )
    np.testing.assert_allclose(up.duration, [1.92])
    assert up.curves[0, 50, 2] == pytest.approx(np.rad2deg(0.4), abs=0.06)
    rotated = a.copy()
    rotated[:, :, :, 0], rotated[:, :, :, 1] = -a[:, :, :, 1], a[:, :, :, 0]
    np.testing.assert_allclose(T.state(a), T.state(rotated))
    # One hidden heel should not affect the other complete foot.
    rotated[:, 3, 0, :] = np.nan
    np.testing.assert_allclose(T.state(a), T.state(rotated))
    assert np.isnan(T.state(rotated, strict=True)).all()


def test_only_short_internal_gaps_are_filled_for_offline_shapes():
    a = movement()
    a[2:12, 3, 0, :] = np.nan
    a[140:151, 2, 1, :] = np.nan
    a[:2, 4, 0, :] = np.nan
    smoothed = T.smooth(a, 100)
    assert np.isfinite(smoothed[6, 3]).all()
    assert np.isnan(smoothed[144, 2, 1]).all()
    assert np.isnan(smoothed[0, 4, 0]).all()
    assert T.shapes(np.full_like(a, np.nan), 100, Counter()) is None
    assert T.shapes(a[:120], 100, Counter()) is None


def test_no_future_frame_or_held_out_outcome_changes_forecast_inputs_or_fit():
    a = movement()
    row = T.windows(a, 100)
    assert row.inputs.shape == (171, 20)
    assert C.height(row).inputs.shape == (171, 5)
    np.testing.assert_allclose(row.inputs[:, 0], a[20:-25:5, 0, 0, 2])
    t = 240
    last = t // 5 - 4
    # Change every height strictly after the decision, including the label.
    a[t + 1 :, :2, :, 2] += 0.02
    changed = T.windows(a, 100)
    np.testing.assert_allclose(changed.inputs[: last + 1], row.inputs[: last + 1])
    assert changed.targets[last] - row.targets[last] == pytest.approx(0.02)
    fitted = T.fit(T.without([row, changed], 1, False))
    changed.targets[:] = np.nan
    replay = T.fit(T.without([row, changed], 1, False))
    assert fitted[0] == replay[0]
    np.testing.assert_array_equal(fitted[1], replay[1])
    # Duplicating every window within one person preserves their total weight.
    other = T.windows(a, 100)
    duplicate = T.Forecast(
        *[np.concatenate([v, v]) for v in (other.inputs, other.targets, other.velocity)]
    )
    b, u = T.fit([row, duplicate])
    c, v = T.fit([row, other])
    assert b == pytest.approx(c)
    np.testing.assert_allclose(u, v, atol=1e-10)


def test_paired_shape_and_forecast_reports_use_distinct_people_and_denominators():
    here = Path(T.__file__).parent
    result = json.loads((here / "chair_results.json").read_text())
    controls = json.loads((here / "chair_controls.json").read_text())
    assert result["comfi"]["shape"]["scored"] == {"rise": 154, "lower": 154}
    external = result["miar"]
    assert external["shape"]["people"] == 11
    a, b = external["shape"]["direction_minus_pooled_lean"]["ci95"]
    assert a < 0 < b
    for key, r in result.items():
        check = controls[key]
        total = check["all"]["windows"]
        assert total == check["moving"]["windows"] + check["other"]["windows"]
        assert check["other"]["windows"] == sum(
            check[s]["windows"] for s in ["other_25mm", "other_under_25mm"]
        )
        for group, metrics in r["forecast"].items():
            assert metrics["windows"] == check[group]["windows"]
            assert metrics["people"] == check[group]["people"]
            assert metrics["mae_mm"]["ridge"] == check[group]["mae_mm"]["full"]
    assert external["forecast"]["moving"]["people"] == 12
    assert external["forecast"]["moving"]["windows"] == 1524
    assert (
        controls["miar"]["other"]["mae_mm"]["hold"]
        < controls["miar"]["other"]["mae_mm"]["full"]
    )


def test_chair_browser_coefficients_and_published_figure():
    from tools.evidence import chair_motion as M

    js = M.ASSET.read_text()
    record = json.loads(js.split("ChairMotion = ", 1)[1].strip().removesuffix(";"))
    assert M.script(record) == js
    assert record["people"] == 18
    assert len(record["forecast"]["weights"]) == 20
    for direction in T.DIRECTIONS:
        r = record[direction]
        assert r["count"] == 154
        assert 1 < r["seconds"] < 1.5
        for key in T.CHANNELS:
            assert len(r[key]) == 101 and np.isfinite(r[key]).all()
    assert record["rise"]["height"][25] == 10
    assert record["lower"]["height"][25] == 90
    metrics = json.loads((M.HERE / "chair_controls.json").read_text())["miar"]
    assert M.plot(record, metrics) == (M.HERE / "chair.svg").read_text()
