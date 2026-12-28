"""The repeat rule uses within-person source variance and counts only."""

import json
from collections import defaultdict
from itertools import combinations

import numpy as np
import pytest

from tools.evidence import sole_repeat as fit
from tools.evidence import sole_repeat_eval as evaluate
from tools.evidence import sole_transfer as verify


def repeated():
    base = np.arange(10, dtype=float)[:, None, None] * np.ones((1, 81, 2))
    noise = np.array([-2, -1, 1, 2])[:, None, None]
    return [p + noise for p in base], base * 0.6 + 10.0


def test_pooled_noise_changes_fraction_and_reproduces_the_fixed_slope_at_the_source_count():
    x, y = repeated()
    p = fit.coefficients(x, y)
    assert p["degrees"] == 30
    assert p["B"] == pytest.approx(2 * np.var(np.arange(10), ddof=1))
    assert p["W"] == pytest.approx(2 * (4 + 1 + 1 + 4) / 3)
    assert p["C"] == pytest.approx(0.6 * p["B"])
    assert p["V"] == pytest.approx(p["B"] - p["W"] / 4)
    assert p["fixed"] == pytest.approx(0.6)
    assert p["C"] / (p["V"] + p["W"] / 4) == pytest.approx(p["fixed"])
    assert p["adaptive"]["1"] < p["fixed"] < p["adaptive"]["8"]
    assert p["comfortable"][0] == pytest.approx([4.5] * 2)
    x[1] = np.ones((1, 81, 2))
    z = fit.coefficients(x, y)
    assert z["W"] == pytest.approx(p["W"])
    assert z["fixed"] == pytest.approx(p["fixed"])
    assert z["meanInverse"] == pytest.approx((1 + 9 / 4) / 10)


def test_degenerate_counts_clipping_and_incomplete_input():
    x, y = repeated()
    with pytest.raises(ValueError, match="10"):
        fit.coefficients(x[:9], y[:9])
    with pytest.raises(ValueError, match="No repeat"):
        fit.coefficients([r[:1] for r in x], y)
    with pytest.raises(ValueError, match="variance"):
        fit.coefficients([x[0]] * 10, y)
    assert fit.coefficients(x, -y)["fixed"] == 0.0
    assert fit.coefficients(x, y * 5)["fixed"] == 1.0
    assert fit.coefficients([a + np.arange(4)[:, None, None] * 100 for a in x], y)["V"] == 0.0
    with pytest.raises(ValueError, match="slower"):
        fit.coefficients(x, y[:, :-1])
    x[0][1, 60, 0] = np.nan
    with pytest.raises(ValueError, match="comfortable"):
        fit.coefficients(x, y)


def test_aggregate_source_parameters_match_the_locked_formula():
    report = json.loads(fit.MODEL.read_text(encoding="utf-8"))
    assert report["plan"] == fit.PLAN
    assert set(report) == {"plan", "reference", "plates", "parameters"}
    for tag in fit.SCREENS:
        for side in "RL":
            p = report["parameters"][tag][side]
            assert p["people"] >= 10
            assert p["degrees"] == p["passes"][0] - p["people"]
            assert set(p["adaptive"]) == set(map(str, fit.BUDGETS))
            assert 0 < p["meanInverse"] <= 1
            assert 0 <= p["fixed"] <= 1
            assert p["V"] == pytest.approx(max(0, p["B"] - p["W"] * p["meanInverse"]))
            for k in fit.BUDGETS:
                assert p["adaptive"][str(k)] == pytest.approx(np.clip(p["C"] / (p["V"] + p["W"] / k), 0, 1))
            assert np.asarray(p["comfortable"]).shape == np.asarray(p["slower"]).shape == (81, 2)
            for j, k in enumerate(fit.CONDITIONS):
                assert p["passes"][j] + p["excluded"][j] <= report["plates"][side + "/" + k]["accepted"]


def test_complete_traversal_of_every_small_subset_agrees_with_the_two_terms():
    # Unequal pass counts force the 1/M correction and test the full sample.
    rng = np.random.default_rng(91)
    for m in (8, 9):
        x = rng.normal(size=(m, 81, 2))
        y = rng.normal(size=(81, 2))
        frozen = evaluate.load()["screened"]["R"]
        for k in fit.BUDGETS:
            values = np.stack([x[list(ids)].mean(axis=0) for ids in combinations(range(m), k)])
            risk = evaluate.components(x, y, frozen, k)
            for name, (intercept, a) in evaluate.rules(frozen, k).items():
                diff = intercept + a * values - y
                assert fit.inner(diff, diff).mean() == pytest.approx(sum(risk[name]), abs=1e-10)
                assert risk[name][1] == pytest.approx(a * a * risk["copy"][1])
                if m == k:
                    assert risk[name][1] == 0.0
        one = evaluate.components(x, y, frozen, 1)
        eight = evaluate.components(x, y, frozen, 8)
        shift = (sum(eight["fixed"]) - sum(eight["copy"])) - (sum(one["fixed"]) - sum(one["copy"]))
        assert shift == pytest.approx((1 - frozen["fixed"] ** 2) * (1 - 1 / 8) * evaluate.moments(x)[1])
    with pytest.raises(ValueError):
        evaluate.components(x[:5], y, frozen, 8)
    with pytest.raises(ValueError):
        evaluate.components(x, y, frozen, 4)
    x[0, 7, 1] = np.nan
    with pytest.raises(ValueError):
        evaluate.components(x, y, frozen, 8)


