"""Checks for the independent overground pressure-path evaluation."""

import json
from collections import defaultdict
from io import BytesIO

import numpy as np
import pytest

from tools.evidence import sole_audit as audit
from tools.evidence import sole_transfer as verify
from tools.evidence import sole_transfer_data as wb


def test_plate_assignments_are_fixed_before_reading_paths():
    assert wb.plates("---", "FP2") == wb.plates("--", "FP2")
    assert wb.plates("FP2", "---") == ([2], 0, 0)
    assert wb.plates("FP4, FP1_2", "FP3") == ([4], 1, 0)
    assert wb.plates("FP4,FP2, FP2", "FP3_4") == ([2], 0, 1)
    assert wb.plates("FP1, FP5,FP3", "FP1") == ([3, 5], 0, 1)
    assert wb.plates("--", "FP1,FP2") == ([], 0, 0)
    with pytest.raises(ValueError):
        wb.plates("FP1?", "FP2")
    data = wb.table(BytesIO(b"Time\tOther\tX\n1\t12\t56\n2\t35\t\n3\t4\t0\n"), ["X", "Time"])
    np.testing.assert_equal(data["X"], np.array([56, np.nan, 0]))
    np.testing.assert_equal(data["Time"], np.arange(1, 4))


def observations(heading, side):
    force = np.zeros(600)
    force[100:300] = 650
    sign = (1 if side == "R" else -1) * heading
    grf = {
        "Time": np.arange(1, 601),
        "Fy3": force,
        "COPx3": heading * np.arange(600, dtype=float),
        "COPz3": np.full(600, -10.0 * sign),
    }
    body = {"Time": np.round(np.arange(300) / 150, 3)}
    for k, x, z in (("GTR", np.arange(300), 0), ("Heel", 100, 0), ("MT1", 300, -35), ("MT5", 300, 35)):
        body[side + "." + k + "X"] = np.broadcast_to(heading * x, (300,)).astype(float)
        body[side + "." + k + "Y"] = np.full(300, 45.0)
        body[side + "." + k + "Z"] = np.full(300, z * sign, dtype=float)
    body[("L" if side == "R" else "R") + ".GTRX"] = heading * np.arange(300)
    return grf, body


@pytest.mark.parametrize("side", ["R", "L"])
@pytest.mark.parametrize("heading", [1, -1])
def test_external_coordinates_are_forward_and_medial_with_a_different_vertical_axis(side, heading):
    g, m = observations(heading, side)
    _, _, travel = wb.clocks(g, m)
    origin, orientation, span = wb.anchors(m, side, travel, 100, 300)
    assert travel == heading and span == 200
    p = wb.trace(g, 3, 100, 300, False)
    local = (p - origin) @ orientation * 100 / span
    np.testing.assert_allclose(local[:, 0], np.arange(10, 91))
    np.testing.assert_allclose(local[:, 1], 5)
    np.testing.assert_allclose(wb.trace(g, 3, 100, 300, True), p[5:-5])
    m[side + ".MT1Z"] *= -1
    with pytest.raises(wb.SKIP, match="medial"):
        wb.anchors(m, side, travel, 100, 300)
    for k in "XYZ":
        m[side + ".MT1" + k][71] = 0
    with pytest.raises(wb.SKIP, match="markers"):
        wb.anchors(m, side, travel, 100, 300)
    g["Time"][0] = 0
    with pytest.raises(wb.SKIP, match="clock"):
        wb.clocks(g, m)


def test_external_force_brackets_and_matching():
    g, _ = observations(1, "R")
    g["Fy3"][120:122] = [100, 300]
    p = wb.trace(g, 3, 100, 305, False)
    assert p[0, 0] == pytest.approx(120.75)
    g["Fy3"][120] = 49.9
    with pytest.raises(wb.SKIP, match="load"):
        wb.trace(g, 3, 100, 305, False)
    g["Fy3"][120] = 100
    g["COPx3"][121] = np.nan
    with pytest.raises(wb.SKIP, match="samples"):
        wb.trace(g, 3, 100, 305, False)


def test_run_filter_never_substitutes_a_second_half_contact():
    pytest.importorskip("scipy.signal")
    g, m = observations(1, "R")
    path = wb.path(wb.clocks(g, m), "R", 3, 70, "main")
    assert path.shape == (81, 2)
    assert np.allclose(path[:, 1], 5)
    g["Fy3"][335:540] = 650
    with pytest.raises(wb.SKIP, match="contact"):
        wb.contact(g["Fy3"], 20, 70)
    g["Fy3"][:125] = 650
    a, b = wb.contact(g["Fy3"], 20, 70)
    assert a > 300 and b < 580
    g["Fy3"][500:] = 650
    with pytest.raises(wb.SKIP, match="contact"):
        wb.contact(g["Fy3"], 20, 70)


