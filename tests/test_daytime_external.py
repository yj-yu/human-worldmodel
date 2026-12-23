"""Recheck the locked time-of-day forecasts on four later publications."""

import json
import shutil
from itertools import product
from pathlib import Path

import pytest

from tools.evidence import daytime_external as external
from tools.evidence import daytime_study as dev

facts = json.loads(external.OUTPUT.read_text())


def test_four_external_families_and_seven_primary_pairs():
    rows = facts["primary"]
    assert len(rows) == 7
    assert [r["label"] for r in rows] == [
        "snack",
        "early",
        "late",
        "oral_glucose",
        "oral_insulin",
        "day_plasma_glucose",
        "day_plasma_insulin",
    ]
    assert rows[0]["observed"] == pytest.approx(dev.contrast(24.6, 10.5))
    assert rows[0]["observed"] < 0 < rows[0]["predicted"]["shipped"]
    assert facts["history"][0]["with_prior"]["shipped"] < 0
    assert rows[1]["observed"] > 0 > rows[2]["observed"]
    assert rows[3]["observed"] > 0 > rows[4]["observed"]
    assert rows[5]["observed"] > 0 > rows[6]["observed"]
    assert [r["label"] for r in facts["history"] if r.get("schedule") == "night2"] == [
        "night2_sensor_glucose"
    ]
    for split, count in (
        ("all", 4),
        ("glucose", 4),
        ("insulin", 2),
        ("sensor", 2),
        ("plasma", 2),
    ):
        assert len(facts["results"][split]["scores"]["shipped"]["by_study"]) == count


def test_data_sources_are_distinct_from_the_development_arms():
    import csv

    with (external.HERE / "sources.tsv").open(encoding="utf8") as f:
        sources = {r["id"]: r for r in csv.DictReader(f, delimiter="\t")}
    latest = max(int(r["source_year"]) for r in dev.table())
    projects = ["36004426", "38605233", "35429128", "42324738"]
    for pmid in projects:
        assert int(sources["pmid:" + pmid]["year"]) > latest


def test_figure_reading_bounds_and_correlated_differences():
    rows = facts["primary"]
    options = [r.get("range", [r["observed"]]) for r in rows]
    scenarios = [
        external.score(
            [{**r, "observed": value} for r, value in zip(rows, group, strict=True)]
        )
        for group in product(*options)
    ]
    for method, limits in facts["results"]["all"]["sensitivity"].items():
        mae = [s[method]["mae"] for s in scenarios]
        dif = [s[method]["mae"] - s["shipped"]["mae"] for s in scenarios]
        assert limits["reading_bounds"] == pytest.approx([min(mae), max(mae)])
        assert limits["difference_bounds"] == pytest.approx([min(dif), max(dif)])
    assert facts["results"]["all"]["sensitivity"]["both"]["difference_bounds"][0] > 5
    assert facts["results"]["all"]["sensitivity"]["null"]["difference_bounds"][1] < -5


def test_nominal_aggregation_and_clock_dependence():
    summary = facts["results"]["all"]["scores"]
    assert summary["shipped"]["mae"] == pytest.approx(55.5379082)
    assert summary["both"]["mae"] == pytest.approx(60.761973)
    assert summary["null"]["mae"] == pytest.approx(50.1336107)
    # 4 studies, with the two equally weighted groups in Stutz
    # and separate analytes for the two plasma studies.
    w = [0.25] + [0.125] * 6
    for key, rec in summary.items():
        err = sum(
            weight * abs(x["observed"] - x["predicted"][key])
            for weight, x in zip(w, facts["primary"], strict=True)
        )
        assert err == pytest.approx(rec["mae"])


@pytest.mark.skipif(
    not shutil.which("node"), reason="Node runs both frozen browser models"
)
def test_reproduce_fixed_fit_and_all_external_predictions():
    import subprocess

    grid = json.loads(
        subprocess.check_output(
            ["node", str(Path(external.HERE) / "daytime_probe.cjs")], timeout=100
        )
    )
    records = dev.observations(grid["arms"])
    estimates = {
        (v["action"], v["release"]): {
            k: dev.contrast(*a) for k, a in dev.pairs(grid["arms"], v["simulations"])
        }
        for v in grid["scores"]
    }
    models = facts["forecasts"]["models"]
    assert list(dev.pick(records, estimates, lambda k: True)) == models["both"]
    assert list(dev.pick(records, estimates, lambda k: k[1] == 0)) == models["action"]
    for name in dev.ANALYTES:
        assert dev.constant(records, name) == pytest.approx(
            facts["forecasts"]["fixed"][name]
        )
    latest = dev.clean(external.run())
    assert latest == facts