def test_no_target_in_the_slope_or_smaller_budget_cohort(tmp_path):
    file = tmp_path / "edited.json"
    file.write_text("{}")
    with pytest.raises(ValueError, match="frozen"):
        evaluate.load(file)
    p = evaluate.load()["screened"]["R"]
    rng = np.random.default_rng(8)
    g = defaultdict(lambda: defaultdict(list))
    for j in range(11):
        key = "hidden_" + str(j)
        count = 7 if j == 0 else 8
        g["screened", "R", "C"][key] = [(rng.normal(size=(81, 2)), 4.0) for _ in range(count)]
        g["screened", "R", "S"][key] = [(rng.normal(size=(81, 2)), 3.0)]

    def score():
        return evaluate.score(g, "R", "screened", p, rounds=30, draws=5)

    first = score()
    assert first["people"] == 10 and first["passes"] == [80, 10]
    assert first["speed"] == [4.0, 3.0]
    assert "hidden_" not in json.dumps(evaluate.plain(first))
    g["screened", "R", "S"]["hidden_0"][0][0][:] += 100
    assert evaluate.plain(first) == evaluate.plain(score())
    g["screened", "R", "S"]["hidden_1"][0][0][:] += 20
    second = score()
    assert first["overall"]["delta"] != second["overall"]["delta"]
    assert p == evaluate.load()["screened"]["R"]
    for k, row in first["budgets"].items():
        for name, v in row["models"].items():
            assert v["sampling"] == second["budgets"][k]["models"][name]["sampling"]
            assert v["rms"] ** 2 == pytest.approx(v["expected"])
    del g["screened", "R", "S"]["hidden_1"]
    assert score() == {"people": 9}


def test_public_scores_are_from_the_same_people_and_all_knot_averages_reconcile():
    report = json.loads(evaluate.OUTPUT.read_text(encoding="utf-8"))
    old = json.loads(verify.OUTPUT.read_text(encoding="utf-8"))
    assert set(report) == {"plan", "frozen", "model", "counts", "scores"}
    assert report["model"] == evaluate.DIGEST
    assert report["plan"] == fit.PLAN and report["frozen"] == evaluate.REVISION
    for side, n in [("R", 37), ("L", 34)]:
        base = old["screen"][f"main/{side}/C"]
        c = report["counts"][side + "/C"]
        assert base["accepted"] == c["allContacts"] and base["retainedPasses"] == c["allPasses"]
        for kind in evaluate.KINDS:
            r = report["counts"][side + "/" + kind]
            assert r["passes"] == (534 if kind == "C" else 535)
            assert r["screenedPasses"] <= r["allPasses"] <= r["passes"] - r["noPlate"]
            assert r["screenedContacts"] <= r["allContacts"] <= r["candidates"]
            assert (
                r["allContacts"]
                + sum(r.get(reason, 0) for reason in ("clock", "contact", "load", "axis", "medial"))
                == r["candidates"]
            )
        for tag in fit.SCREENS:
            v = report["scores"][tag][side]
            assert v["people"] == n and v["passes"][0] >= n * 8
            assert v["bootstrap"] == 10000 and v["draws"] == 1000
            changes = []
            gaps = []
            for k in fit.BUDGETS:
                row = v["budgets"][str(k)]
                models = row["models"]
                assert set(models) == {"adaptive", "fixed", "half", "mean", "full", "copy"}
                assert models["mean"]["sampling"] == 0
                for model in models.values():
                    assert model["expected"] == pytest.approx(
                        model["allMean"] + model["sampling"], abs=2e-6
                    )
                    assert model["rms"] ** 2 == pytest.approx(model["expected"], abs=3e-5)
                for key, a, b in [
                    ("adaptiveMinusFixed", "adaptive", "fixed"),
                    ("fixedMinusCopy", "fixed", "copy"),
                ]:
                    assert row[key]["delta"] == pytest.approx(
                        models[a]["expected"] - models[b]["expected"], abs=2e-6
                    )
                changes.append(row["adaptiveMinusFixed"]["delta"])
                gaps.append(row["fixedMinusCopy"]["delta"])
            assert v["overall"]["delta"] == pytest.approx(np.mean(changes), abs=2e-6)
            assert v["changeVsCopy"]["delta"] == pytest.approx(gaps[-1] - gaps[0], abs=2e-6)
            assert gaps == sorted(gaps)
