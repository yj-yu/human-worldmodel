"""Controlled perturbations and missing baselines for synthetic profiles."""

import numpy as np
import pytest

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import response as r
from human_worldmodel.trials import variation as v


def test_matched_draws_and_relabeling():
    q = g.generate(1, seed=1245)
    other = {**q, "effects": np.zeros((1, 6)), "group": np.array([4])}
    for source in v.SOURCES:
        a = v.compare(q, other, source=source)
        assert a == v.compare(q, source=source)
        for x in a["metrics"].values():
            assert x["original"] == x["current"]
            assert x["difference"] == [0.0] * 3
    assert not np.array_equal(v.innovations(n=8), q["effects"])
    np.testing.assert_array_equal(v.innovations(n=8), v.innovations()[:8])
    np.testing.assert_array_equal(
        v.innovations(), g.generate(v.DRAWS, seed=1245, offset=v.OFFSET)["effects"]
    )


def test_ratio_of_areas_and_paired_percentiles():
    q = g.generate(1, seed=1245)
    b = {**q, "egfr": [35]}
    a = v.compare(q, b, hour=24)
    ratio = (q["egfr"][0] / 35) ** 0.333
    y = a["metrics"]
    assert a["n"] == 1024 and a["flagged"] == 2
    for key in ("original", "current", "difference"):
        np.testing.assert_allclose(y["auc"][key], y["cumulative"][key])
    assert y["auc"]["current"] == pytest.approx(np.array(y["auc"]["original"]) * ratio)
    h = y["delta_a1c"]
    assert h["current"] == pytest.approx([-1.159724, -0.593259, -0.297985], abs=1e-6)
    assert h["difference"] == pytest.approx([0.109068, 0.199240, 0.335035], abs=1e-6)
    # Quantiles of paired differences are not differences of quantiles.
    assert h["difference"][0] > 0 and not np.allclose(
        h["difference"], np.subtract(h["current"], h["original"])
    )
    assert v.compare(b, q)["metrics"]["delta_a1c"]["difference"] == pytest.approx(
        -np.array(h["difference"][::-1])
    )


def test_source_controls_and_distinct_time_scales():
    q = r.profile()
    x = {s: v.compare(q, source=s)["metrics"] for s in v.SOURCES}
    assert x["fixed"]["plasma"] == x["response"]["plasma"]
    assert x["all"]["plasma"] == x["pk"]["plasma"]
    assert len(set(x["response"]["delta_fpg"]["current"])) == 3
    assert len(set(x["fixed"]["delta_a1c"]["current"])) == 1
    assert x["all"]["auc"] == x["pk"]["auc"]
    early = v.compare(q, weeks=0, steady=False, hour=0.5)["metrics"]
    for k in ("delta_a1c", "delta_fpg", "plasma", "cumulative"):
        assert early[k]["current"] == [0.0] * 3
    assert early["auc"] == x["all"]["auc"]
    for row in v.compare(q, mg=0)["metrics"].values():
        assert row["current"] == [0.0] * 3


def test_scenarios_exclude_stored_assay_and_preserve_the_individual():
    q = r.profile(a1c=9, fpg=115)
    values = {k: a.copy() for k, a in q.items()}
    a = v.scenarios(q)
    assert all(np.array_equal(q[k], values[k]) for k in q)
    assert a == v.scenarios({k: x for k, x in q.items() if k != "fpg"})
    assert a == v.scenarios({**q, "fpg": [np.nan]})
    assert [r["fpg"] for r in a] == pytest.approx(
        [125.1001906, 208.7272516, 278.619098]
    )
    assert a[-1]["response"] is None
    assert a[0]["response"]["auc"] == a[1]["response"]["auc"]
    assert a[0]["response"]["delta_a1c"] > a[1]["response"]["delta_a1c"]
    for row in v.scenarios(g.generate(1), measured=True):
        if row["response"] is not None:
            assert row["response"]["baseline"] == pytest.approx(row["fpg"])


@pytest.mark.parametrize(
    "opts",
    [
        {"n": 0},
        {"n": 8193},
        {"seed": 3.5},
        {"source": "age"},
        {"hour": 24.1},
        {"mg": 17},
        {"steady": 3},
        {"weeks": 53},
    ],
)
def test_input_validation(opts):
    with pytest.raises(ValueError):
        v.compare(r.profile(), **opts)


def test_one_row_only():
    q = g.generate(2)
    with pytest.raises(ValueError):
        v.compare(q)
    with pytest.raises(ValueError):
        v.scenarios(q)
