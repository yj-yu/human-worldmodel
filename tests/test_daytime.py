"""Reference families, concentration units and actual solver parity for the paired-meal audit."""

import json
import shutil
from dataclasses import replace
from statistics import fmean

import pytest

from tools.evidence import daytime_study as ds

data = json.loads(ds.OUTPUT.read_text(encoding="utf8"))


def test_common_scale_invariance_and_equal_reference_weight():
    assert ds.contrast(0, 0) == 0
    assert ds.contrast(0, 1) == 200
    assert ds.contrast(8, 3) == -ds.contrast(3, 8)
    assert ds.contrast(3, 8) == pytest.approx(ds.contrast(54, 144))
    cohort = [
        ds.Observation(("a", "glucose"), "A", 0),
        ds.Observation(("b", "glucose"), "A", 100),
        ds.Observation(("b", "insulin"), "A", 1),
        ds.Observation(("c", "glucose"), "B", 2),
    ]
    values = {r.key: r.actual for r in cohort}
    weighted = ds.summarize(cohort, values)
    assert weighted["glucose"] == {"A": 50, "B": 2}
    assert weighted["insulin"] == {"A": 1}
    assert weighted["joint"] == {"A": 25.5, "B": 2}


def test_every_held_out_reference_is_absent_from_its_fit():
    records = [
        ds.Observation((r["arm"], r["analyte"]), r["family"], r["observed"])
        for r in data["rows"]
    ]
    grid = {
        (0.0, 0.0): {r.key: 0 for r in records},
        (0.22, 0): {r.key: 15 for r in records},
        (0.22, 0.055): {r.key: 32 for r in records},
        (0.33, 0.11): {r.key: 45 for r in records},
    }
    baseline, config = ds.predict(records, grid)
    for family in config:
        perturbed = [
            replace(r, actual=199) if r.family == family else r for r in records
        ]
        draws, fit = ds.predict(perturbed, grid)
        assert config[family] == fit[family]
        for r in records:
            if r.family == family:
                for name in baseline:
                    assert draws[name][r.key] == baseline[name][r.key]


def test_all_published_pairs_and_disagreement_are_retained():
    rows = data["rows"]
    assert len(rows) == 24
    assert {r["arm"] for r in rows if r["analyte"] == "glucose"} >= {
        r["arm"] for r in rows if r["analyte"] == "insulin"
    }
    assert sum(d["observed_opposite"] for d in data["directions"]) == 3
    assert (
        sum(
            d["observed_opposite"] and d["same_publication"] and d["same_window"]
            for d in data["directions"]
        )
        == 2
    )
    assert not any(d["shipped_opposite"] for d in data["directions"])
    assert {row["family"] for row in rows if row["arm"].startswith("holm_")} == {
        "Holmback"
    }
    assert all(f["both"][0] == 0.33 for f in data["fits"].values())
    assert (
        data["comparisons"]["both-shipped"]["joint"]["interval"][0]
        < 0
        < data["comparisons"]["both-shipped"]["joint"]["interval"][1]
    )
    assert data["comparisons"]["both-shipped"]["insulin"]["mean"] > 0
    assert data["comparisons"]["both-shipped"]["glucose"]["mean"] < 0
    for name, metrics in data["scores"].items():
        for kind in ds.GROUPS:
            e = metrics[kind]
            assert len(e["families"]) == (8 if kind == "insulin" else 9)
            assert e["mae"] == pytest.approx(fmean(e["families"].values()), abs=2e-7), (
                name
            )


def test_time_only_probe_preserves_void_volume_and_concentration_units():
    for setting in data["illustrations"]:
        am, pm = setting["runs"]
        assert am["ml"] == pm["ml"] == 164
        assert am["start"] == 480 and pm["start"] == 1330
        assert (am["mg"] == pm["mg"]) == (setting["a"] == setting["b"] == 0)
        for row in [am, pm]:
            assert row["mgDl"] == pytest.approx(100 * row["mg"] / row["ml"], abs=2e-7)


@pytest.mark.skipif(
    not shutil.which("node"),
    reason="Replaying the exact browser equations requires Node",
)
def test_calculate_daytime_from_published_inputs():
    def same(left, right):
        if isinstance(right, dict):
            assert left.keys() == right.keys()
            for k, v in right.items():
                same(left[k], v)
        elif isinstance(right, list):
            for a, b in zip(left, right, strict=True):
                same(a, b)
        elif isinstance(right, float):
            assert left == pytest.approx(right, abs=2e-7)
        else:
            assert left == right

    same(ds.clean(ds.run()), data)
