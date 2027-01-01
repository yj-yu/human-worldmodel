"""Screen fixed synthetic adults before assigning arms, without redrawing survivors."""

import itertools
import json

import numpy as np
import pytest

from human_worldmodel import cli
from human_worldmodel.trials import generator as g
from human_worldmodel.trials import parallel, report
from human_worldmodel.trials import response as r
from human_worldmodel.trials import screening as s
from tools.evidence import cohort_forecast as former
from tools.evidence import cohort_screening as results


def test_every_study_matches_the_original_filters_at_boundaries():
    results.verify()
    q = g.generate(20000, seed=4108)
    for key in s.PRESETS:
        rule = s.make(key)
        np.testing.assert_array_equal(rule.keep(q), former.eligible(q, key))
        assert rule.record()["preset"] == key
        for name, limits in rule.record()["ranges"].items():
            x = {
                k: np.full(6, 0.5 * (lo + hi))
                for k, (lo, hi) in rule.record()["ranges"].items()
            }
            x[name] = np.array([v + d for v in limits for d in [-1e-6, 0, 1e-6]])
            mask = rule.keep(x)
            # Compare the original predicate only inside generator support.
            take = (x[name] >= r.LIMITS[name][0]) & (x[name] <= r.LIMITS[name][1])
            np.testing.assert_array_equal(mask[take], former.eligible(x, key)[take])
            assert mask[1] == (name != "bmi" or key not in s.OPEN)
            assert mask[4]
    assert s.make("NCT02589639", open_bmi=False).preset is None
    assert s.make("NCT01193218", {"age": (65, 79)}).preset is None


def test_precision_changes_membership_only_and_preserves_strict_bounds():
    q = g.generate(5)
    q["a1c"] = np.array([7.94, 7.95, 7.96, 8, 8.1])
    q["bmi"] = np.array([22.05, 21.99, 22.01, 22.05, 22.051])
    q["fpg"] = np.array([240, 240, 240, 240.5, 240.4])
    copy = {k: v.copy() for k, v in q.items()}
    rule = {"a1c": (8, 10.5), "bmi": (22, 48), "fpg": (75, 240)}
    np.testing.assert_array_equal(
        s.make(filters=rule, reported=True, open_bmi=True).keep(q), [0, 0, 0, 0, 1]
    )
    np.testing.assert_array_equal(
        s.make(filters=rule, reported=True).keep(q), [0, 1, 1, 0, 1]
    )
    assert not s.make(filters=rule).keep(q).any()
    for k in q:
        np.testing.assert_array_equal(q[k], copy[k])
    q.pop("fpg")
    assert s.make().keep(q).all()
    with pytest.raises(KeyError):
        s.make("NCT01193218").keep(q)


def test_attribution_matches_averaging_all_orders():
    q = g.generate(n=97, seed=87108)
    rule = s.make("NCT01649297", {"duration": (2, 12), "age": (27, 55)})
    keep, a = s.audit(rule, q)
    failures = rule.failures(q)
    counts = {k: [] for k in s.KEYS}
    for perm in itertools.permutations(s.KEYS):
        left = np.ones(len(keep), bool)
        for name in perm:
            counts[name].append(int((left & failures[name]).sum()))
            left &= ~failures[name]
        np.testing.assert_array_equal(keep, left)
    assert sum(v["share"] for v in a["reasons"].values()) == pytest.approx(
        len(keep) - keep.sum()
    )
    assert a["overlap"] + sum(
        v["only"] for v in a["reasons"].values()
    ) + keep.sum() == len(keep)
    for name, values in counts.items():
        stat = a["reasons"][name]
        assert stat["share"] == pytest.approx(np.mean(values))
        assert stat["only"] == min(values) and stat["any"] == max(values)


