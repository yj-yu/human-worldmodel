"""Numerical sensitivity of the published-means comparison."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_integration as e


def test_center_paths_match_prior_and_sparse_cells_mix_before_conditioning():
    for meal in ("fast", "fed"):
        paths = list(e.paths(meal, np.zeros((1, 4))))
        assert paths == list(e.r.prior(meal, 1))
        group = e.m.expand(paths)
        pooled = e.pool([group, group])
        assert pooled.error < 1e-7
        assert len(pooled.central().weights) == len(paths) * 2
        assert pooled.weights.sum() == pytest.approx(1)
        v = e.cases()["gem" if meal == "fed" else "rif"]
        hours = e.m.panel("both", max(v["early"]))
        args = v["mg"], hours, [v["early"][h] for h in hours]
        for bank in (pooled, pooled.central()):
            fit = e.m.posterior(bank, *args)
            assert fit.prob.sum() == pytest.approx(1)
            assert (fit.mean * bank.absorbed <= 1 + 1e-12).all()
            x, urine = e.m.observe(bank, *args)
            np.testing.assert_allclose(
                x, v["mg"] * ((fit.prob * fit.mean) @ bank.plasma)
            )
            np.testing.assert_allclose(
                urine, 100 * ((fit.prob * fit.mean) @ bank.parent)
            )
        np.testing.assert_allclose(
            e.m.observe(group, *args), e.m.observe(pooled, *args)
        )
    for bad in ([], [[1, 1, 1]], [[1, 1, 1, 4]], [[1, np.nan, 1, 1]]):
        with pytest.raises(ValueError):
            list(e.paths("fed", bad))
    with pytest.raises(ValueError):
        e.pool([])


def test_scrambles_preserve_all_template_and_cell_prefixes(monkeypatch):
    special = pytest.importorskip("scipy.special")
    monkeypatch.setattr(e, "LOG_N", 4)
    banks = []
    for seed in e.SEEDS[:2]:
        large = e.nodes(seed, 4)
        small = e.nodes(seed, 2)
        assert abs(large).max() < e.BOUND
        np.testing.assert_array_equal(large[:4], small)
        z = e.restrictions(e.net("fed", seed, 4), 2)
        direct = e.net("fed", seed, 2)
        for field in e.COLUMNS:
            np.testing.assert_allclose(getattr(z, field), getattr(direct, field))
        banks.append(z)
    assert not np.array_equal(banks[0].plasma, banks[1].plasma)
    combined = e.pool(banks)
    points = [q for seed in e.SEEDS[:2] for q in e.paths("fed", e.nodes(seed, 2))]
    same = e.m.expand([(k, p, w / 2) for k, p, w in points])
    for field in e.COLUMNS:
        np.testing.assert_allclose(getattr(combined, field), getattr(same, field))
    v = e.cases()["gem"]
    panel = e.m.panel("both", 23)
    args = combined, v["mg"], panel, [v["early"][h] for h in panel]
    expected = e.m.observe(*args)
    np.testing.assert_allclose(
        e.m.observe(*args, logcdf=special.log_ndtr), expected, rtol=1e-9
    )
    rows = e.evaluate(combined, "fed")
    assert rows["gem"]["fit"][e.m.MAIN]["later"][36] == pytest.approx(
        expected[0][e.m.CLOCK.index(36)]
    )
    with pytest.raises(ValueError):
        e.nodes(0, 2, bound=4.0)
    with pytest.raises(ValueError):
        e.restrictions(combined, 0)


def test_recompute_late_errors_and_contrasts_from_predictions():
    d = json.loads(e.OUT.read_text())
    assert d["seeds"] == list(e.SEEDS) == list(range(19000, 19008))
    assert d["log_n"] == e.LOG_N == 11 and d["bound"] == e.BOUND == 3.5
    assert d["mass_error"] < 1e-8
    report = d["pooled"]
    x = report["groups"]
    assert set(e.cases()) == set(x) and len(x) == 27
    assert sum(len(v["later"]) for v in e.cases().values()) == 74
    for row in x.values():
        assert set(row["fit"]) == set(e.METHODS)
        for pred in row["fit"].values():
            pred["later"] = {float(h): v for h, v in pred["later"].items()}
    check = e.summarize(x)
    for subset in ("reference", "primary", "transfer"):
        for method in e.METHODS:
            assert check[subset][method] == pytest.approx(
                report[subset][method], abs=1e-9
            )
    factors = check["contrasts"]["factor"]
    assert factors == pytest.approx(report["contrasts"]["factor"], abs=1e-9)
    assert (
        factors["wide_last"]
        < factors["hold_both"]
        < factors[e.m.MAIN]
        < factors[e.m.BASE]
    )
    assert check["verdict"]["passed"]
    assert check["primary"][e.m.MAIN]["mae"] == pytest.approx(0.5147, abs=0.0001)
    assert check["primary"][e.m.BASE]["mae"] > 2.5
    for trial in e.f.TRANSFER:
        stats = check["trials"][trial]
        assert stats[e.m.MAIN]["mae"] < stats[e.m.BASE]["mae"]
    for order in (3, 5):
        res = e.discrepancies(e.audit(order), check)
        for method, v in res.items():
            cached = d["checks"]["grid" + str(order)]["difference"][method]
            # Carrying forward a reading gives a zero difference in every group.
            if v["max"] > 0:
                assert v["group"] == cached["group"]
            assert v["mae"] == pytest.approx(cached["mae"], abs=1e-9)
            assert v["max"] == pytest.approx(cached["max"], abs=1e-9)
    for name in ["quarter", *map(str, e.SEEDS)]:
        y = d["checks"][name]
        assert y["verdict"]["passed"]
        assert y["difference"][e.m.MAIN]["max"] < (0.025 if name == "quarter" else 0.08)
        assert (
            abs(y["primary"][e.m.MAIN]["mae"] - check["primary"][e.m.MAIN]["mae"])
            < 0.02
        )
