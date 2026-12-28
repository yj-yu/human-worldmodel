"""Regional heat scoring and data contracts. No source workbooks or simulator required."""

import json
import re
import subprocess
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

from tools.evidence import regional_heat as h
from tools.evidence import regional_heat_paper as draft


def test_temperature_windows_are_time_aligned_and_never_filled():
    start = datetime(2023, 2, 7, 12, 30)
    stamps = [start + timedelta(minutes=i) for i in range(41)]
    data = {t: [[i, i * 2]] for i, t in reversed(list(enumerate(stamps)))}
    data[stamps[30]].append([50, 80])
    a = h.timeline(data, start, 41)
    np.testing.assert_allclose(a[30], [40, 70])
    b = h.windows([a])
    np.testing.assert_allclose(b[0], [[30, 58], [33, 66], [38, 76]])
    np.testing.assert_allclose(h.changes(b)[0], [[3, 8], [8, 18]])
    del data[stamps[32]]
    with pytest.raises(ValueError):
        h.timeline(data, start, 41)
    with pytest.raises(ValueError):
        h.windows([a[:-1]])


def test_room_filter_does_not_use_future_air_or_any_skin():
    weather = np.tile([20.0, 24.0, 50.0, 0.2], (60, 1))
    weather[20, 0] = 32
    trial = SimpleNamespace(weather=weather)
    x = h.filtered(trial)
    np.testing.assert_allclose(x[:21], 22)
    np.testing.assert_allclose(x[21], 22 + 6 * (1 - np.exp(-0.1)))
    weather[21:, :] = 500
    np.testing.assert_array_equal(x[:22], h.filtered(trial)[:22])


def test_hold_out_peers_with_the_same_start_and_exclude_other_seasons():
    r = [
        SimpleNamespace(start=i, season="Cool" if i < 2 else "Warm")
        for i in range(4)
        for j in range(4)
    ]
    x = np.ones((16, 2, 3))
    x[..., 2] = 0
    y = x * np.repeat([1.0, 2.0, 3.0, 4.0], 4)[:, None, None]
    y[:, :, 1] *= -1
    estimate = h.out_of_session(r, x, y)
    np.testing.assert_array_equal(estimate[:, 0, 0], np.repeat([2.0, 1.0, 4.0, 3.0], 4))
    np.testing.assert_array_equal(estimate[:, :, 1:], 0)
    y[:4] += 500
    y[8:] += 300
    np.testing.assert_array_equal(estimate[:4], h.out_of_session(r, x, y)[:4])
    with pytest.raises(ValueError):
        h.gain(x, np.full_like(y, np.nan))


def test_mapping_and_signed_errors():
    np.testing.assert_array_equal(h.mapping(np.arange(17)), [2, 6.5, 7.5, 1])
    observations = np.array([[[2.0, 2.0], [4.0, 0.0]], [[2.0, -2.0], [2.0, -2.0]]])
    model = observations.copy()
    model[1] = 0
    model[1, 0, 0] = -2.0
    e = h.errors(observations, {"m": model})["m"]
    assert e["better"] == e["worse"] == 1
    assert e["mae"] == 1.25
    assert e["vs_hold"] == -0.75
    assert e["bias"] == -0.25


def test_two_season_results_reconstruct_from_the_held_out_sessions():
    record = json.loads(h.RESULT.read_text())
    r = record["room"]
    assert r["n"] == 72 and r["doi"] == h.DOIS[h.ROOM]
    for key, v in r["changes"].items():
        means = []
        for season, n in (("Cool", 10), ("Warm", 8)):
            a = r["season"][season]
            assert a["n"] == n * 4
            means += a["session_mae"][key]
            assert a["session_interval"][1] < 0
        assert np.mean(means) == pytest.approx(v["mae"], abs=1.1e-6)
        assert np.mean(v["site_mae"]) == pytest.approx(v["mae"], abs=1.1e-6)
    assert r["changes"]["jos"]["vs_hold"] == pytest.approx(-0.328913)
    assert r["changes"]["jos"]["better"] == 71
    assert r["changes"]["filtered"]["mae"] < r["changes"]["scaled"]["mae"]
    f = record["fan"]
    assert f["n"] == 14 and f["doi"] == h.DOIS[h.FAN]
    assert f["changes"]["filtered"]["worse"] == 14
    assert f["neck"]["local"]["mae"] < f["neck"]["uniform"]["mae"]
    assert f["changes"]["local"]["mae"] > f["changes"]["uniform"]["mae"]


