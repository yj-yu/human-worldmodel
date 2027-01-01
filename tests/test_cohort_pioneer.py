"""PIONEER 2 forecast tests use synthetic profiles and published baselines only."""

from __future__ import annotations

import json
from copy import deepcopy
from hashlib import sha256
from math import isclose

import numpy as np
import pytest

from human_worldmodel.trials import followup, generator, pioneer, response
from tools.evidence import cohort_pioneer as p
from tools.evidence import cohort_pioneer_sources as src


def test_treatment_switch_preserves_glucose_history_and_does_not_leak_backwards():
    q = generator.generate(160, seed=94)
    par = response.parameters(q, background="metformin", variable=True)
    for week in (0, 1, 7.999, 8, 8.25, 26, 52):
        switched = pioneer.change(par, week)
        retained = pioneer.change(par, week, switch=False)
        for k in ("delta_fpg", "delta_a1c", "a1c"):
            assert np.allclose(
                retained[k], response.response(par, 10, week)[k], atol=1e-11
            )
            if week <= 8:
                assert np.array_equal(switched[k], retained[k])
            else:
                assert (switched[k] < retained[k]).all()
        if week == 8.25:
            for k in ("delta_a1c", "a1c"):
                assert (switched[k] > response.response(par, 25, week)[k]).all()
    for bad in (True, -0.2, 52.1, np.nan):
        with pytest.raises(ValueError):
            pioneer.change(par, bad)
    with pytest.raises(TypeError, match="study scenario"):
        pioneer.change(par, switch=10)


def test_finite_daily_plasma_is_continuous_at_the_switch_and_accounts_for_each_amount():
    q = generator.generate(4, seed=41)
    par = response.parameters(q, background="metformin", variable=False)
    t = np.array([0, 0.25, 0.50, 0.501, 1, 2, 8, 18, 24])
    first = pioneer.plasma_day(par, 0, t)
    for name in ("plasma", "depot", "central", "peripheral", "eliminated", "auc"):
        np.testing.assert_allclose(
            first[name], response.plasma(par, 10, t, steady=False)[name], atol=1e-12
        )
    for d in (0, 1, 5, 55, 56, 57, 181, 363):
        a = pioneer.plasma_day(par, d, t)
        assert (a["opening"] >= 10).all()
        inventory = a["depot"] + a["central"] + a["peripheral"] + a["eliminated"]
        assert np.allclose(inventory, a["opening"])
        assert (np.diff(a["eliminated"], axis=1) >= -1e-10).all()
        if d:
            previous = pioneer.plasma_day(par, d - 1, [24])
            for key in ("central", "peripheral", "plasma"):
                np.testing.assert_allclose(a[key][:, :1], previous[key], atol=1e-10)
            np.testing.assert_allclose(
                a["depot"][:, :1] - previous["depot"], 25 if d >= 56 else 10, atol=2e-11
            )
        if d == 56:
            low = pioneer.plasma_day(par, 56, t, switch=False)
            impulse = response.plasma(par, 10, t, steady=False)
            for key in impulse:
                np.testing.assert_allclose(
                    a[key] - low[key], 1.5 * impulse[key], atol=2e-10
                )
            np.testing.assert_allclose(a["plasma"][:, :3], low["plasma"][:, :3])
        if d == 363:
            steady = response.plasma(par, 25, t)
            np.testing.assert_allclose(a["plasma"], steady["plasma"], rtol=5e-9)
            np.testing.assert_allclose(
                a["auc"][:, -1], response.area(par, 25), rtol=5e-9
            )
    for t in (
        [],
        [-0.1],
        [24.001],
        [True],
        [np.nan],
        ["1"],
        np.zeros((1, 2)),
        np.zeros(2000),
    ):
        with pytest.raises(ValueError):
            pioneer.plasma_day(par, 363, t)
    for day in (False, 1.5, -1, 364):
        with pytest.raises(ValueError):
            pioneer.plasma_day(par, day, [3])


def test_baseline_predictions_reuse_the_published_fits_without_inventing_a_visit():
    for female in (False, True):
        q = response.profile(
            age=58, female=female, bmi=32, egfr=81, a1c=8.1, fpg=175, duration=10
        )
        record = p.predictions(q)
        for small in (False, True):
            compare = followup.predict(q, sensitivity=small)
            suffix = "_116" if small else ""
            for week in p.DATES:
                estimates = record[week]
                assert "visit" not in estimates
                assert isclose(
                    estimates["ridge" + suffix][0] + 8.1, compare["learned"]["full"]
                )
                transfer = estimates["adjusted" + suffix][0] - estimates["simulated"][0]
                assert isclose(
                    transfer, compare["learned"]["offset"] - compare["simulated"]
                )
                assert isclose(
                    estimates["simple"][0] + 8.1,
                    followup.predict(q)["learned"]["simple"],
                )
                assert (
                    bool(estimates["unusual" + suffix][0])
                    == compare["learned"]["unusual"]
                )
        # Changes to a recruitment label alone have no effect on a prediction.
        alternate = p.predictions({**q, "group": np.array([4])})
        for week, d in record.items():
            assert all(np.array_equal(d[k], alternate[week][k]) for k in d)
    for kw in [{"age": 76}, {"a1c": 10.1}, {"duration": 0}, {"egfr": 59.9}]:
        with pytest.raises(ValueError, match="shared support"):
            p.predictions(response.profile(**kw))


