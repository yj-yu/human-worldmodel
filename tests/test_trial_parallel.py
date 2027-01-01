"""Exact randomization checks, synthetic-only CLI and cross-engine invariants."""

import itertools
import json

import numpy as np
import pytest

from human_worldmodel import cli
from human_worldmodel.trials import generator as g
from human_worldmodel.trials import parallel as a
from human_worldmodel.trials import report
from human_worldmodel.trials import response as r


def test_background_assumption_tracks_an_observed_sd():
    from tools.evidence import cohort_score

    study = "NCT01370005"
    ref = cohort_score.read()[study]
    placebo = ref["arms"]["0"]
    assert cohort_score.b.STUDIES[study].weeks == 12
    assert ref["spread"] == "Standard Deviation" and placebo["n"] == 271
    assert a.REFERENCE_SD == placebo["spread"]


def test_counter_slots_and_randomization_balance():
    q = g.generate(500, seed=1245)
    y = np.zeros((3, 500))
    u = a.ranks(500, 1245)
    assert u.dtype == np.uint32
    for i in [0, 19, 399]:
        np.testing.assert_array_equal(
            (u[i].astype(float) + 0.5) / 2**32, g.uniforms(1245, 500, i * 8192)[:, 19]
        )
    assert len(np.unique(u)) == u.size
    for scheme in a.SCHEMES:
        blocks, ids, weights, _ = a.allocate(q, y, scheme, 1245, 19)
        np.testing.assert_array_equal(np.bincount(ids), [167, 167, 166])
        np.testing.assert_allclose(np.bincount(ids, weights), [1, 1, 1])
        for block in blocks:
            assert np.ptp(np.bincount(ids[block])) <= 1
            np.testing.assert_allclose(
                np.bincount(ids[block], weights[block]), np.full(3, len(block) / 500)
            )


def test_exact_variance_exhausts_all_small_design_assignments():
    n = 6
    x = np.array([10, 21, 1, 14, 3, 4], float)
    y = np.array([2, 8, 11, -4, 25, 3], float)
    for sizes in [(3, 3), (1, 5), (2, 2), (2, 1)]:
        nx, ny = sizes
        differences = []
        for ids in itertools.permutations(range(n), nx + ny):
            differences.append(x[list(ids[:nx])].mean() - y[list(ids[nx:])].mean())
        assert np.var(differences) == pytest.approx(a.variance(x, y, nx, ny))
        assert np.mean(differences) == pytest.approx(x.mean() - y.mean())


def test_allocation_draw_changes_measurement_only():
    x = report.cohort(arms=3)
    y = report.cohort(arms=3, draw=2)
    assert x["paired"] == y["paired"]
    u = x["parallel"]
    assert u["contrasts"]["25-10"]["positive"] == 53
    assert u["contrasts"]["10-0"]["paired"] == pytest.approx(
        x["paired"]["delta_a1c_pp"]["mean"]
    )
    for k, v in u["contrasts"].items():
        compare = y["parallel"]["contrasts"][k]
        assert v["estimate"] != compare["estimate"]
        for label, val in v.items():
            if label != "estimate":
                assert val == compare[label]
        assert abs(v["mean_draws"] - v["paired"]) < v["allocation_sd"] * 0.2
        i, j = k.split("-")
        assert v["estimate"] == pytest.approx(
            u["arms"][i]["mean_change_pp"] - u["arms"][j]["mean_change_pp"]
        )
    for choice in ["age-sex", "renal-glucose"]:
        blocked = report.cohort(arms=3, scheme=choice)["parallel"]
        assert blocked["contrasts"]["10-0"]["paired"] == pytest.approx(
            x["paired"]["delta_a1c_pp"]["mean"]
        )
        assert sum(blocked["stratum_sizes"]) == 500


def test_endpoint_noise_is_shared_across_potential_outcomes():
    for weeks in [0, 24]:
        x = report.cohort(n=12, arms=2, weeks=weeks, mg=25)
        z = report.cohort(n=12, arms=2, weeks=weeks, mg=25, sd=0)
        assert x["paired"] == z["paired"]
        t = x["parallel"]["contrasts"]["25-0"]
        assert t["paired"] == pytest.approx(
            z["parallel"]["contrasts"]["25-0"]["paired"]
        )
        if not weeks:
            assert t["allocation_sd"] == t["estimate"] == 0
        else:
            assert t["estimate"] != z["parallel"]["contrasts"]["25-0"]["estimate"]


@pytest.mark.parametrize(
    "opts",
    [
        {"arms": 3, "n": 2},
        {"arms": 2, "n": 1},
        {"arms": 3, "n": 5001},
        {"arms": True},
        {"arms": 2, "sd": np.nan},
        {"arms": 3, "sd": -1},
        {"arms": 3, "draw": 401},
        {"arms": 3, "scheme": "unknown"},
        {"n": 5, "arms": 3, "scheme": "age-sex"},
        {"mg": 0},
        {"scheme": "age-sex"},
        {"draw": 2},
    ],
)
def test_invalid_scenarios_are_rejected(opts):
    with pytest.raises(ValueError):
        report.cohort(**opts)


def test_cli_has_no_store_dependency(tmp_path, monkeypatch, capsys):
    monkeypatch.chdir(tmp_path)
    assert (
        cli.main(
            [
                "cohort",
                "--arms",
                "3",
                "--min-age",
                "65",
                "--max-age",
                "79",
                "--female-share",
                "1",
                "--mix",
                "0",
                "0",
                "0",
                "5",
                "0",
                "--n",
                "45",
                "--json",
            ]
        )
        == 0
    )
    d = json.loads(capsys.readouterr().out)
    assert d["strata"]["us_survey_group"]["asian"] == d["paired"]
    assert d["strata"]["age"]["20-44"] == {"n": 0}
    assert d["strata"]["recorded_sex"]["M"] == {"n": 0}
    assert "effects" not in d and "rows" not in d
    assert [v["n"] for v in d["parallel"]["arms"].values()] == [15, 15, 15]
    assert cli.main(["cohort", "--direct-fpg", "--fixed-effects", "--n", "1"]) == 0
    assert "Synthetic research" in capsys.readouterr().out
    assert cli.main(["cohort", "--arms", "2", "--sd", "nan"]) == 1
    assert "Error" in capsys.readouterr().err
    assert not list(tmp_path.iterdir())


def test_identical_profiles_retain_zero_allocation_variance():
    q = {k: np.repeat(v, 30, axis=0) for k, v in r.profile().items()}
    c = a.run(q, r.parameters(q), seed=91, sd=0, scheme="age-sex")["contrasts"]
    for d in c.values():
        assert d["allocation_sd"] < 1e-14
        assert d["estimate"] == pytest.approx(d["paired"])