def test_published_air_skin_and_collar_changes_are_aggregated_separately():
    script = (
        h.ROOT / "src/human_worldmodel/studio3d/assets/hwm_regional_heat_data.js"
    ).read_text()
    data = json.loads(script.split("RegionalHeatData=")[1].strip().rstrip(";"))
    assert set(data) == set(h.ARMS) | {"fan"}
    for k, s in data.items():
        assert s["n"] >= 14
        n, m = (21, 4) if k == "fan" else (31, 3)
        assert np.shape(s["air"]) == (n, 4)
        assert np.shape(s["base"]) == (m,)
        for series in ["observed", "p25", "p75", "jos"] + (
            ["local"] if k == "fan" else []
        ):
            a = np.array(s[series])
            assert a.shape == (n, m) and np.isfinite(a).all()
            np.testing.assert_array_equal(a[0], 0.0)
        assert (np.array(s["p25"]) <= np.array(s["p75"])).all()
    f = data["fan"]
    check = json.loads(h.RESULT.read_text())["exploratory_neck"]
    pulses = np.array(f["air"])[:, 3] > 1.0
    assert list(np.arange(30, 131, 5)[pulses]) == check["pulse_endpoints"]
    means = [np.array(f[k])[pulses, 3].mean() for k in ("observed", "local")]
    means.append(np.array(f["collar"])[pulses].mean())
    np.testing.assert_allclose(means, check["mean_change_during_pulses"], atol=0.00006)
    assert check["better_vs_local"] == 12


def test_thermal_node_reference_and_conservation():
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_thermal_network.cjs"))],
        check=True,
        timeout=30,
    )


def test_thermal_regions_follow_articulation_activity_and_local_forcing():
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_regional_heat.cjs"))],
        check=True,
        timeout=60,
    )


def test_thermal_comparison_replays_both_schedules_and_checks_vapor_limits():
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_heat_pair.cjs"))],
        check=True,
        timeout=60,
    )


def test_thermal_paper_reproduces_the_session_errors_and_sensor_traces():
    study, series = draft.load()
    doc = draft.PAPER.read_text(encoding="utf-8")
    assert doc == draft.render()
    assert "default-src 'none'" in doc and "<script" not in doc
    assert "noindex" in doc
    for lang in ("ko", "en"):
        part = doc.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert part.count("<section>") == 4
        assert "../#world/thermal/records" in part
        assert "8518956/tools/evidence/REGIONAL_HEAT_PROTOCOL.md" in part
        for key in ("fan", "room"):
            s = study[key]
            assert s["doi"] in part
            for model in s["changes"].values():
                assert draft.num(model["mae"], 3) in part
        assert draft.num(study["exploratory_neck"]["open"]["mae"], 3) in part
        assert part.count('data-season="Cool"') == 10
        assert part.count('data-season="Warm"') == 8
        lines = re.findall(
            r'<polyline data-session="([^"]+)" data-curve="(\w+)"[^>]*points="([^"]+)"',
            part,
        )
        assert len(lines) == 8
        for condition, key, points in lines:
            xy = np.array(
                [[float(s) for s in point.split(",")] for point in points.split()]
            )
            values = np.asarray(series[condition][key])
            y = values if key == "collar" else values[:, -1]
            low, high = (-2.3, 0.5) if condition == "fan" else (-3, 2.5)
            np.testing.assert_allclose(
                xy[:, 0], np.linspace(31, 318, y.size), atol=0.0051
            )
            np.testing.assert_allclose(
                xy[:, 1], 177 - (y - low) * 145 / (high - low), atol=0.0051
            )
