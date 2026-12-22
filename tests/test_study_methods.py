"""Check aggregate calculations with synthetic series. No study downloads in CI."""

from __future__ import annotations

import runpy
import shutil
from math import isnan, nan
from pathlib import Path

import pytest

gas = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/evidence/gas_exchange.py"))
ending_mean, predict, verify = gas["ending_mean"], gas["predict"], gas["verify"]


def test_irregular_observations_and_clipped_window() -> None:
    # Mean of y=2t+1 on [7,127], with t=7 between observations.
    time = [0, 13, 24, 29, 47, 64, 80, 97, 114, 127]
    assert ending_mean(time, [2 * t + 1 for t in time]) == pytest.approx(135)


def test_short_recordings_and_missing_intervals() -> None:
    time = list(range(0, 121, 10))
    readings = [12.0] * len(time)
    readings[1] = nan
    assert ending_mean(time, readings) == pytest.approx(12)
    readings[3] = nan
    assert isnan(ending_mean(time, readings))
    assert isnan(ending_mean([0, 10, 60, 80, 100, 120], [1.0] * 6))
    assert ending_mean([0, 10, 30, 50, 70, 90], [1.0] * 6) == 1.0
    for invalid in ([], [4, 3], [1, 1], [0, 1, nan]):
        with pytest.raises(ValueError):
            ending_mean(invalid, [1] * len(invalid))