def test_screen_and_clinical_cutoffs_and_model_only_demographics():
    n = 6
    q = {
        k: np.full(n, v)
        for k, v in {
            "age": 58,
            "duration": 4.0,
            "bmi": 30.0,
            "a1c": 8.0,
            "egfr": 90.0,
            "fpg": 180.0,
        }.items()
    }
    q.update(
        age=np.array([43, 44, 45, 64, 65, 67]),
        a1c=np.array([7.0, 8.0, 8.1, 9.0, 9.1, 10.0]),
        bmi=np.array([19.0, 25.0, 29.0, 30.0, 34.0, 35.0]),
        duration=np.array([1, 4, 5, 9, 10, 22]),
    )
    assert np.all(p.screen(q))
    for k, expected in (
        ("age", [0, 0, 1, 1, 2, 2]),
        ("bmi", [0, 1, 1, 2, 2, 3]),
        ("a1c", [0, 0, 1, 1, 2, 2]),
        ("duration", [0, 0, 1, 1, 2, 2]),
    ):
        cells = np.array([p.cell(q, k, i) for i in range(src.COUNTS[k])])
        assert (cells.sum(axis=0) == 1).all()
        assert np.array_equal(cells.argmax(axis=0), expected)
    for name in ("race", "ethnicity"):
        for i in range(src.COUNTS[name]):
            assert p.cell(q, name, i).all()
    with pytest.raises(ValueError):
        p.cell(q, "age", 3)
    with pytest.raises(ValueError):
        p.cell(q, "nationality", 0)
    q["duration"][0] = 0
    q["egfr"][1] = 59.9
    assert np.array_equal(p.screen(q), [False, False, True, True, True, True])


def test_locked_margins_and_subgroup_reweighting_do_not_use_outcomes(monkeypatch):
    b = src.read()
    arm = b["active"]
    assert arm["female"] == 201 and arm["n"] == 410
    assert sum(src.COUNTS.values()) == 18
    assert set(src.HASHES) == set(b["sha256"])
    assert isclose(p.pooled(b, "weight"), 91.631546894, abs_tol=1e-9)
    a = p.read()
    assert all(
        sha256(f.read_bytes()).hexdigest() == a["inputs"][k]
        for k, f in p.INPUTS.items()
    )
    diag = a["main"]["balance"]
    assert diag["eligible"] == 119992
    assert abs(diag["means"]["female"] - 201 / 410) < 1e-8
    assert diag["max_gap"] < 1e-6
    assert a["week_of_switch"] == 8
    primary = a["main"]["visits"]["26"]
    assert abs(primary["simulated"] + 0.671460503) < 1e-8
    assert abs(primary["adjusted"] + 0.697435063) < 1e-8
    for (_, entry), sex in zip(a["model_only_sex"].items(), (1.0, 0.0), strict=True):
        assert entry["means"]["female"] == sex
    for name in p.FIT:
        assert (
            abs(
                sum(
                    c["visits"]["26"][name] * c["share"]
                    for c in a["model_only_sex"].values()
                )
                - primary[name]
            )
            < 1e-8
        )
        assert (
            0.0 < primary["target"]["6.5"][name] < primary["target"]["7.0"][name] < 1.0
        )
    for family, rows in a["groups"].items():
        for i, r in enumerate(rows):
            targets = b["pooled"][family][i]["means"]
            assert all(
                abs(r["balance"]["means"][k] - v) < 1e-6 for k, v in targets.items()
            )
            assert r["balance"]["effective"] > 500
            assert ("standardized" in r) == (family != "a1c")
            assert all(0.0 < v < 1.0 for v in r["below7"].values())
            fixed = a["same_female_share"][family][i]
            assert abs(fixed["balance"]["means"]["female"] - 201 / 410) < 1e-8
    # Generate a smaller independent cohort to test rebalancing and label isolation.
    monkeypatch.setattr(p, "N", 23000)
    q = p.draws(seed=42)
    w, d = p.arm_balance(q, b)
    for name in ("age", "a1c"):
        assert np.isclose(w @ q[name], arm[name]["mean"])
        assert np.isclose(
            w @ ((q[name] - arm[name]["mean"]) ** 2) * 410 / 409, arm[name]["sd"] ** 2
        )
    assert "group" not in q and d["max_gap"] < 1e-6
    original = p.describe_cells(q, b, p.predictions(q))
    again = deepcopy(b)
    for group in again["pooled"].values():
        for row in group:
            row["label"] = "unused"
    assert p.describe_cells(q, again, p.predictions(q)) == original
    with pytest.raises(ValueError, match="baseline extraction"):
        p.forecast(again)


def test_source_digest_mismatch_or_modified_design_fails_closed(tmp_path, monkeypatch):
    (tmp_path / src.REG).write_text("{}")
    with pytest.raises(ValueError, match="source version"):
        src.pinned(tmp_path, src.REG)
    data = src.read()
    data["sha256"][src.REG] = "changed"
    file = tmp_path / "broken.json"
    file.write_text(json.dumps(data))
    monkeypatch.setattr(src, "FILE", file)
    with pytest.raises(ValueError, match="file mismatch"):
        src.read()


def test_registered_numeric_forecasts_match_the_offline_snapshot():
    row = p.read()["main"]["visits"]["26"]
    path = p.FILE.with_name("EXPOSURE_COHORT_PIONEER_PLAN.md")
    lines = [t for t in path.read_text().splitlines() if t.startswith("| ")][1:]
    assert len(lines) == len(p.FIT)
    for name, text in zip(p.FIT, lines, strict=True):
        change = f"{row[name]:.4f}".replace("-", "−")
        below, lower = (f"{100 * level[name]:.2f}%" for level in row["target"].values())
        assert text.endswith(f"| {change} | {below} | {lower} |")
