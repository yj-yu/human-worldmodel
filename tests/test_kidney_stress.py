"""Independent checks of the aggregate cross-method comparison."""

import itertools
import json
import math

import pytest

from tools.evidence import kidney_stress as k


def test_locked_transfer_result():
    assert k.RESULT.read_text() == k.encode()
    report = json.loads(k.encode())
    assert report["plan"] == k.PLAN
    assert len(report["mriStages"]) == 4
    assert report["mriStages"][-1]["target"] == pytest.approx(-100 * 140 / 1152)
    assert all(x == 0 for x in report["mriStages"][-1]["predicted"].values())
    for key, delta, buffered in [
        ("first", 2.41990, 3.509365),
        ("repeat", 0.68552, 1.341670),
    ]:
        data = report[key]
        assert not data["favorable"]
        assert data["difference"] == pytest.approx(delta, abs=1e-5)
        assert data["mae"]["buffered"] == pytest.approx(buffered, abs=1e-5)
        assert data["byAge"]["young"] > 0 > data["byAge"]["older"]
        assert 0 < data["range"][0] < delta < data["range"][1]


@pytest.mark.parametrize("outlet", [0, 50, None])
def test_slope_recovered_from_effective_resistance_ratios(outlet):
    # Independent weighted geometric mean of two conductance ratios.
    a, b = (
        (1.0, 1.0)
        if outlet is None
        else ((83 - outlet) / (85 - outlet), (86 - outlet) / (85 - outlet))
    )
    first = 1039 / (1152 * a)
    second = 950 / (1152 * b)
    assert math.exp(-k.learn(outlet)) == pytest.approx(first**0.4 * second**0.8)


def test_pixel_signs_and_score():
    assert k.pressure_change(68) == 2 and k.pressure_change(510) == -12
    assert k.velocity_change(54) == 0 and k.velocity_change(496) == -14
    assert k.pressure_change(109) > 0 and k.pressure_change(213.5) < 0
    for group in k.PLOTS:
        for i in range(2):
            r = k.external_row(group, i)
            assert r["target"] < 0 and r["map"] > 50
            assert r["target"] == pytest.approx(100 * r["speedChange"] / r["speed"])
            assert r["predicted"]["pressure"] == pytest.approx(
                100 * r["mapChange"] / (r["map"] - 50)
            )
    with pytest.raises(ValueError):
        k.driving(50, 85, 50)
    with pytest.raises(ValueError):
        k.score("unknown")


def test_first_visit_enumeration():
    # 390,625 independent integer-offset assignments, without the separability shortcut.
    rows = [(g, i) for g in k.PLOTS if g[1] == "first" for i in (0, 1)]
    all_offsets = list(itertools.product(range(-2, 3), repeat=2))
    contrasts = []
    for g, i in rows:
        cell = []
        for x, y in all_offsets:
            r = k.external_row(g, i, x, y)
            cell.append(
                abs(r["predicted"]["pressureFit"] - r["target"])
                - abs(r["predicted"]["pressure"] - r["target"])
            )
        contrasts.append(cell)
    results = [sum(row) / 4 for row in itertools.product(*contrasts)]
    assert len(results) == 390625
    assert k.score("first")["range"] == pytest.approx([min(results), max(results)])