def test_no_implicit_download_or_unverified_input(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        verify(tmp_path)


@pytest.mark.skipif(shutil.which("node") is None, reason="Node is needed for simulation")
def test_gas_exchange_anchor_uses_only_resting_pulse() -> None:
    low, high = predict([[60, 4, 55], [60, 4, 85]])
    assert low["hr"] > high["hr"] > 0
    assert low["breaths"] == high["breaths"]
    assert low["oxygen"] == high["oxygen"]
    assert low["oxygen"] == pytest.approx(6.65, abs=0.03)


def test_standard_meal_timestamps_preserve_pairs(tmp_path: Path) -> None:
    from datetime import datetime, timedelta

    study = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/evidence/transfer.py"))
    window = study["window"]
    now = datetime(2023, 1, 3, 7, 30)
    readings = [(now + timedelta(minutes=t), 90 + t) for t in range(0, 181, 5)]
    # Origin 30, baseline median at 20, then readings at 45...150.
    expected = list(range(25, 131, 15))
    assert window(readings[::-1]) == expected
    assert window(readings[1:]) is None
    assert window(readings[:9] + readings[10:]) is None
    assert window(readings + [(readings[9][0], "NA")]) == expected
    assert window(readings + [(readings[9][0], 145)])[0] == 30
    bad = tmp_path / "unverified.tsv"
    bad.write_text("not the pinned public archive", encoding="utf-8")
    with pytest.raises(ValueError):
        list(study["windows"](bad))


def test_external_comparison_equal_weight_per_participant() -> None:
    pytest.importorskip("numpy")
    study = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/evidence/transfer.py"))
    first = [("A", "example", [10.0] * 8)]
    others = [(str(i), "example", [0.0] * 8) for i in range(4)]
    simulations = {"example": [[1.0] * 8, [2.0] * 8]}
    one = study["summarize"](first + others, simulations)
    more = study["summarize"](first * 5 + others, simulations)
    assert one["meals"] == 5 and more["meals"] == 9
    assert one["mae_mg_dl"] == more["mae_mg_dl"] == 2.6
    assert one["difference_mg_dl"] == more["difference_mg_dl"] == 0.6
    assert one["paired_interval"] == more["paired_interval"]
    with pytest.raises(ValueError):
        study["summarize"](others, simulations)


ergometry = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/evidence/ergometry.py"))


def test_ergometer_inputs_are_pinned_and_paired(tmp_path: Path) -> None:
    wrong = tmp_path / "wrong.xml"
    wrong.write_text("<table />", encoding="utf-8")
    with pytest.raises(ValueError, match="version"):
        ergometry["stockholm"](wrong)
    compare = ergometry["comparison"]
    with pytest.raises(ValueError):
        compare([1, 2], [1])
    assert compare([0.5, 2], [1, 1]) == {
        "observed": 1.25, "model": 1.0, "bias": -0.25, "mae": 0.75
    }


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required for the real solver")
def test_cycling_demand_and_reserve_are_distinct() -> None:
    result = ergometry["predict"]([
        {"age": 32, "kg": 72, "watts": 100},
        {"age": 32, "kg": 72, "watts": 100, "rpm": 50},
        {"age": 32, "kg": 46, "watts": 200},
    ])
    assert result[0]["demand"] == pytest.approx(1.584)
    assert result[1]["demand"] == pytest.approx(1.4004)
    assert result[0]["respiratory_change"] > result[1]["respiratory_change"] > 0
    assert [entry["capped"] for entry in result] == [False, False, True]
    assert result[2]["demand"] > result[2]["minute6"]


def test_cycling_bootstrap_resamples_people_with_all_stages() -> None:
    pytest.importorskip("numpy")
    # If the two stages were sampled independently, the limits would be 1 and 3.
    assert ergometry["interval"]([(1, -1), (1, 3)]) == [2, 2]
    assert ergometry["interval"]([(1, -1), (1, 3), (2, 8)]) == [2, 8]


def test_fitness_extraction_validates_source_and_rows(tmp_path: Path) -> None:
    module = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/evidence/fitness.py"))
    path = tmp_path / "other.xml"
    path.write_bytes(b"<article/>")
    with pytest.raises(ValueError, match="PMC6947150"):
        module["healthy_groups"](path)
    value = module["value"]
    assert value("42.0 ± 5.0", "170") == {"mean": 42, "sd": 5, "n": 170}
    for cell in ("42.3", "12 ± 0", "nan ± 4", "35 ± inf"):
        with pytest.raises(ValueError):
            value(cell, "16")


def test_chamber_retains_both_visits_and_excludes_incomplete_workloads() -> None:
    module = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/evidence/heat.py"))
    row = [1, 170, 65] + [1] * 97
    row[54:60] = [50, 55, 70, 72, 90, 100]
    row[75:81] = [300, 301, 350, 351, 400, 401]
    pairs = module["visits"](tuple(row))
    assert [inputs["power"] for inputs, _ in pairs] == [[50, 70, 90], [55, 72, 100]]
    assert [obs["required"] for _, obs in pairs] == [[300, 350, 400], [301, 351, 401]]
    assert all("required" not in inputs for inputs, _ in pairs)
    row[59] = 49
    assert module["visits"](tuple(row)) == []
    row[59] = None
    assert module["visits"](tuple(row)) == []
    pytest.importorskip("numpy")
    assert module["interval"]([-5, -5, -5]) == [-5, -5]


def test_coffee_figure_uses_irregular_trapezoids_and_verifies_pdf(tmp_path: Path) -> None:
    module = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/evidence/coffee.py"))
    hours = [m / 60 for m in module["MINUTES"]]
    assert module["auc"](hours) == pytest.approx(72)
    with pytest.raises(ValueError):
        module["auc"]([0, 1])
    invalid = tmp_path / "wrong.pdf"
    invalid.write_bytes(b"not the expected article")
    with pytest.raises(ValueError, match="PMC3603218"):
        module["digitize"](invalid)
    if shutil.which("node"):
        standard, fast = module["simulate"](58.86, 96.34, 1)
        assert len(standard) == len(fast) == 721
        assert standard[0] == fast[0] == 0
        assert max(range(721), key=standard.__getitem__) == 81
        assert max(range(721), key=fast.__getitem__) == 39


def test_sweat_pad_statistics_and_infrared_summary_are_distinct(tmp_path: Path) -> None:
    r = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/evidence/regions.py"))
    assert r["absolute"](["15", "83.5", "42", "51.3", "15.7"]) == [15, 83.5, 42, 51.3, 15.7]
    assert r["skin"]("35.1 ± 0.5*#") == [35.1, 0.5]
    for invalid in ("35.1", "35.1 ± 4 °C", "50.0 ± 0.3"):
        with pytest.raises(ValueError):
            r["skin"](invalid)
    for invalid in ("0", "99", "nan"):
        with pytest.raises(ValueError):
            r["absolute"](["15", "83.5", invalid, "51.3", "15.7"])
    p = tmp_path / "unverified.docx"
    p.write_bytes(b"wrong revision")
    with pytest.raises(ValueError, match="supplement"):
        r["evaluate"](p, p)


def test_circulation_tables_validate_stages_units_and_sources(tmp_path: Path) -> None:
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    lab = runpy.run_path(str(tools / "circulation.py"))
    arm = runpy.run_path(str(tools / "upright.py"))
    assert lab["measurements"]("2,299 (297)", 1000) == [2.299, 0.297]
    assert lab["measurements"]("136 (10)‡†") == [136, 10]
    with pytest.raises(ValueError):
        lab["measurements"]("98 (90–100)")
    p = tmp_path / "different"
    p.write_bytes(b"different release")
    for func in (lab["cohorts"], arm["read"]):
        with pytest.raises(ValueError, match="Expected"):
            func(p)
    assert "hr" not in arm["COLUMNS"]


@pytest.mark.skipif(shutil.which("node") is None, reason="Node is needed for simulation")
def test_cycle_summaries_use_different_windows_and_quantities() -> None:
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    lab = runpy.run_path(str(tools / "circulation.py"))
    arm = runpy.run_path(str(tools / "upright.py"))
    person = {"age": 26, "height": 170, "mass": 72}
    low, high = arm["predict"]([person])[0]
    assert 0 < low["oxygen"] < high["oxygen"] < 2
    assert high["flow"] == pytest.approx(5 * high["oxygen"])
    cool, hot = lab["predict"]([{"person": person, "power": 100, **room} for room in lab["ROOMS"]])
    assert cool["oxygen"] == pytest.approx(hot["oxygen"])
    assert cool["oxygen"] > high["oxygen"] + 0.25
    assert hot["hr"] > cool["hr"]
    assert hot["flow"] > cool["flow"]


@pytest.mark.skipif(shutil.which("node") is None, reason="Node is needed for simulation")
def test_prior_breathing_only_uses_50_w_rise(monkeypatch: pytest.MonkeyPatch) -> None:
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    check = runpy.run_path(str(tools / "ventilation.py"))
    case = {"mass": 70, "age": 30, "power": 100, "duration": 5}
    ref, raised = check["predict"]([
        {**case, "rest": 14, "active": 18},
        {**case, "rest": 14, "active": 26},
    ])
    assert ref["baseline"] == raised["baseline"]
    assert raised["adjusted"] - ref["adjusted"] == pytest.approx(3.995, abs=0.001)
    with pytest.raises(ValueError, match="Independent"):
        check["score"]([], 50, 5)
    pytest.importorskip("numpy")
    assert check["paired"]([4.0, -2.0], [2.0, 0.0]) == {
        "difference": -2.0, "interval": [-2.0, -2.0], "improved": 2,
    }


def test_evaporation_rate_limits_and_secretion_lag() -> None:
    model = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/evidence/cooling.py"))
    rates, stages = model["rates"], model["stages"]
    assert rates(0, 0, 1.8) == (0, 0)
    assert rates(200, 400, 2) == pytest.approx((200 / 0.875 * 3600 / 2426, 251.4))
    assert rates(200, 200, 2)[0] == pytest.approx(400 * 3600 / 2426)
    cap = 2 * 400 * 3600 / 2426
    assert rates(300, 0, 2)[0] == rates(300, 50, 2)[0] == cap
    with pytest.raises(ValueError):
        rates(200, 400, 0)
    hot = {"area": 2, "required": 200, "capacity": 400}
    cool = {"area": 2, "required": 0, "capacity": 400}
    together = stages([hot], [60])
    parts = stages([hot, hot, cool], [5, 55, 180])
    assert 0 < parts["lagged"][-1] < parts["lagged"][1]
    assert parts["linear"][-1] == 0
    for key in ("lagged", "linear"):
        assert sum(parts[key][:2]) == pytest.approx(together[key][0])
    assert sum(parts["lagged"]) == pytest.approx(rates(200, 400, 2)[0], rel=1e-6)


transit = runpy.run_path(
    str(Path(__file__).resolve().parents[1] / "tools/evidence/transit.py")
)


def test_mri_means_distinct_from_trace_and_unverified_inputs(tmp_path: Path) -> None:
    table = """<article><table-wrap><tr><td>Aortic length (cm)</td>
        <td>10 ± 1</td><td>11.9 ± 2.2</td></tr></table-wrap>
        <table-wrap><tr><th>Method</th></tr>
        <tr><th>&lt;50 years old (n=44)</th><td>3 ± 1</td><td>4 ± 2</td><td>6 ± 3</td></tr>
        <tr><th>≥50 years old (n=27)</th><td>7 ± 2</td><td>8 ± 3</td><td>9 ± 4</td></tr>
        </table-wrap></article>"""
    result = transit["population"](table.encode())
    assert result["millimetres"] == [119, 22]
    assert result["groups"][1] == {"n": 27, "speeds": [[7, 2], [8, 3], [9, 4]]}
    with pytest.raises(ValueError, match="age groups"):
        transit["population"](table.replace("n=44", "n=46").encode())
    material = tmp_path / "wrong.xml"
    material.write_text(table)
    with pytest.raises(ValueError, match="PMC4518708"):
        transit["build"](material, material)


def test_mri_digital_trace_sign_and_missing_points() -> None:
    np = pytest.importorskip("numpy")
    image = np.zeros((480, 800, 3), dtype=np.uint8)
    image[167:169, 124:766, 2] = 255
    image[401:403, 124:766, 0] = 255
    assert transit["trace"](image, 0, True, 27) == [250] * 59
    assert transit["trace"](image, 0, False, 27) == [-25] * 59
    image[:, 150:170] = 0
    with pytest.raises(ValueError, match="bridge"):
        transit["trace"](image, 0, True, 27)


def test_treadmill_pressure_resamples_people_without_splitting_stages(monkeypatch) -> None:
    np = pytest.importorskip("numpy")
    pytest.importorskip("pandas")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    calc = runpy.run_path(str(tools / "pressure.py"))
    obs = np.array([[125, 160], [133, 168]])
    result = calc["compare"](obs, obs + [[0, 10], [10, 0]], obs - 8)
    assert result["mae"] == 5
    assert result["difference"] == -3
    assert result["interval"] == [-3, -3]  # both participants improved equally
    assert result["improved"] == 2
    with pytest.raises(ValueError, match="Paired stage arrays"):
        calc["compare"](obs, obs[:, 1:], obs - 8)
    if shutil.which("node"):
        assert calc["framingham"]() == [8.75, 2.94]


@pytest.mark.parametrize("rows", [24, 32])
def test_registered_ventricle_surfaces_are_congruent_and_measure_known_volumes(rows) -> None:
    np = pytest.importorskip("numpy")
    source = Path(__file__).resolve().parents[1] / "tools/evidence/ventricle.py"
    lv = runpy.run_path(str(source))
    indices, cells = lv["grid"](rows), lv["triangles"](rows)
    assert indices.shape == (2, 48 * rows + 1)
    assert len(np.unique(indices)) == indices.size
    assert cells.shape == (48 * (2 * rows - 1), 3)
    assert cells.max() == indices.shape[1] - 1
    # 48-sided cone, base at y=0, apex at y=-60. Compare against the
    # analytic polygon area times h/3 rather than another tetrahedron sum.
    a = 2 * np.pi * np.arange(48) / 48
    t = np.arange(1, rows + 1)[:, None] / rows
    surface = np.stack((25 * t * np.cos(a), 60 * (t - 1) + a * 0, 25 * t * np.sin(a)), axis=2)
    points = np.vstack(([0, -60, 0], surface.reshape(-1, 3)))
    expected = 24 * 25**2 * np.sin(2 * np.pi / 48) * 20 / 1000
    assert abs(lv["volume"](points, cells)) == pytest.approx(expected)
    surfaces = np.stack((points, points * 1.1))
    aligned = lv["register"](surfaces[:, :, [2, 0, 1]] + [27, -4, 120])
    assert np.allclose(surfaces, aligned)
    assert abs(lv["volume"](aligned[1], cells)) == pytest.approx(expected * 1.1**3)
    assert lv["mean_sd"]("− 5.93 ± 3.82") == [-5.93, 3.82]


def test_exercise_ef_protocol_anchors_caps_and_weights_by_paper() -> None:
    source = Path(__file__).resolve().parents[1] / "tools/evidence/ef_response.py"
    method = runpy.run_path(str(source))
    shift, compare = method["ef_shift"], method["compare"]
    assert shift(-5) == shift(0) == 0
    assert shift(47) == shift(120) == pytest.approx(7.52)
    with pytest.raises(ValueError):
        shift(nan)
    a, b = method["CANDIDATES"][:2]
    rows = [(a, "one", 60, 61, 85, 65), (a, "two", 60, 61, 85, 65), (b, "x", 70, 58, 95, 58)]
    result = compare(rows)
    assert result["fixed"] == result["conditioned"] == 2
    assert compare(rows, extended=True) is None
    assert compare([(a, "hi", 60, 60, 120, 70)], extended=True)["conditioned"] == pytest.approx(2.48)
    second = [(method["FOLLOW_UP"][0], "pilot", 65, 54, 95, 60)]
    assert compare(second, follow_up=True)["conditioned"] == pytest.approx(1.2)
    with pytest.raises(ValueError):
        compare(second)
    with pytest.raises(ValueError):
        compare(rows, follow_up=True)


def test_ventilation_comparison_averages_errors_within_person(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    study = runpy.run_path(str(tools / "breath_volume.py"))
    assert study["values"]("1.30 ± 0.6 *") == [1.3, 0.6]
    with pytest.raises(ValueError):
        study["values"]("1.30 (0.6)")
    path = tmp_path / "study.xml"
    path.write_text("<wrong/>")
    with pytest.raises(ValueError):
        study["imaging"](path)
    pytest.importorskip("numpy")
    # Subject A has opposite errors that must not cancel. Subject B has
    # only one observation and gets the same weight as subject A.
    check = study["summarize"]([("A", (10, 0, 7)), ("A", (10, 0, 13)), ("B", (4, 0, 9))])
    assert check["n"] == 2 and check["count"] == 3
    assert check["mae"] == 4 and check["fixed"] == 7 and check["bias"] == 2.5
    assert check["interval"] == [-7.0, 1.0] and check["improved"] == 1


def test_meal_walking_contrasts_keep_the_pre_walk_offset(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    study = runpy.run_path(str(tools / "postmeal.py"))
    series = study["series"]
    assert series(60, 10, [60, 50, 40, 30, 20, 10, 20, 30, 40]) == [4, 5, 6, 7, 8, 9, 8, 7, 6]
    with pytest.raises(ValueError):
        series(60, 10, [60] * 8)
    observed = [[90] * 9, [92, 95, 70, 80, 100, 90, 90, 90, 90]]
    fixed = [[86] * 9, [86] * 9]
    score = study["score"](observed, fixed)
    assert score["zero"] == score["mae"] == pytest.approx(40 / 7)
    assert score["bias"] == pytest.approx(20 / 7)
    assert score["fasting"] == 2 and score["at15"] == 5
    assert score["early"] == -15 and score["late"] == 2
    assert score["peak"] == 8 and score["area"] == pytest.approx(-3.75)
    assert study["score"](observed, fixed, baseline=True)["early"] == -17
    for bad in ([[], []], [[90] * 9, [float("nan")] * 9]):
        with pytest.raises(ValueError):
            study["contrast"](bad)
    (tmp_path / "oa8912639.xml").write_text("<wrong/>")
    with pytest.raises(ValueError):
        study["extract"](tmp_path)


def test_postmeal_transfer_takes_differences_after_scoring_each_visit(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    study = runpy.run_path(str(tools / "walk_transfer.py"))
    assert study["differences"]([102, 98, 105]) == [-4, 3]
    lag = study["lag"]
    assert lag([90] * 121) == [90] * 121
    assert lag([90] + [100] * 120)[10] == pytest.approx(96.32120559)
    control = [90] * 121
    a, b = [100] * 121, [80] * 121
    # Peaks occur at different times. Include both endpoints, counting
    # their contributions to the area with half the interior weight.
    control[0], a[10], b[120] = 103, 113, 93
    traces = [control, a, b]
    stat = study["endpoints"](traces, 10)
    assert stat == {"mean": [10, -10], "peak": [10, -10], "area": [1265, -1200]}
    assert study["endpoints"](traces, 5, filtered=True)["mean"][0] < 10
    for curve in ([], b[:-1], b + [1], b[:-1] + [nan]):
        with pytest.raises(ValueError):
            study["endpoints"]([control, a, curve], 10)
    (tmp_path / "oa12216464.xml").write_text("<wrong/>")
    with pytest.raises(ValueError):
        study["fingertip"](tmp_path)



def test_glucose_drink_positions_and_paired_contrasts(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    test = runpy.run_path(str(tools / "drinks.py"))
    read = test["columns"]
    assert read([(151.2, "5.5"), (252.7, "4.2")]) == {0: 5.5, 2: 4.2}
    for bad in [[(151.2, "nan")], [(151.2, "1"), (151.1, "2")], [(160, "1")], [(760, "2")]]:
        with pytest.raises(ValueError):
            read(bad)
    (tmp_path / "oa4778796.xml").write_text("<wrong/>")
    with pytest.raises(ValueError):
        test["participants"](tmp_path)
    pytest.importorskip("numpy")
    # Two visits by A count as much as one by B, even with opposite signs.
    score = test["compare"]
    a = score([4, -4], [[4, -4], [5, -5], [6, -6], [0, 0]])
    b = score([0, 0], [[5, 5], [1, 1], [0, 0], [4, 4]])
    result = test["summarize"]([("A", a), ("A", a), ("B", b)])
    assert result["n"] == 2 and result["visits"] == 3
    assert result["meal"] == 2.5 and result["liquid"] == 1
    assert result["bias"] == 0.5 and result["improved"] == 1
    assert result["interval"] == [-4, 1]


def test_gastric_half_time_and_graph_marker(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    test = runpy.run_path(str(tools / "gastric.py"))
    assert test["numbers"]("82,7 ± 4,6 (75.1%)") == [82.7, 4.6, 75.1]
    assert test["half"]([800, 600, 200]) == 180
    with pytest.raises(ValueError):
        test["half"]([800, 500])
    (tmp_path / "oa13499749.xml").write_text("<wrong/>")
    with pytest.raises(ValueError):
        test["volumes"](tmp_path)

    class Marker:
        def getpixel(self, where):
            x, y = where
            ink = abs(x - 21) == abs(y - 84) <= 8 or y == 64
            return (0 if ink else 230,)

    assert test["cross"](Marker(), 19, 50, 95) == 84
    with pytest.raises(ValueError):
        test["cross"](Marker(), 19, 50, 72)


def test_sleep_cassette_epoch_alignment_and_spectral_power(monkeypatch: pytest.MonkeyPatch):
    np = pytest.importorskip("numpy")
    pytest.importorskip("scipy")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    m = runpy.run_path(str(tools / "sleep.py"))
    header = bytearray(b" " * 512)
    header[176:184] = b"23.59.30"
    header[184:197] = b"512     EDF+C"
    header[252:256] = b"1   "
    events = (
        b"+0\x14\x14\0+0\x1530\x14Sleep stage W\x14\x00"
        b"+30\x1560\x14Sleep stage 2\x14\x00+90\x1530\x14Movement time\x14\x00"
    )
    if len(events) % 2:
        events += b"\x00"
    header[472:480] = str(len(events) // 2).encode().ljust(8)
    assert m["epoch_index"](header, 30) == 2
    assert m["annotations"](bytes(header) + events) == "W22M"
    with pytest.raises(ValueError):
        m["annotations"](bytes(header) + events.replace(b"+90", b"+60"))

    # One 60-second PSG record, two 30-second epochs per channel.
    psg = bytearray(b" " * 2048)
    psg[184:192] = b"2048    "
    psg[236:256] = b"1       60      7   "
    psg[256:288] = b"EEG Fpz-Cz      EEG Pz-Oz       "
    for start, values in [
        (96, ["uV", "uV"]), (104, [-200, -100]), (112, [200, 100]),
        (120, [-2000, -1000]), (128, [2000, 1000]),
        (216, [6000, 6000, 6000, 60, 60, 60, 60]),
    ]:
        pos = 256 + start * 7
        for value in values:
            psg[pos : pos + 8] = str(value).encode().ljust(8)
            pos += 8
    samples = np.zeros(18240, dtype="<i2")
    wave = np.arange(3000) * (2 * np.pi / 100)
    samples[:3000] = np.rint(200 * np.sin(2 * wave))
    samples[3000:6000] = np.rint(200 * np.sin(10 * wave))
    samples[6000:9000] = samples[:3000]
    samples[6731] = 1000
    records, bounds = m["eeg_records"](bytes(psg) + samples.tobytes())
    assert records.shape == (2, 2, 3000)
    assert m["power"](records[:, 0], bounds[0]) == pytest.approx([200, 0], abs=0.35)
    assert np.isnan(m["power"](records[:, 1], bounds[1])).all()
    with pytest.raises(ValueError):
        m["eeg_records"](bytes(psg) + samples.tobytes()[:-1])


def test_sleep_cassette_windows_and_equal_person_weight(monkeypatch: pytest.MonkeyPatch):
    np = pytest.importorskip("numpy")
    pytest.importorskip("scipy")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    m = runpy.run_path(str(tools / "sleep.py"))
    seq = ("2" * 30 + "R" * 210) * 3
    power = np.repeat([100.0, 80.0, 50.0], 240)
    drive = np.repeat([0.8, 0.4, 0.2], 240)
    power[30:240] = 2000
    windows = m["window_stats"](power, seq, drive)
    np.testing.assert_allclose(windows, [[0.8, 0.5], [0.5, 0.25]])
    power[0] = np.nan
    assert m["window_stats"](power, seq, drive) is None
    with pytest.raises(ValueError):
        m["window_stats"](power, seq[:-1] + "M", drive)
    night = np.array([[1.0, 1.0], [0.5, 0.25]])
    exact = np.array([[0.5, 0.25], [0.5, 0.25]])
    assert m["estimate"]({0: [night, night], 2: [exact]}) == 0.5


def test_sleep_cassette_score_uses_paired_losses_and_protects_small_cells(monkeypatch: pytest.MonkeyPatch):
    np = pytest.importorskip("numpy")
    pytest.importorskip("scipy")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    m = runpy.run_path(str(tools / "sleep.py"))
    high = np.array([[1.2, 1.2], [0.7, 0.7]])
    low = np.array([[0.2, 0.2], [0.7, 0.7]])
    fixed = np.full((2, 2), 0.7)
    errors = m["scores"]({0: [high, low], 1: [fixed]})
    assert errors["bias"][1] == 0.0
    assert errors["mae"][1] == 25.0
    assert errors["improved"][1] == 0

    spectrum = np.full((2, 720, 20), 10.0)
    spectrum[0, :11] = np.nan
    spectrum[1, :10] = np.nan
    seq = ("4" * 10 + "R" * 10) * 36
    a = m["night_profile"](seq, spectrum)
    b = m["night_profile"](seq, np.full_like(spectrum, 10.0))
    assert np.isnan(a[1][0, 0, 0]) and a[1][1, 0, 0] == 10.0
    tracks = {i: [b] for i in range(10)}
    ages = dict.fromkeys(tracks, 65)
    tracks[0] = [a]
    with pytest.raises(ValueError, match="contributors"):
        m["cohort"](tracks, ages, 25, 101)
    tracks[0].append(b)
    values = m["cohort"](tracks, ages, 25, 101)
    assert values["nights"] == 11
    assert values["stage"][0] == [0, 0, 0, 50, 50]
    assert values["bands"][0][0][0] == 100


def test_sleep_glucose_uses_reported_auc_and_repeated_control_changes(
    monkeypatch: pytest.MonkeyPatch,
):
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    study = runpy.run_path(str(tools / "sleep_glucose.py"))
    times = study["TIMES"]
    trapz = study["trapz"]
    assert trapz(times, times) == 7200
    with pytest.raises(ValueError):
        trapz(times, [0, 15, 30, 30, 120])
    with pytest.raises(ValueError):
        trapz([1, float("nan")], [0, 120])
    cells = ["B2", "600.3", "10", "580,620"] + ["5", ".2", "4.6,5.4"] * 5
    val = study["estimates"](cells, "B2", 1.1)
    assert val["auc"] == 600.3 and val["curve"] == [5.0] * 5
    with pytest.raises(ValueError):
        study["estimates"](cells, "M25", 1)
    with pytest.raises(ValueError):
        study["estimates"](["B2", "610", *cells[2:]], "B2", 1)
    with pytest.raises(ValueError):
        study["estimates"]([*cells[:-1], "5.1,5.4"], "B2", 1)
    arms = [
        {"g": [{"auc": v} for v in a]}
        for a in [[10, 15, 18], [25, 32, 32], [50, 54, 64]]
    ]
    model = [{"g": {"auc": v}} for v in (9, 10)]
    result = study["contrasts"](arms, model, "g")
    assert result == {
        "adjusted": [2, -1, -1, 6],
        "model": 1,
        "maeZero": 2.5,
        "maeModel": 2.5,
    }


def test_level_walking_pairs_average_within_people_first(
    monkeypatch: pytest.MonkeyPatch,
):
    pd = pytest.importorskip("pandas")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    m = runpy.run_path(str(tools / "cadence.py"))
    # One person with three easy bouts and another with one large error.
    df = pd.DataFrame(
        {
            "ID": [1, 1, 1, 2],
            "y": [90] * 4,
            "a": [89, 91, 90, 110],
            "b": [85, 85, 82, 89],
        }
    )
    result = m["score"](df, "y", "a", "b")
    assert result["mae"] == 10.33
    assert result["reference"] == 3.5
    assert result["improved"] == 1
    assert result["bias"] == 10.0
    assert result["ci"] == [-5.33, 19.0]


def test_gait_force_stride_detection_and_file_screening(
    monkeypatch: pytest.MonkeyPatch,
):
    np = pytest.importorskip("numpy")
    pytest.importorskip("scipy")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    m = runpy.run_path(str(tools / "cadence.py"))
    signal = m["belt_signal"]
    t = np.arange(60_000)
    weight = 700.0
    # Each stride is 1200 ms, stance 60%, with opposite foot offset.
    contact = np.stack([((t + offset) % 1200) < 720 for offset in [0, 600]], axis=1)
    force = contact * weight / np.sum(contact, axis=1)[:, None]
    out = signal(force, weight)
    for k in (0, 1):
        cycles = m["belt_strides"](out[:, k])
        assert len(cycles) >= 40
        assert np.allclose(cycles[:, 2] - cycles[:, 0], 1200, atol=1)
        assert np.allclose(cycles[:, 1] - cycles[:, 0], 720, atol=36)
    assert signal(force * 2, weight) == "mean"
    assert (
        signal(np.column_stack([force.sum(axis=1), np.zeros(len(t))]), weight)
        == "balance"
    )
    assert signal(force[:7000], weight) == "short"
    assert (
        signal(force * np.where(t % 2 == 0, 1.5, 0.5)[:, None], weight) == "variability"
    )
    force[0, 1] = np.nan
    assert signal(force, weight) == "missing"
    assert m["belt_strides"](np.zeros(3000)).shape == (0, 3)
    assert len(m["belt_strides"]((t % 1200 < 300).astype(float))) == 0


def test_walking_pulse_keeps_only_stable_consecutive_codes(
    monkeypatch: pytest.MonkeyPatch,
):
    pd = pytest.importorskip("pandas")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    m = runpy.run_path(str(tools / "walk_response.py"))
    df = pd.DataFrame(
        {
            "ID": [1, 1, 2, 2, 3, 3],
            "TreadmillSpeed_MPH": [0.5, 1, 0.5, 1, 0.5, 1.5],
            "Age_years": [63] * 6,
            "HeightCMAvg": [170] * 6,
            "WeightKGAvg": [70] * 6,
            "RestHR_bpm": [60, 60, 60, 61, 60, 60],
        }
    )
    assert m["coherent"](df) == {1}
    df.loc[0, "Age_years"] = 67
    assert m["coherent"](df) == set()


def test_gait_timing_landmarks_pairing_and_gap_tolerance(
    monkeypatch: pytest.MonkeyPatch,
):
    np = pytest.importorskip("numpy")
    pd = pytest.importorskip("pandas")
    pytest.importorskip("scipy")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    methods = runpy.run_path(str(tools / "gait_timing.py"))
    for hz in (60, 150):
        t = np.arange(hz * 30) / hz
        trace = 0.22 * np.stack(
            [np.cos(2 * np.pi * t / 1.2), -np.cos(2 * np.pi * (t / 1.2 - 0.65))], axis=1
        )
        c = methods["landmarks"](trace, hz) / hz
        assert len(c) > 20
        np.testing.assert_allclose(c[:, 2] - c[:, 0], 1.2, atol=1 / hz)
        np.testing.assert_allclose(c[:, 1] - c[:, 0], 0.78, atol=1 / hz)
        assert methods["pairs"](c, c + 0.04) == list(enumerate(range(len(c))))
        assert not methods["pairs"](c, c + 0.4)
        assert len(methods["pairs"](c, c[1:])) == len(c) - 1
    assert methods["landmarks"](np.zeros((500, 2)), 60).shape == (0, 3)
    frame = pd.DataFrame({"marker": np.arange(1.0, 30.0)})
    gap = frame.copy()
    gap.iloc[1:16, 0] = np.nan
    assert methods["short_gaps"](gap).equals(frame)
    gap.iloc[16, 0] = 0
    assert methods["short_gaps"](gap) is None
    gap = frame.copy()
    gap.iloc[0, 0] = 0
    assert methods["short_gaps"](gap) is None


def test_gait_offsets_fit_only_the_training_participants(
    monkeypatch: pytest.MonkeyPatch,
):
    pd = pytest.importorskip("pandas")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    fit = runpy.run_path(str(tools / "gait_timing.py"))["fit"]
    rows = []
    for uid, split, n, d in [
        (1, "fit", 7, 0.01),
        (3, "fit", 2, 0.03),
        (5, "fit", 1, 0.05),
        (2, "young", 15, 0.3),
        (40, "older", 30, 0.5),
    ]:
        for i in range(n):
            rows.append(
                {
                    "ID": uid,
                    "split": split,
                    "a": i,
                    "b": i + 0.7,
                    "c": i + 1,
                    "start": i + d,
                    "end": i + 0.7 - 2 * d,
                }
            )
    assert fit(pd.DataFrame(rows)) == [-0.03, 0.06]


def test_phase_bounds_and_emg_scale_invariance(monkeypatch: pytest.MonkeyPatch):
    np = pytest.importorskip("numpy")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    m = runpy.run_path(str(tools / "gait_cycle.py"))
    wave = np.stack([np.arange(500), 2 * np.arange(500)], axis=1)
    cycles = np.array([[50, 114, 150], [150, 214, 250]])
    x = m["phase"](wave, cycles)
    assert x.shape == (2, 100, 2)
    np.testing.assert_allclose(x[1, :, 1], 2 * np.arange(150, 250))
    with pytest.raises(ValueError, match="outside"):
        m["phase"](wave, cycles + 300)
    with pytest.raises(ValueError, match="times"):
        m["phase"](wave, cycles, np.zeros(500))
    emg = m["activity"]
    tick = np.arange(1, 970) * m["PERIOD"]
    raw = np.ones((len(tick), 13)) * 1e-5
    raw[:, 0] = tick
    raw[:, 1] *= 1 + 0.6 * np.sin(2 * np.pi * tick)
    raw[-4:, 1:] = 0
    cycles = np.array([[300 + 60 * i, 340 + 60 * i, 360 + 60 * i] for i in range(31)])
    r = emg(raw, 3600, cycles)
    assert r["score"].shape == (100, 12)
    np.testing.assert_allclose(r["unit"][:, 1:], 10)
    np.testing.assert_allclose(r["score"][:, 1:], 1)
    raw[:, 1] *= 4
    s = emg(raw, 3600, cycles)
    np.testing.assert_allclose(s["unit"][:, 0], 4 * r["unit"][:, 0])
    np.testing.assert_allclose(s["score"], r["score"])
    assert emg(None, 3600, cycles) == "missing"
    assert emg(raw, 3900, cycles) == "clock"
    raw[180:183, 1:] = 0
    assert emg(raw, 3600, cycles) == "clock"


def test_heading_and_wrapped_peak_sensitivity(monkeypatch: pytest.MonkeyPatch):
    np = pytest.importorskip("numpy")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    m = runpy.run_path(str(tools / "gait_cycle.py"))
    pos = np.zeros((100, 23, 3))
    pos[:, 15, 1] = 0.1
    pos[:, 19, 1] = -0.1
    pos[:, 18, 0] = -0.15
    front, side = m["axes"](pos)
    np.testing.assert_allclose(front, [-1, 0, 0])
    np.testing.assert_allclose(side, [0, -1, 0])
    pos[:, 18, 0] = 0.15
    assert m["axes"](pos) is None
    a = np.zeros((100, 2))
    a[1, 0] = 1
    a[76, 1] = 1
    np.testing.assert_array_equal(m["peak_shift"](a, np.roll(a, -3, axis=0)), [3, 3])


def test_overground_contact_clock_and_speed(monkeypatch: pytest.MonkeyPatch):
    np = pytest.importorskip("numpy")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    m = runpy.run_path(str(tools / "overground.py"))
    t = np.arange(175) / 100
    row = {
        "CONTEXTS": {"value": ["Right"] * 4 + ["Left"]},
        "LABELS": {
            "value": [
                "Foot Strike2",
                "Foot Strike1",
                "Foot Off",
                "Foot Off",
                "Foot Off",
            ]
        },
        "TIMES": {"value": np.array([[0] * 5, [1.45, 0.45, 0.04, 1.05, 0.71]])},
    }
    stride = m["events"](row, "Right")
    assert stride == (0.45, 1.05, 1.45)
    assert m["events"](row, "Left") is None
    row["TIMES"]["value"][1, 2] = 0.99
    assert m["events"](row, "Right") is None
    mid = np.column_stack([-1300 * t, 0 * t, 870 + 6 * np.sin(t * 5)])
    assert m["velocity"](mid, stride) == pytest.approx(4.68)
    assert m["velocity"](-mid, stride) == pytest.approx(4.68)
    assert np.isnan(m["velocity"](mid[:141], stride))
    assert m["extremum"](-((t - 0.47) ** 2), 0.45, 1) == pytest.approx(0.47)
    assert m["extremum"]((t - 1.08) ** 2, 1.05, 1, minimum=True) == pytest.approx(1.08)
    assert m["extremum"](t, 0.45, 1) is None
    assert m["extremum"](-(t**2), 0.05, 1) is None
    force = np.zeros((2, 2200))
    force[1, 660:1530] = 5
    assert m["force_edge"](force, 0.45, off=False) == pytest.approx(0.44)
    assert m["force_edge"](force, 1.049, off=True) == pytest.approx(1.02)
    assert m["force_edge"](force, 1.052, off=True) is None
    force[0, 690:1600] = 100
    assert m["force_edge"](force, 0.45, off=False) is None


def test_overground_timing_uses_interior_contact_and_frozen_offsets(
    monkeypatch: pytest.MonkeyPatch,
):
    np = pytest.importorskip("numpy")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    m = runpy.run_path(str(tools / "overground.py"))
    t = np.arange(151) / 100
    q = {
        "origin": np.column_stack([t * 1400, t * 0, t * 0 + 900]),
        "force": np.zeros((2, 2300)),
        "height": 169.0,
        "direction": 1,
        "right": (0.05, 0.65, 1.05),
        "left": None,
    }
    q["force"][0, 75:975] = 560
    q["force"][1, 1575:2000] = 600
    q["xyz"] = {
        name: q["origin"] + np.column_stack([d, t * 0, t * 0])
        for name, d in [
            ("R_FAL", -1000 * (t - 1.02) ** 2),
            ("R_FM1", 500 * (t - 0.64) ** 2),
            ("R_FM5", 400 * (t - 0.64) ** 2),
        ]
    }
    r = m["measure"](q)
    assert r["onLabel"] == pytest.approx(-30)
    assert r["offPlate"] == pytest.approx(-10)
    assert r["onPlateAdj"] == pytest.approx(-3.5306)
    assert r["offLabelAdj"] == pytest.approx(-46.6071)
    assert r["cadence"] == 120


@pytest.fixture
def walkway_methods(monkeypatch: pytest.MonkeyPatch):
    np = pytest.importorskip("numpy")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    return np, runpy.run_path(str(tools / "walkway_motion.py"))


def test_walkway_neutral_heading_and_voltage_clock(walkway_methods):
    np, m = walkway_methods
    # Stood perpendicular to the direction in which the walkway runs.
    row = {}
    for side, x in [("L", -85), ("R", 85)]:
        for name, y in [("IAS", 50), ("IPS", -40), ("FCC", -70), ("FM1", 110)]:
            row[f"{side}_{name}"] = np.array([[x, y, 3.0]], dtype=float)
    xyz = m["align_static"](row)
    assert xyz["R_FCC"][0].tolist() == [-70, -85, 3]
    assert xyz["L_FM1"][0].tolist() == [110, 85, 3]
    row["L_FM1"] = row["L_FCC"]
    with pytest.raises(ValueError, match="foot axis"):
        m["align_static"](row)
    t = np.arange(10) / 100
    assert m["resample"](t * 40, np.array([0.015, 0.033]), 100) == pytest.approx(
        [0.6, 1.32]
    )
    with pytest.raises(ValueError, match="Clock"):
        m["resample"](t, np.array([0.10]), 100)
    t[1] = np.nan
    with pytest.raises(ValueError, match="Incomplete"):
        m["resample"](t, np.array([0.05]), 100)
    pytest.importorskip("scipy")
    q = {
        "right": (0.2, 0.8, 1.2),
        "signals": {
            k: np.full(2400, -(i + 1) * 1e-6) for i, k in enumerate(m["CHANNELS"])
        },
    }
    y, relative = m["voltage"](q, 50)
    assert y.shape == relative.shape == (100, 8)
    np.testing.assert_allclose(y[0], np.arange(1, 9))
    np.testing.assert_allclose(relative, 100)
    q["signals"][m["CHANNELS"][2]][:] = 0
    with pytest.raises(ValueError, match="voltage"):
        m["voltage"](q, 50)


def test_walkway_plate_coordinate_frames_and_adjacent_contact(walkway_methods):
    np, m = walkway_methods
    # Opposing type 2 plates. Global positive Z points up.
    corners = np.array([[1, -1, -1, 1], [-1, -1, 1, 1], [0, 0, 0, 0]], dtype=float)
    raw = {
        "TYPE": {"value": np.array([2, 2])},
        "CORNERS": {"value": np.stack([corners, -corners], axis=-1)},
    }
    c = {"parameters": {"FORCE_PLATFORM": raw}}
    axis = m["plate_axes"](c)
    np.testing.assert_array_equal(axis[0], np.diag([1, -1, -1]))
    np.testing.assert_array_equal(axis[1], np.diag([-1, 1, -1]))
    q = {
        "weight": 600 / 9.80665,
        "right": (0.2, 0.8, 1.2),
        "left": (0.7, 1.3, 1.7),
        "direction": 1,
        "signals": {},
    }
    force = np.zeros((2, 3000))
    for plate, start in enumerate([300, 1050]):
        force[plate, start : start + 900] = 500
        for name, k in [("Fx", 0.12), ("Fy", -0.06), ("Fz", -1)]:
            q["signals"][name + str(plate + 1)] = force[plate] * k
    q["force"] = force
    kin = m["kinetics"](q, axis)
    assert kin.shape == (100, 2, 3)
    assert kin[2, 0] == pytest.approx([10, 5, 500 / 6])
    # Left contact began at 50% and ran to 110%. Wrap only that period.
    assert kin[8, 1] == pytest.approx([-10, -5, 500 / 6])
    assert kin[16, 1].tolist() == [0, 0, 0]
    assert kin[51, 1] == pytest.approx(kin[8, 1])
    assert kin[:, :, 2].sum(axis=1).mean() == pytest.approx(100, abs=1)
    q["direction"] = -1
    assert m["kinetics"](q, axis)[2, 0] == pytest.approx([-10, -5, 500 / 6])
    q["weight"] *= 1.5
    assert m["kinetics"](q, axis) == "impulse"
    force[0, 800] = 0
    assert m["kinetics"](q, axis) == "incomplete"
    force[0] = force[1]
    assert m["choose_plate"](force, q["left"]) is None
    raw["TYPE"]["value"][0] = 3
    with pytest.raises(ValueError, match="type"):
        m["plate_axes"](c)


def test_timed_urine_pools_all_collections_and_uses_survey_weights():
    m = runpy.run_path(
        str(Path(__file__).resolve().parents[1] / "tools/evidence/hydration.py")
    )
    rate = m["volume_rate"]
    assert rate([100, 45, 0], [125, 20, nan]) == pytest.approx(1)
    assert rate([0, 230, 100], [120, 60, 40]) == pytest.approx(1.5)
    assert isnan(rate([0, 230, 100], [nan, 60, 40]))
    assert isnan(rate([0, nan, 0], [20, nan, nan]))
    assert isnan(rate([7], [0]))
    with pytest.raises(ValueError):
        rate([50], [])
    assert m["summary"]([(100, 0), (1, 2), (nan, 5), (3, 1), (2, 2)]) == {
        "n": 3,
        "mean": 1.8,
        "quartiles": [1, 2, 2],
    }


def test_fit_water_clearance_to_one_group_and_subtract_pre_collection():
    m = runpy.run_path(
        str(Path(__file__).resolve().parents[1] / "tools/evidence/hydration.py")
    )
    trial = m["berry"]()
    assert m["fit"](trial) == 113
    estimate = m["simulate"](trial, 113)
    assert estimate == pytest.approx([219.7, 720.4, 1080.1, 1317.7, 1482.2], abs=0.06)
    assert m["simulate"](trial, 113, cap=0) == [45, 105, 165, 225, 285]
    assert m["simulate"](trial, 113, background=0)[-1] < 1500
    assert m["fit"](trial, 0.46) < 113 < m["fit"](trial, 1.265)
    with pytest.raises(ValueError):
        m["simulate"](trial, 0)


pheno = runpy.run_path(
    str(Path(__file__).resolve().parents[1] / "tools/evidence/phenoage.py")
)


def test_phenotypic_age_uses_documented_units_and_avoids_probability_roundtrip() -> (
    None
):
    row = [45, 44, 0.88, 90, 0.8, 31, 89, 12.6, 68, 5.8]
    a = pheno["rescore"](row)
    assert a["limited"] == 0
    assert a["score"] == pytest.approx(35.26547763276838)
    assert a["gap"] == pytest.approx(a["score"] - 45)
    assert a["impl"] == pytest.approx(0.012431529641653831)
    assert pheno["age_only"](a["score"]) == pytest.approx(a["impl"])
    assert a["open"] == pytest.approx(0, abs=1e-10)
    assert a["levine"] == pytest.approx(0.00002 * 68 / 0.090165)
    assert a["liu"] == pytest.approx(1.7158133489101033)
    row[7] += 1
    assert pheno["rescore"](row)["score"] - a["score"] == pytest.approx(
        0.3306 / 0.090165
    )
    row[8] = 550
    b = pheno["rescore"](row)
    assert b["limited"] == 1
    assert b["open"] == pytest.approx(0.00188 * 50 / 0.090165)
    row[4] = 0
    with pytest.raises(ValueError):
        pheno["rescore"](row)


def test_exam_linkage_endpoints_and_weighted_roc_ties() -> None:
    endpoint = pheno["endpoint"]
    assert endpoint(0, 119) is None and endpoint(0, 120) == 0
    assert endpoint(1, 120) == 1 and endpoint(1, 120, False) == 0
    assert endpoint(1, 121) == 0 and endpoint(1, 0) == 1
    assert endpoint(nan, 121) is None and endpoint(1, nan) is None
    auc = pheno["weighted_auc"]
    # Tied positive of weight 3 beats weight 2 and ties 4. The other beats all.
    assert auc(
        [0, 1, 0, 1, 0], [0.1, 0.5, 0.5, 0.8, 0.9], [2, 3, 4, 1, 0]
    ) == pytest.approx((3 * (2 + 4 / 2) + 6) / (4 * 6))
    with pytest.raises(ValueError):
        auc([1, 0], [0.8, 0.1], [3, 0])
    with pytest.raises(ValueError):
        auc([1, 0], [0.8, 0.1], [3, -1])


def test_stratified_paired_intervals_have_design_degrees_of_freedom() -> None:
    np = pytest.importorskip("numpy")
    pd = pytest.importorskip("pandas")
    stats = pytest.importorskip("scipy.stats")
    design = pd.DataFrame({"SDMVSTRA": [1, 1, 2, 2], "SDMVPSU": [1, 2, 1, 2]})
    d = design.assign(weight=[1] * 4, marker=[0, 4, 1, 3])

    def calc(frame, w):
        return np.array([np.average(frame.marker, weights=w), 1.0])

    df, result = pheno["interval"](d, design, np.array([2.0, 1.0]), calc)
    # Stratum 1 yields replicates 3,1 and stratum 2 yields 2.5,1.5.
    assert df == 2
    half = stats.t.ppf(0.975, 2) * 1.25**0.5
    assert result[0] == pytest.approx([2.0, 2 - half, 2 + half])
    assert result[1] == pytest.approx([1.0, 1.0, 1.0])
    with pytest.raises(ValueError):
        pheno["interval"](d, design.iloc[:3], np.array([2.0, 1.0]), calc)


def test_walking_residual_design_uses_only_available_inputs(monkeypatch):
    """Later pulse values and the last stage must not affect 5 min."""
    np = pytest.importorskip("numpy")
    pd = pytest.importorskip("pandas")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    w = runpy.run_path(str(tools / "walk_learning.py"))
    tm = w["tm"]
    data = pd.DataFrame(
        [[35, 62, 44, 96, 112, 127, 3.1, 4.2, 5.1, 1, 3, 6]],
        columns=tm.PROFILE + tm.HR + tm.SPEED + tm.GRADE,
    )
    predicted = np.array([[91.0, 104.0, 125.0]])
    design = w["design"](data, predicted)
    np.testing.assert_allclose(design[0, 0], [35, 62, 44, 91, 5, 4.2, 3, 13])
    data[tm.HR[1:]] = 207
    data["CVDESVO2"] = 85
    np.testing.assert_array_equal(design, w["design"](data, predicted))
    data[tm.GRADE[2]] = 14
    predicted[0, 2] = 202
    np.testing.assert_array_equal(design[:, 0], w["design"](data, predicted)[:, 0])
    data[tm.HR[0]] = np.nan
    with pytest.raises(ValueError, match="Non-finite"):
        w["design"](data, predicted)


def test_walking_learning_split_paired_interval_and_no_tuning_on_calibration(
    monkeypatch,
):
    np = pytest.importorskip("numpy")
    pytest.importorskip("pandas")
    tools = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(tools))
    study = runpy.run_path(str(tools / "walk_learning.py"))
    a, b = study["split"](2423)
    assert len(a) == 1817 and len(b) == 606 and len(set(a) | set(b)) == 2423
    # One standardized feature and a constant. True slope 11 shrinks to 10.
    x = np.ones((4, 2, 2))
    x[::2, :, 0] = -1
    y = x[:, :, 0] * 11 + [2, -2]
    fit = study["fit"](x, y)
    np.testing.assert_allclose(fit["weights"], [[10, 0], [10, 0]])
    np.testing.assert_allclose(study["correction"](fit, x)[:2], [[-8, -12], [12, 8]])
    np.testing.assert_allclose(
        study["correction"](fit, x * 4)[:2], [[-20, -20], [20, 20]]
    )
    # For 19 pairs use the 18th largest-in-pair residual in ascending order.
    e = np.zeros((19, 2))
    e[:, 1] = np.arange(-19, 0)
    assert study["radius"](e) == 18
    with pytest.raises(ValueError):
        study["radius"](e[:8])
    assert study["paired"](e, e) == [0, 0, 0]
    # Improving mean absolute error cannot rescue excessive stage bias.
    err = {"learned": np.full((6, 2), 3.0), "adjusted": np.full((6, 2), 8.0)}
    report = study["assess"](err, np.array([20, 25, 30, 35, 40, 45]), 9)
    assert report["rules"]["improvement"]
    assert not report["rules"]["bias"] and not report["advanceToReplication"]


def test_drink_appearance_window_and_integrals_use_paired_visits(monkeypatch):
    np = pytest.importorskip("numpy")
    pytest.importorskip("openpyxl")
    directory = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(directory))
    study = runpy.run_path(str(directory / "glucose_flux.py"))
    col = study["col"]
    rows = []
    for visit in range(3):
        row = [None] * (col("HV") + 1)
        row[col("HV")] = 35 + visit
        row[col("S") : col("S") + 13] = [4 + visit + i * 0.1 for i in range(13)]
        row[col("FQ") : col("FQ") + 13] = [0] + [0.5] * 12
        rows.append(row)
    obs = study["observations"](rows)
    np.testing.assert_allclose(obs["total"], [35, 36, 37])
    np.testing.assert_allclose(obs["trapezoid"], 57.5)
    np.testing.assert_allclose(obs["glucose"][:, 1], 1.80182)
    rate = study["error_each"](obs["rate"], [99] + [0.5] * 12)
    np.testing.assert_allclose(rate, 0)
    np.testing.assert_allclose(study["interval"](rate), 0)
    with pytest.raises(ValueError):
        study["interval"](np.ones((12, 3)))
    rows[1][col("S") + 2] = None
    with pytest.raises(ValueError):
        study["observations"](rows)


@pytest.mark.skipif(
    shutil.which("node") is None, reason="Node runs the production equations"
)
def test_meal_specific_appearance_and_systemic_glucose_are_distinct(monkeypatch):
    pytest.importorskip("numpy")
    pytest.importorskip("openpyxl")
    directory = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(directory))
    g = runpy.run_path(str(directory / "glucose_flux.py"))
    masses = g["simulate"]({"power": 125, "fitness": 50, "mass": 70, "glucose": 90})
    assert len({tuple(values) for values in masses["profiles"].values()}) == 3
    assert all(values[0] == pytest.approx(0) for values in masses["profiles"].values())
    assert masses["model"]["total"] < 60
    assert masses["model"]["rate"][0] == 0


def test_food_entries_check_identity_unit_and_missing_composition():
    food = runpy.run_path(
        str(Path(__file__).resolve().parents[1] / "tools/evidence/food_facts.py")
    )
    parse = food["values"]
    head = "<div>Test food (주)오리온 총 내용량 468g 영양성분 함량 기준량 100g</div>"
    body = "".join(
        f"<i>영양성분</i>{label}<i>100g당 함량</i>{i}{unit}&nbsp;"
        for (label, unit), i in zip(
            food["FIELDS"].values(), [180, 40, 10, 4, 5, 3, 47, 20], strict=True
        )
    )
    data = parse(head + body, "Test food", "R1")
    assert data["sugars"] == 10 and data["fiber"] == 3 and data["sodium"] == 20
    partial = body.replace("식이섬유", "other").replace("수분", "other")
    assert parse(head + partial, "Test food", "P1")["fiber"] is None
    for bad in [
        head + partial,
        head + body.replace("20㎎", "20g"),
        head + body.replace("10g", "39g"),
        head + body + body,
        head.replace("100g", "20g") + body,
    ]:
        with pytest.raises(ValueError):
            parse(bad, "Test food", "R1")
    with pytest.raises(ValueError):
        parse(head + body, "Other food", "R1")


def test_frozen_meal_estimates_are_person_weighted_and_exclude_all_held_out_meals():
    np = pytest.importorskip("numpy")
    if not shutil.which("node"):
        pytest.skip("Node is needed for the browser solver")
    from tools.evidence import meal_learning as m

    ids = np.array([1, 1, 1, 2, 3, 3, 4])
    weights = m.person_weights(ids)
    for i in set(ids):
        assert np.sum(weights[ids == i]) == pytest.approx(0.25)
    recipes = [
        m.transfer.RECIPES[k] for k in ["PB", "CF", "Bar", "CF", "Bar", "PB", "Bar"]
    ]
    x, curves = m.feature_grid(recipes, m.GRID)
    selected = m.GRID.index((1.3, 0.8))
    targets = curves[:, selected, :][:, m.TIMES].copy()
    params, loss = m.fit(ids, targets, x, curves)
    assert params["kinetic"] == [1.3, 0.8] and loss.min() == 0
    before = m.leave_people_out(ids, targets, x, curves)
    targets[ids == 1] += 1000
    after = m.leave_people_out(ids, targets, x, curves)
    for name in m.NAMES:
        assert np.array_equal(before[name][ids == 1], after[name][ids == 1])
    assert np.max(np.abs(after["ridge"] - after["fixed"])) <= 20.0001
    assert not np.array_equal(before["mean"][ids != 1], after["mean"][ids != 1])
    errors = m.contrast(ids, targets, after)
    assert errors["scores"]["fixed"]["interval"] == [0, 0]
    assert errors["people"] == 4 and errors["meals"] == 7
    assert errors == m.contrast(ids, targets, after)


def test_external_meals_keep_raw_exposure_timing_and_causal_sensor_windows():
    from collections import Counter
    from datetime import datetime

    np = pytest.importorskip("numpy")
    from tools.evidence import meal_external as m

    clock = datetime(2001, 1, 2, 12)
    records = []
    for j in [9, 5, 0]:
        records.append(
            dict.fromkeys(m.NUTRIENTS, "5")
            | {"time_begin": (clock + j * m.MINUTE).isoformat()}
        )
    counts = Counter()
    food = m.groups(records, counts)
    assert len(food) == 2 and len(food[0][1]) == 2
    assert m.composition([(30, 5, 12, 0), (21, 0, 0, 3)]) == (51, 5, 12, 3)
    assert m.composition([(5, 0, 0, 6)]) is None
    assert m.composition([(20, 0, None, 1)]) is None

    def point(t, val):
        return {
            "Event Type": "EGV",
            m.TIMESTAMP: (clock + t * m.MINUTE).isoformat(),
            "Glucose Value (mg/dL)": str(val),
        }

    readings = m.sensor(
        [
            point(t, y)
            for t, y in [
                (-180, 0),
                (-15, 89),
                (-10, 89),
                (-10, 93),
                (0, 255),
                (12.5, 91),
                (17.5, 92),
                (26, 96),
                (31, 97),
                (60, 112),
                (120, 98),
            ]
        ]
    )
    keys = sorted(readings)
    status, result = m.readings(clock, keys, readings)
    assert status == "included"
    assert result == ([1, 7, 22, 8], (26, 6))
    curves = np.tile(np.arange(121, dtype=float), (1, 1))
    correction = m.update(curves, np.array([26.5]), np.array([6.5]))
    assert correction["decay"][0, 0] == pytest.approx(
        60 - 20 * np.exp((26.5 - 60) / 45)
    )
    with pytest.raises(ValueError):
        m.update(curves, np.array([30.1]), np.array([1]))
    with pytest.raises(ValueError):
        m.update(curves, np.array([25]), np.array([1]))
    items = [(34, 0, 0, 0)]
    assert len(list(m.eligible([(clock, items)], readings, Counter()))) == 1
    for end in [-180, 120]:
        candidates = sorted(
            [(clock, items), (clock + end * m.MINUTE, [(None, 0, 0, 0)])]
        )
        assert not list(m.eligible(candidates, readings, Counter()))
    assert m.frozen()["kinetic"] == [1.4, 0.6]


def test_browser_meal_models_match_the_locked_python_evaluator():
    import json
    import subprocess

    np = pytest.importorskip("numpy")
    if not shutil.which("node"):
        pytest.skip("Node is needed for the browser solver")
    from tools.evidence import meal_browser as browser
    from tools.evidence import meal_external as test

    assert browser.render() == browser.JS.read_text(encoding="utf-8")
    model = test.model
    weights = test.frozen()
    grid = [model.REFERENCE, tuple(weights["kinetic"])]
    foods = [
        *model.transfer.RECIPES.values(),
        (87.4, 14, 22, 9),
        (2, 0, 0, 0),
        (300, 84, 24, 0),
    ]
    x, curves = model.feature_grid(foods, grid)
    y, pred = model.predict(weights, x, curves, grid)
    updates = test.update(pred, np.full(len(foods), 28.25), np.full(len(foods), 14.5))
    script = """
for (const name of ['dynamics','meal_model','pathway'])require('./hwm_'+name+'.js');
const {Pathway:P,Dynamics:D,MealModel:M}=globalThis.HWMStudio;
const foods=JSON.parse(process.argv[1]);
const table=foods.map(([amount,fat,protein,fiber])=>{
const replay=P.study(D.makeEvent('meal',40,{amount,fat,protein,fiber,duration:20,gi:0.9}));
const {fixed,kinetic,ridge,outside}=replay;
const u=P.update(replay,{minute:28.25,change:14.5});
return {fixed:M.times.map(t=>fixed[t]),ridge,kinetic:M.times.map(t=>kinetic[t]),outside,
decay:[u[60],u[120]],before:u[28]};
});
console.log(JSON.stringify(table));
"""
    output = subprocess.run(
        ["node", "-e", script, json.dumps(foods)],
        cwd=browser.JS.parent,
        check=True,
        capture_output=True,
        text=True,
    )
    table = json.loads(output.stdout)
    for key in ("fixed", "ridge", "kinetic", "decay"):
        expected = updates[key] if key == "decay" else y[key]
        np.testing.assert_allclose(
            [row[key] for row in table], expected, rtol=0, atol=1e-10
        )
    assert all(row["before"] is None for row in table)
    assert not any(any(row["outside"]) for row in table[:3])
    assert all(any(row["outside"]) for row in table[3:])


def test_arm_source_projection_and_equal_person_weight():
    np = pytest.importorskip("numpy")
    from tools.evidence import arm_motion as a

    # Complete markers interleaved with unused and missing measurements.
    names = ("ELB_M", "CS_4", "WRA", "SA_3", "ELB_L", "CS_3", "CS_2", "WRB", "CS_1")
    first = np.array(
        [
            [-15, 410, 142],
            [125, 560, 280],
            [120, 210, 186],
            [10, 620, 300],
            [-20, 505, 30],
            [151, 561, 288],
            [124, 558, 288],
            [70, 198, 156],
            [139, 561, 236],
        ],
        dtype=float,
    )

    def csv(x, units):
        header = (
            ",".join(v + ",," for v in names)
            + "\n"
            + ",".join(["X,Y,Z"] * len(names))
            + "\n"
        )
        row = ",,," + ",".join(map(str, x[1:].ravel())) + "\n"
        return (
            header + (",".join(["mm"] * x.size) + "\n" if units else "") + row * 600
        ).encode()

    pos = a.read_markers(csv(first, True))
    np.testing.assert_array_equal(
        pos[0], [85, -129, 416, -30, -270, 115, 0, 0, 0, 50, 30, -12]
    )
    np.testing.assert_array_equal(pos, a.read_markers(csv(first * [-1, 1, 1], False)))
    first[2, 0] = np.nan
    with pytest.raises(ValueError):
        a.read_markers(csv(first, False))
    other = 0.8 * pos
    rows = [a.Trial(1, 12, pos)] * 3 + [a.Trial(2, 15, other)]
    fit = a.fit(rows)
    np.testing.assert_allclose(a.weights(rows), [1 / 6, 1 / 6, 1 / 6, 1 / 2])
    np.testing.assert_allclose(a.trajectory(fit), pos[:101] * 0.9, atol=1e-8)


def _arm_parameters(a):
    import json
    from hashlib import sha256

    raw = a.ASSET.read_bytes()
    data = json.loads(raw.decode().split(".ReachWeights = ", 1)[1].strip()[:-1])
    report = json.loads(a.REPORT.read_text(encoding="utf8"))
    assert sha256(raw).hexdigest() == report["asset_sha256"]
    assert report["combined"] == data["score"]
    assert report["source_sha256"] == a.ORIGINAL
    assert [v["people"] for v in data["models"].values()] == [20, 17, 20]
    assert [v["trials"] for v in data["models"].values()] == [59, 45, 56]
    assert data["score"]["error_mm"]["500"]["origins"] == 7690
    assert data["score"]["action_minus_pooled_500ms"]["mean_mm"] == pytest.approx(
        -13.90354
    )
    return {**data["models"], "pooled": data["pooled"]}


def test_arm_prediction_uses_only_the_observed_prefix_and_holds_out_whole_people(
    monkeypatch,
):
    np = pytest.importorskip("numpy")
    from tools.evidence import arm_motion as a

    models = _arm_parameters(a)
    x = a.trajectory(models["glass"])
    p = a.Predictor(models["glass"])
    # A change after the forecast origin must have no effect on estimates.
    pred = p.predict(x)
    other = x.copy()
    other[22:, :3] += 82
    np.testing.assert_array_equal(pred[:22], p.predict(other)[:22])
    assert np.max(abs(pred[23:] - p.predict(other)[23:])) > 1
    assert np.isfinite(pred).all()
    trials = [
        a.Trial(i, t, np.repeat(x, 7, axis=0) + i) for t in a.TASKS for i in range(4)
    ]
    fits = []

    def inspect(rows):
        ids = {t.person for t in rows}
        fits.append(ids)
        return models["pooled"]

    monkeypatch.setattr(a, "fit", inspect)
    test = a.fold(trials, 1)
    assert len(test) == 3 and fits == [{0, 2, 3}] * 4
    for _, values in test:
        assert values.shape == (3, 6)
        assert list(values[:, 0]) == [29, 26, 21]


def test_arm_damped_rollout_and_posterior_match_browser():
    import json
    import subprocess

    np = pytest.importorskip("numpy")
    if not shutil.which("node"):
        pytest.skip("Node is needed for the browser solver")
    from tools.evidence import arm_motion as a

    models = _arm_parameters(a)
    script = """
const assert=require('node:assert/strict');
require('./hwm_reach_weights.js'); require('./hwm_reach.js');
const R=HWMStudio.Reach;
const inputs=JSON.parse(require('node:fs').readFileSync(0,'utf-8'));
const table={};
for(const [task,rows] of Object.entries(inputs)){
 const track=R.tracker(task);
 assert.throws(()=>track.forecast(500));
 assert.throws(()=>track.observe(1,rows[0]));
 assert.throws(()=>track.observe(0,Array(6).fill(NaN)));
 const output=rows.map((v,i)=>{
    const phase=track.observe(i,v);
    assert.ok(phase>=0&&phase<=1);
    return [200,500,1000].map(track.forecast)
 });
 assert.throws(()=>track.forecast(300));
 const states=Array.from({length:101},(_,i)=>R.sample(task,i/100).x);
 // Hit every knot, including the doubles immediately before and after it.
 // A cache hit must never cause a backwards step during continuous playback.
 const fp=new Float64Array(1), bits=new BigUint64Array(fp.buffer);
 for(let i=1;i<=100;i++){
   for(const delta of [-1n,0n,1n]){
     fp[0]=i/100;
     bits[0]+=delta;
     const t=fp[0];
     assert.deepEqual(R.sample(task,t),R.advance(R.reset(task),Math.min(1,t)));
   }
 }
 let p=R.reset(task);
 for(let i=1;i<=271;i++)p=R.advance(p,i/271);
 assert.throws(()=>R.advance(p,0.5));
 const at=R.sample(task,.25),next=R.advance(at,.25,'glass');
 assert.deepEqual(at.x,next.x);
 assert.deepEqual(at.v,next.v);
 assert.notEqual(at.x,next.x);
 table[task]={states,output,end:p.x};
}
console.log(JSON.stringify(table));
"""
    rng = np.random.default_rng(5)
    signals = {}
    for k, m in models.items():
        phase = 100 * np.linspace(0, 1, 68) ** 1.09
        x = a.sample_curve(a.trajectory(m), phase)[:, :6]
        signals[k] = (x + rng.normal(0, 6, x.shape)).tolist()
    proc = subprocess.run(
        ["node", "-e", script],
        cwd=a.ASSET.parent,
        text=True,
        input=json.dumps(signals),
        capture_output=True,
        check=True,
        timeout=15,
    )
    for k, row in json.loads(proc.stdout).items():
        truth = a.trajectory(models[k])
        np.testing.assert_allclose(row["states"], truth, rtol=0, atol=1e-9)
        np.testing.assert_allclose(row["end"], truth[-1], rtol=0, atol=1e-9)
        pred = a.Predictor(models[k]).predict(np.array(signals[k]))
        np.testing.assert_allclose(row["output"], pred, rtol=0, atol=1e-9)


def test_arm_lab_replays_10hz_inputs_without_seeing_future_or_total_duration():
    import json
    import subprocess

    np = pytest.importorskip("numpy")
    if not shutil.which("node"):
        pytest.skip("Node is needed for the browser solver")
    from tools.evidence import arm_motion as a

    models = _arm_parameters(a)
    script = """
const eq=require('node:assert/strict');
for(const name of ['reach_weights','reach','reach_study'])require('./hwm_'+name+'.js');
const L=HWMStudio.ReachStudy;
const task='glass';
const s=L.synthetic(task,1,12);
const csv=L.writeCSV(s.samples);
const samples=L.readCSV(csv);
const before=L.predict(task,samples.slice(0,13));
const full=L.evaluate(task,samples);
eq.deepEqual(before,full.track.slice(0,13));
eq.deepEqual(before,L.predict(task,L.readCSV(L.writeCSV(L.synthetic(task,1).samples))).slice(0,13));
eq.deepEqual(full.samples[12],full.samples[17]);
for(const text of [csv.replace('t_s','date'),csv.replace('0.1,','0.2,'),csv.replace('0.0,','0.0,=1+1,'),csv.replace('0.0,','0.0,NaN,'),csv+'\\n'.repeat(70000),L.writeCSV(samples.slice(0,15)),L.writeCSV([Array(6).fill(2000),...samples])])eq.throws(()=>L.readCSV(text));
eq.throws(()=>L.synthetic(task,7));
eq.throws(()=>L.synthetic(task,1,-1));
eq.throws(()=>L.resultCSV(full,400));
for(const h of L.horizons){
 const rows=L.resultCSV(full,h).trim().split('\\n').slice(1).map(line=>line.split(','));
 for(const key of L.methods){
   const subset=rows.filter(r=>r[3]===key&&r[2]==='1');
   const mean=subset.reduce((s,r)=>s+Number(r.at(-1)),0)/subset.length;
   eq.ok(Math.abs(mean-full.stats[h].mean[key])<1e-6);
   eq.equal(subset.length,full.stats[h].count);
 }
}
console.log(JSON.stringify({samples,stats:full.stats}));
"""
    payload = json.loads(
        subprocess.run(
            ["node", "-e", script],
            cwd=a.ASSET.parent,
            check=True,
            capture_output=True,
            text=True,
            timeout=15,
        ).stdout
    )
    v = np.asarray(payload["samples"])
    positions = np.zeros(((len(v) - 1) * a.STEP + 1, 6))
    positions[:: a.STEP] = v
    target = a.per_trial(
        a.Trial(0, 12, positions),
        a.Predictor(models["pooled"]),
        a.Predictor(models["glass"]),
    )
    for ms, expected in zip(a.HORIZONS, target, strict=True):
        row = payload["stats"][str(ms)]
        assert row["count"] == expected[0]
        np.testing.assert_allclose(
            [row["mean"][k] for k in a.LABELS], expected[1:], rtol=0, atol=1e-9
        )