def test_preserve_original_slots_and_potential_outcomes_through_screen():
    q = g.generate(n=500, seed=1245)
    mask = s.make("NCT01734785").keep(q)
    index = np.flatnonzero(mask)
    assert mask.sum() == 154 and not mask.all()
    full = parallel.background(1245, 500, 0.6)
    np.testing.assert_array_equal(
        parallel.background(1245, len(index), 0.6, index), full[mask]
    )
    np.testing.assert_array_equal(
        parallel.ranks(len(index), 1245, index), parallel.ranks(500, 1245)[:, index]
    )
    orig = report.cohort(arms=3)
    changed = report.cohort(preset="NCT01734785", arms=3)
    assert "screening" not in orig
    audit = changed["screening"]
    assert (
        audit["all"] == orig["paired"]
        and audit["eligible"] == 154
        and audit["excluded"]["n"] == 346
    )
    assert sum(a["n"] for a in changed["parallel"]["arms"].values()) == len(index)
    for bands in audit["strata"].values():
        assert sum(a["eligible"] for a in bands.values()) == 154
        assert sum(a["candidates"] for a in bands.values()) == 500
    assert changed["paired"]["delta_a1c_pp"]["mean"] == pytest.approx(
        r.response(r.parameters(q), 10, 24)["delta_a1c"][mask].mean()
    )
    assert report.cohort(filters={}, arms=3)["parallel"] == orig["parallel"]
    assert (
        changed["parallel"]
        == report.cohort(arms=3, preset="NCT01734785", reported=False)["parallel"]
    )
    for invalid in [[0, 0], [-1, 2], [3.2, 3], [1], [1, 5000]]:
        with pytest.raises(ValueError):
            parallel.ranks(2, 1245, invalid)


def test_no_enrollment_does_not_create_replacements_or_effects(capsys):
    opts = [
        "cohort",
        "--n",
        "20",
        "--arms",
        "3",
        "--max-age",
        "40",
        "--screen",
        "NCT04531462",
    ]
    assert cli.main(opts + ["--json"]) == 0
    obj = json.loads(capsys.readouterr().out)
    assert obj["screening"]["eligible"] == 0 and obj["paired"] == {"n": 0}
    assert "parallel_unavailable" in obj and "parallel" not in obj
    assert cli.main(opts) == 0 and "0/20 pass" in capsys.readouterr().out
    assert (
        cli.main(
            [
                "cohort",
                "--screen",
                "NCT02589639",
                "--no-open-bmi",
                "--reported",
                "--screen-age",
                "60",
                "79",
                "--json",
            ]
        )
        == 0
    )
    d = json.loads(capsys.readouterr().out)
    assert d["screening"]["reported"] and d["screening"]["preset"] is None
    assert d["screening"]["ranges"]["age"] == [60, 79]
    assert "effects" not in d["screening"] and "age" not in d["paired"]
    assert cli.main(["cohort", "--screen-egfr", "130", "40"]) == 1
    for patch in [
        {"preset": "bad"},
        {"reported": 2},
        {"open_bmi": 0},
        {"filters": []},
        {"filters": {"group": [0, 1]}},
        {"filters": {"fpg": (72, 240)}},
        {"filters": {"a1c": [8, np.inf]}},
        {"filters": {"age": [30.5, 60]}},
        {"filters": {"age": [True, 60]}},
        {"filters": {"duration": [7]}},
        {"filters": {"egfr": [np.nan, 89]}},
    ]:
        with pytest.raises(ValueError):
            report.cohort(**patch)


def test_screen_rate_diagnostics_keep_different_populations_separate():
    d = results.read()
    assert d["passes"] is True
    for branch, n, protocols in (("exam", 383, 6), ("fasting", 201, 10)):
        table = d[branch]
        assert table["n"] == n
        for key in map(str, results.SEEDS):
            trial = table[key]
            assert len(trial["studies"]) == protocols
            for study, row in trial["studies"].items():
                assert set(row["models"]) == set(results.METHODS)
                for v in row["models"].values():
                    assert v["pass_pct"] - row["observed_pct"] == pytest.approx(
                        v["delta"], abs=2e-7
                    )
                    assert v["df"] == 15 and v["lo"] < v["delta"] < v["hi"]
                if branch == "exam":
                    assert s.PRESETS[study].get("fpg", (75, 260))[1] == 260
            for name, stats in results.scores(trial["studies"]).items():
                assert stats == pytest.approx(trial["scores"][name], abs=2e-7)
    key = str(results.SEEDS[0])
    fast = d["fasting"][key]["scores"]
    assert fast["joint"]["mae"] < fast["empirical"]["mae"]
    assert fast["rounded"]["mae"] < fast["joint"]["mae"]
    all_rows = d["exam"][key]["scores"]
    assert all_rows["joint"]["mae"] > all_rows["empirical"]["mae"]
