"""Crossed synthetic strata and gap decompositions, independent of group labels."""

import itertools
import json

import numpy as np
import pytest

from human_worldmodel import cli
from human_worldmodel.trials import generator as g
from human_worldmodel.trials import intersections as c
from human_worldmodel.trials import report
from human_worldmodel.trials import response as r


def test_crosses_partition_even_after_screening_and_keep_empty_cells():
    demo = g.generate(1612, seed=822)
    for length in range(4):
        for axes in itertools.combinations(range(3), length):
            table = dict(c.cells(demo, axes))
            assert len(table) == np.prod([len(c.LEVELS[i]) for i in axes])
            assert np.all(np.stack(list(table.values())).sum(axis=0) == 1)
    result = report.cohort(n=500, preset="NCT01734785", intersections=True, arms=3)
    tab = result["intersections"]["cells"]
    assert len(tab) == 72
    assert tab[c.ALL]["n"] == result["paired"]["n"] == 154
    assert any(row == {"n": 0} for row in tab.values())
    for a, row in result["strata"]["age"].items():
        b = tab[a + "/all/all"]
        assert b["n"] == row["n"]
        assert b["mean"][0] == pytest.approx(row["delta_a1c_pp"]["mean"])
        assert b["p10_median_p90"][2][2] == pytest.approx(row["auc_ss_ng_h_ml"]["p90"])
    for cell in tab.values():
        if cell["n"]:
            assert np.asarray(cell["components_vs_all"]).sum(axis=0) == pytest.approx(
                cell["minus_all"], abs=1e-9
            )
            assert cell["minus_all"] == pytest.approx(
                np.subtract(cell["mean"], tab[c.ALL]["mean"]), abs=1e-9
            )


def test_reference_and_contributions_match_all_orders():
    q = g.generate(3, seed=164)
    opts = {
        "variable": True,
        "measured": True,
        "smoking": "former",
        "background": "metformin",
    }
    parts, anchor = c.contributions(q, mg=25, weeks=13.5, **opts)

    # Deliberately build a separate game with all 720 input orders.
    def endpoint(keys):
        group = dict(q)
        for k, v in c.BASE.items():
            if ("age_duration" if k in ("age", "duration") else k) not in keys:
                group[k] = np.full(3, v)
        if "effects" not in keys:
            group["effects"] = np.zeros_like(q["effects"])

        def score(sex):
            y = r.response(r.parameters({**group, "female": sex}, **opts), 25, 13.5)
            return np.stack([y[k] for k in c.OUTPUTS], axis=1)

        return (
            score(q["female"])
            if "recorded_sex" in keys
            else 0.5 * (score(np.ones(3, bool)) + score(np.zeros(3, bool)))
        )

    game = {
        frozenset(ix): endpoint(ix)
        for n in range(7)
        for ix in itertools.combinations(c.BLOCKS, n)
    }
    check = np.zeros_like(parts)
    for order in itertools.permutations(c.BLOCKS):
        chosen = frozenset()
        for k in order:
            diff = game[chosen | {k}] - game[chosen]
            check[:, c.BLOCKS.index(k)] += diff / 720
            chosen = chosen | {k}
    np.testing.assert_allclose(check, parts, rtol=1e-11, atol=1e-11)
    np.testing.assert_allclose(game[frozenset()][0], anchor)
    np.testing.assert_allclose(parts.sum(axis=1) + anchor, game[frozenset(c.BLOCKS)])


def test_no_category_effect_or_phantom_terms():
    q = g.generate(133, seed=1245)
    a, ref = c.contributions(q, variable=False)
    assert np.all(a[:, c.BLOCKS.index("effects")] == 0)
    assert np.all(a[:, c.BLOCKS.index("fpg"), 2] == 0)
    relabel = {**q, "group": (q["group"] + 2) % 5, "a1c": np.full(133, 7.5)}
    b, _ = c.contributions(relabel, variable=False)
    assert np.array_equal(a, b)
    at, _ = c.contributions(q, weeks=0, variable=False)
    assert np.all(at[:, :, :2] == 0)
    np.testing.assert_allclose(at[:, :, 2], a[:, :, 2])
    assert np.allclose(ref, c.contributions(q, variable=True)[1])


def test_cli_preserves_full_grid_if_empty(capsys):
    args = [
        "cohort",
        "--n",
        "10",
        "--max-age",
        "25",
        "--screen",
        "NCT04531462",
        "--intersections",
    ]
    assert not cli.main([*args, "--json"])
    obj = json.loads(capsys.readouterr().out)["intersections"]
    assert obj["reference"]["mean"] is None
    assert list(obj["cells"].values()) == [{"n": 0}] * 72
    assert not cli.main(["cohort", "--n", "17", "--intersections"])
    msg = capsys.readouterr().out
    assert "Fewer than 30" in msg and "recorded sex" in msg
    assert "intersections" not in report.cohort(n=5)
    with pytest.raises(TypeError):
        report.cohort(intersections=1)


def test_boundaries_and_bad_input():
    demo = g.generate(4)
    demo["age"] = np.array([44, 45, 64, 65])
    masks = dict(c.cells(demo, (0,)))
    assert [m.sum() for m in masks.values()] == [1, 2, 1]
    with pytest.raises(ValueError):
        list(c.cells(demo, (3,)))
    with pytest.raises(ValueError):
        list(c.cells({**demo, "group": np.array([0, 1, 2, 5])}))
    with pytest.raises(ValueError):
        list(c.cells({**demo, "female": np.array([1, 1, 0, 0])}))