def test_only_explicitly_calibrated_controls_can_learn_from_other_target_people(tmp_path):
    temp = tmp_path / "model.json"
    temp.write_text("{}")
    with pytest.raises(ValueError, match="locked"):
        verify.load(temp)
    models = verify.load()
    assert models["R"]["alpha"] == 0.663473 and models["L"]["alpha"] == 0.55432
    frozen = models["R"]
    rng = np.random.default_rng(19)
    x = np.array(frozen["comfortable"])[None] + rng.normal(1, 2, (15, 81, 2))
    y = x + 15
    all_paths = verify.paths(frozen, x)
    for k, p in verify.paths(frozen, x[:1]).items():
        np.testing.assert_allclose(all_paths[k][0], p[0])
    np.testing.assert_allclose(
        all_paths["fit"], np.array(frozen["fast"]) + frozen["alpha"] * (x - frozen["comfortable"])
    )
    np.testing.assert_allclose(verify.paths(frozen, x[:, 5:-5])["fit"], all_paths["fit"][:, 5:-5])
    calibrated = verify.calibrated(frozen, x, y)
    y[0] += 123
    for k, p in verify.calibrated(frozen, x, y).items():
        np.testing.assert_allclose(calibrated[k][0], p[0], atol=1e-10)
    np.testing.assert_allclose(verify.paths(frozen, x)["fit"], all_paths["fit"])
    assert not np.allclose(verify.calibrated(frozen, x, y)["fit"][1], calibrated["fit"][1])
    assert verify.permute(x, all_paths["fit"], frozen, "R", 19)["atLeast"] == 0


def test_target_averages_passes_then_people_and_applies_speed_only_in_the_named_check():
    model = verify.load()["R"]
    groups = defaultdict(dict)
    ages = {str(i): "Older" if i < 6 else "Young" for i in range(12)}
    for k, i in enumerate(ages):
        a = np.array(model["comfortable"]) + k
        groups["main", "R", "C"][i] = [(a, 4.0)] * (k + 1)
        groups["main", "R", "F"][i] = [(a + 3, 5.0), (a + 4, 7.0)]

    def score(key):
        return verify.cohort(groups, ages, "R", model, key, rounds=40)

    x = score("main")
    assert x["people"] == 12 and list(x["passes"]) == [78, 24]
    np.testing.assert_allclose(x["meanShift"]["comfortable"], [5.5, 5.5])
    assert score("Older") == {"people": 6}
    assert list(score("inRange")["passes"]) == [78, 12]
    assert list(score("first")["passes"]) == [12, 12]
    assert x["permutation"]["permutations"] == 40
    assert "vsHalf" in x["errors"]["fit"]
    assert "interval" not in x["calibrated"]["fit"]["vsHalf"]


def test_transfer_report_is_json_compatible_and_never_publishes_personal_rows():
    frozen = verify.load()
    rng = np.random.default_rng(5)
    groups = defaultdict(lambda: defaultdict(list))
    ages = {f"PRIVATE_{i}": "Young" for i in range(10)}
    for person in ages:
        for side in "RL":
            for kind in "CF":
                groups["main", side, kind][person].append((rng.normal(size=(81, 2)), 5.2))
    report = verify.report(groups, {}, ages, frozen, rounds=8)
    rendered = json.dumps(report, allow_nan=False)
    assert "PRIVATE_" not in rendered
    assert report["scores"]["R"]["main"]["passes"] == [10, 10]
    assert report["scores"]["R"]["Older"] == {"people": 0}
    for shape in [(3,), (1, 81, 1), (1, 72, 2)]:
        with pytest.raises(ValueError, match="complete"):
            verify.paths(frozen["L"], np.zeros(shape))


def test_published_transfer_uses_the_unchanged_artifact_and_reconciles_all_contacts():
    frozen = verify.load()
    report = json.loads(verify.OUTPUT.read_text(encoding="utf-8"))
    assert set(report) == {"model", "plan", "scores", "screen"}
    assert (report["model"], report["plan"]) == (verify.DIGEST, verify.PLAN)
    counters = {
        "people",
        "passes",
        "candidates",
        "noPlate",
        "splitTokens",
        "sharedPlates",
        "retainedPasses",
    }
    for key, screen in report["screen"].items():
        assert sum(v for k, v in screen.items() if k not in counters) == screen["candidates"]
        assert screen["passes"] == (534 if key.endswith("C") else 572)
        assert screen["people"] <= screen["retainedPasses"] <= screen["accepted"]
        assert screen["retainedPasses"] <= screen["passes"] - screen["noPlate"]
    for side, score in report["scores"].items():
        main = score["main"]
        assert main["people"] == 42 and score["Young"]["people"] == 24 and score["Older"]["people"] == 18
        assert main["passes"] == [report["screen"][f"main/{side}/{k}"]["retainedPasses"] for k in "CF"]
        assert main["bootstrap"] == main["permutation"]["permutations"] == 10000
        assert score["first"]["passes"] == [42, 42]
        assert set(main["profiles"]) == {"comfortable", "fast", "predicted"}
        x = np.asarray(main["profiles"]["comfortable"])[None]
        assert x.shape == (1, 81, 2)
        # This linear operator commutes with averaging over people.
        fit = verify.paths(frozen[side], x)["fit"][0]
        np.testing.assert_allclose(fit, main["profiles"]["predicted"], atol=1.1e-6)
        for rows in [v["errors"] for v in score.values()] + [main["calibrated"]]:
            assert set(rows) == {"fit", "half", "mean", "full", "copy", "shift", "shape", "both"}
            for row in rows.values():
                assert row["loss"] ** 2 <= row["mse"] + 0.0001
                assert row["mse"] == pytest.approx(row["offsetMse"] + row["shapeMse"], abs=2e-6)
            for control in ("half", "mean"):
                change = rows["fit"]["vs" + control.title()]
                assert change["delta"] == pytest.approx(
                    rows["fit"]["loss"] - rows[control]["loss"], abs=2e-6
                )
        for key, value in main["meanShift"].items():
            shift = (np.asarray(main["profiles"][key]) - frozen[side][key]).mean(axis=0)
            np.testing.assert_allclose(shift, value, atol=1.1e-6)
        assert main["errors"]["fit"]["vsMean"]["improved"] == (37 if side == "R" else 38)


