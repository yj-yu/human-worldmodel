"""Synthetic plate transformations, held-out fitting and aggregate guards."""

from collections import Counter
from dataclasses import replace
import json

import numpy as np
import pytest

from tools.evidence import sole_path as analysis
from tools.evidence import sole_path_data as source


def artificial_contact(direction=1, side="R"):
    # Plate x points to laboratory left, y is along progression.
    plate = source.Platform(
        np.array([[0, 1, 0], [1, 0, 0], [0, 0, -1]]) * [direction, direction, 1],
        np.array([555.0, 110.0, -2.0]),
        np.array([225.0, 260.0]),
    )
    t = np.arange(1501) / 1500
    force = np.zeros((len(t), 6))
    force[:, 1] = 50
    force[:, 2] = -625
    x = 5 if side == "R" else -5
    y = 225 * (t - 0.5)
    force[:, 3] = y * force[:, 2]
    force[:, 4] = -x * force[:, 2]
    heel = plate.center[:2] - [direction * 90, 0]
    ball = heel + [direction * 180, 0]
    markers = np.tile(np.concatenate([heel, ball + [0, 38], ball - [0, 38]]), (101, 1))
    return source.Contact(plate, side, direction, 5, 625 / 9.80665, 0, 1, markers, force)


@pytest.mark.parametrize("direction", [1, -1])
@pytest.mark.parametrize("side", ["R", "L"])
def test_position_and_force_have_consistent_body_axes_in_both_directions(side, direction):
    row = artificial_contact(direction, side)
    observed = source.measure(row)
    np.testing.assert_allclose(observed.path[:, 0], np.linspace(0, 100, 81), atol=1e-12)
    np.testing.assert_allclose(observed.path[:, 1], 100 * 5 / 180)
    np.testing.assert_allclose(observed.loads, np.tile([8.0, 0.0, 100.0], (81, 1)))
    assert observed.span == 180 and observed.seconds == 1
    # A measured moment about the local normal must not move the centre.
    row.channels[:, 5] = 123.0
    np.testing.assert_allclose(source.measure(row, strict=True).path, observed.path[5:-5])
    expected, forces = source.surface(row.plate, row.channels)
    reference = {"center_of_pressure": expected.T, "force": forces.T}
    record = {"data": {"platform": [reference]}}
    checks = Counter()
    source.check_reference(record, 0, row.plate, row.channels, (0, 0, 1), checks)
    assert checks["contacts"] == 1 and checks["samples"] == 1500
    reference["center_of_pressure"][0, 800] += 0.5
    with pytest.raises(ValueError, match="independent"):
        source.check_reference(record, 0, row.plate, row.channels, (0, 0, 1), checks)


def test_filter_before_division_and_respect_the_registered_screen():
    row = artificial_contact()
    row.channels[150, 2] = -49.999
    with pytest.raises(source.Unusable, match="load"):
        source.measure(row)
    assert len(source.measure(row, strict=True).path) == 71
    row.channels[150, 2] = -50
    row.channels[150, 3:] = 0
    assert len(source.measure(row).path) == 81
    row.channels[300, 4] = 625 * 236
    with pytest.raises(source.Unusable, match="outside"):
        source.measure(row)
    row = artificial_contact()
    with pytest.raises(source.Unusable, match="axis"):
        source.measure(replace(row, forward=-1))
    row.markers[21, 1] = np.nan
    with pytest.raises(source.Unusable, match="markers"):
        source.measure(row)
    assert len(source.measure(row, anchor=30).path) == 81
    with pytest.raises(source.Unusable, match="bounds"):
        source.interpolate(np.zeros((2, 2)), [-0.01], 100)
    a = np.array([[0.0, 0.0, -100.0, 0.0, 0.0, 0.0], [0.0, 0.0, -300.0, -30000.0, 0.0, 0.0]])
    # Interpolating the two moments/forces separately gives 75, not 50.
    point, _ = source.surface(row.plate, source.interpolate(a, [0.5], 1))
    np.testing.assert_allclose(point[0], row.plate.center + [75, 0, 0])


def pairs(n=13):
    rng = np.random.default_rng(109)
    x = rng.normal(0, 7, (n, 81, 2))
    y = 0.6 * x + rng.normal(0, 3, (n, 81, 2))
    return x + np.array([80.0, 2.0]), y + np.array([70.0, -1.0])


def test_person_out_is_literal_even_with_duplicate_bootstrap_copies():
    x, y = pairs()
    counts = np.array([3, 1, 1, 4, 2, 0, 1, 3, 0, 1, 1, 2, 3])
    mat, coefs = analysis.fit(x, y, counts)
    baseline = mat["mean"]
    for j in range(len(x)):
        ids = np.repeat(np.arange(len(x)), counts)
        ids = ids[ids != j]
        a, b = x[ids], y[ids]
        ac, bc = a - a.mean(axis=0), b - b.mean(axis=0)
        slope = np.clip(np.sum(ac * bc) / np.sum(ac * ac), 0, 1)
        assert coefs["fit"][j] == pytest.approx(slope)
        np.testing.assert_allclose(baseline[j], b.mean(axis=0))
        np.testing.assert_allclose(mat["fit"][j], b.mean(axis=0) + slope * (x[j] - a.mean(axis=0)))
        hidden = y.copy()
        hidden[j] = 500
        for key, p in analysis.fit(x, hidden, counts)[0].items():
            np.testing.assert_allclose(p[j], mat[key][j])
    np.testing.assert_allclose(mat["both"], mat["shift"] + mat["shape"] - baseline)
    np.testing.assert_allclose((mat["shape"] - baseline).mean(axis=1), 0, atol=1e-12)
    d = analysis.deltas(x, y, counts)["fit"]
    direct = np.sqrt(analysis.mse(mat["fit"] - y)) - np.sqrt(analysis.mse(baseline - y))
    assert d == pytest.approx(np.average(direct, weights=counts))