def test_dispersion_audit_flags_by_geometry_and_never_swaps_a_foot():
    xy = np.full((81, 2), [10.0, -5.0])
    xy[:10] = 1e4
    xy[31:] = 1e4
    assert not audit.outside(xy)
    xy[10:21, 0] = 201
    assert audit.outside(xy)
    xy[10:21, 0] = -51
    assert audit.outside(xy)
    xy[10:31] = [200, -60]
    assert not audit.outside(xy)
    xy[10:31, 1] = 60.01
    assert audit.outside(xy)
    xy[70, 0] = np.nan
    with pytest.raises(ValueError):
        audit.outside(xy)
    pytest.importorskip("scipy.signal")
    g, m = observations(1, "R")
    m.update(observations(1, "L")[1])
    assert audit.audit(wb.clocks(g, m), "R", 3, 70)[1] == "inside"
    for k in ("Heel", "MT1", "MT5"):
        m[f"R.{k}X"] += 1000
    trial = wb.clocks(g, m)
    path, flag = audit.audit(trial, "R", 3, 70)
    assert flag == "otherInside"
    np.testing.assert_allclose(path, wb.path(trial, "R", 3, 70, "main"))
    assert audit.outside(path)


def test_audit_reuses_fast_targets_and_samples_comfortable_passes_without_replacement():
    model = verify.load()["R"]
    raw = np.asarray(model["comfortable"])
    groups = {j: [raw + (k - 3.5) for k in range(8)] for j in range(11)}
    y = np.broadcast_to(model["fast"], (len(groups), 81, 2))
    a = audit.repeat(groups, list(groups), model, y, "R", draws=10)
    assert a["people"] == 11
    for size, means in a["bySize"].items():
        assert abs(means["mean"][0]) < 1e-10
        if size == "8":
            assert abs(means["fit"][0]) < 1e-10
        else:
            assert means["fit"][0] > 0.05
    groups[0].pop()
    with pytest.raises(ValueError):
        audit.repeat(groups, list(groups), model, y, "R", draws=10)
    assert audit.repeat(groups, list(groups)[:5], model, y[:5], "R", draws=10) == {"people": 5}


def test_audit_records_the_frozen_analysis_alongside_sensitivities():
    main = json.loads(verify.OUTPUT.read_text(encoding="utf-8"))
    extra = json.loads(audit.TARGET.read_text(encoding="utf-8"))
    assert set(extra) == {"plan", "screens", "scores"}
    assert extra["plan"] == audit.REFERENCE and extra["plan"] != main["plan"]
    assert sum(x.get("otherInside", 0) for x in extra["screens"].values()) == 5
    for key, row in extra["screens"].items():
        assert sum(row.values()) == main["screen"]["main/" + key]["accepted"]
    for key, rows in extra["scores"].items():
        base = main["scores"][key]["main"]
        assert rows["all"]["loss"] == {k: v["loss"] for k, v in base["errors"].items()}
        assert rows["all"]["passes"] == rows["median"]["passes"] == base["passes"]
        assert sum(rows["screen"]["passes"]) < sum(base["passes"])
        for source in ["all", "screen"]:
            section = rows[source]["repeat"]
            assert section["people"] > 30
            assert section["draws"] == 1000
            assert set(section["bySize"]) == set(map(str, audit.SIZES))
            assert len({z["mean"][0] for z in section["bySize"].values()}) == 1
            for panel in section["bySize"].values():
                for diff, name in [("vsCopy", "copy"), ("difference", "mean")]:
                    assert panel[diff][0] == pytest.approx(panel["fit"][0] - panel[name][0], abs=2e-6)