def test_constant_offsets_and_variation_are_distinct():
    x, y = pairs()
    for a, b, k in [(x, -x, 0), (x * 0 + 25.0, y, 0), (x, 4 * x + 1, 1)]:
        predictions, slopes = analysis.fit(a, b)
        assert np.all(slopes["fit"] == k)
        if not k:
            np.testing.assert_allclose(predictions["fit"], predictions["mean"])
    y = x + np.array([2.0, -3.0])
    scores = analysis.evaluate(x, y, "R", rounds=9)
    assert scores["errors"]["fit"]["loss"] < 1e-9
    assert scores["errors"]["fit"]["gainCount"] == len(x)
    assert analysis.evaluate(x[:9], y[:9], "R") == {"people": 9}
    assert analysis.shuffle(x, y, "R", rounds=9) == scores["permutation"]
    diff = analysis.metrics(y - x)
    assert diff["offsetMse"] == pytest.approx(13)
    assert diff["shapeMse"] < 1e-16
    with pytest.raises(ValueError):
        analysis.fit(x, y, np.arange(len(x)) < 2)
    with pytest.raises(ValueError):
        analysis.fit(x, y[:2])


def test_group_mean_uses_people_not_passes_and_small_groups_are_suppressed():
    foot = source.measure(artificial_contact())
    people = {i: [replace(foot, path=foot.path + i)] for i in range(4)}
    assert analysis.profile(people) == {"people": 4, "passes": 4}
    people[4] = [replace(foot, path=foot.path + 4)] * 11
    result = analysis.profile(people)
    assert result["people"] == 5 and result["passes"] == 15
    np.testing.assert_allclose(result["forward"][0], foot.path[:, 0] + 2, atol=0.001)


def test_published_results_are_aggregate_consistent_and_follow_the_plan():
    report = json.loads(analysis.OUTPUT.read_text(encoding="utf-8"))
    assert report["plan"] == source.PLAN
    assert set(report) == {"plan", "reference", "screen", "curves", "scores"}
    assert report["reference"]["contacts"] == 472 and report["reference"]["samples"] == 441705
    for side, n in [("R", 37), ("L", 34)]:
        scores = report["scores"][side]
        assert scores["main"]["people"] == n
        assert scores["main"]["bootstrap"] == {"rounds": 2000, "skipped": 0}
        for view in scores.values():
            for v in view["errors"].values():
                assert v["mse"] == pytest.approx(v["shapeMse"] + v["offsetMse"], abs=2e-6)
                assert v["loss"] ** 2 <= v["mse"] + 1e-5
        for condition, passes in [("C4", 231), ("C5", 221)]:
            group = report["curves"][side + condition]
            for tag in ("main", "strict", "later"):
                screen = report["screen"]["/".join([tag, side, condition])]
                assert sum(screen.values()) == passes
                if tag == "main":
                    assert screen["accepted"] == group["passes"]
            assert group["people"] >= n
            for column in ("forward", "medial", "vertical", "propulsion", "inward"):
                a = np.asarray(group[column])
                assert a.shape == (3, 81) and np.isfinite(a).all()
                assert np.all(a[1] <= a[2])


def test_paced_walkway_does_not_extend_or_refit_the_natural_sample():
    from tools.evidence import sole_assets

    raw = json.loads(sole_assets.PACED.read_text(encoding="utf-8"))
    assert raw["reference"] == {
        "contacts": 192,
        "samples": 210388,
        "center_of_pressure": 0,
        "force": 0,
    }
    natural = json.loads(analysis.OUTPUT.read_text(encoding="utf-8"))
    assert set(natural["curves"]) == {"LC4", "LC5", "RC4", "RC5"}
    assert set(raw["curves"]) == {"LC3", "RC3"}
    for key, people, passes in [("RC3", 36, 106), ("LC3", 33, 86)]:
        g = raw["curves"][key]
        assert raw["screen"][key] == {"accepted": passes, "plate": 222 - passes}
        assert g["people"] == people and g["passes"] == passes
        assert 3.5 < g["speed"] < 3.6 and 0.72 < g["seconds"] < 0.74
        assert 10 + np.argmax(g["vertical"][0]) == 78
        for field in ("forward", "medial", "propulsion", "inward", "vertical"):
            a = np.array(g[field])
            assert a.shape == (3, 81) and np.isfinite(a).all() and np.all(a[1] <= a[2])
    rendered = sole_assets.render()
    assert rendered == sole_assets.OUTPUT.read_text(encoding="utf-8")
    assert json.loads(rendered.split("SoleData = ")[1].strip().removesuffix(";")) == {
        **natural["curves"],
        **raw["curves"],
    }
