"""Order checks on artificial data, and aggregate assertions for CC0 tables."""

from copy import deepcopy

import numpy as np
import pytest

from tools.evidence import cohort_urine_audit as u


def dummy():
    test = np.arange(1, 17, dtype=float)
    volume = np.linspace(110, 170, len(test))
    product = test * volume / 100
    cum = np.cumsum(product)
    return np.column_stack((test, volume, volume / 100, product, cum, cum / 1000))


def test_artificial_reordering_alters_running_statistic_but_not_amount():
    raw = dummy()
    a = u.audit(raw)
    rev = raw[::-1].copy()
    rev[:, 4] = np.cumsum(rev[:, 3])
    rev[:, 5] = rev[:, 4] / 1000
    b = u.audit(rev)
    assert a["row_matches"] == b["row_matches"] == 15
    assert a["mean_g_if"] == pytest.approx(b["mean_g_if"])
    assert a["stored_geo"] == pytest.approx(b["reverse_geo"])
    assert a["stored_geo"] < b["stored_geo"]
    # Order alone cannot establish an initial value of zero.
    raw[:, 4] += 90
    raw[:, 5] = raw[:, 4] / 1000
    c = u.audit(raw)
    assert not c["first_equals_product"] and c["row_matches"] == 15
    assert c["stored_geo"] > a["stored_geo"]
    assert c["forward_geo"] == a["forward_geo"]
    # Perturb one reading instead of recomputing a running total.
    raw[7, 4] += 7
    raw[7, 5] = raw[7, 4] / 1000
    assert u.audit(raw)["row_matches"] == 13


def test_shape_and_unit_checks_fail_closed():
    raw = dummy()
    for bad in (raw[1:], raw.T, -raw, raw * np.nan):
        with pytest.raises(ValueError):
            u.audit(bad)
    for j in range(6):
        bad = raw.copy()
        bad[1, j] *= 1.01
        with pytest.raises(ValueError):
            u.audit(bad)


def test_validation_uses_both_formulas_and_cache():
    a = dummy()
    table = [["Sample No."]] + [[f"synthetic-{i}", *r] for i, r in enumerate(a)]
    table.append([None] * 5 + ["GEO MEAN", u.geometric(a[:, 5])])
    expr = deepcopy(table)
    expr[-1][6] = "=GEOMEAN(G2:G17)"
    assert u.sheet(table, expr)["formula_count"] == 0
    for i in range(3, 18):
        expr[i - 1][5] = f"=SUM(F{i - 1},E{i})"
    assert u.sheet(table, expr)["formula_count"] == 15
    expr[3][5] = "=SUM(F1,E4)"
    with pytest.raises(ValueError, match="formulas"):
        u.sheet(table, expr)
    table[3][0] = table[4][0]
    with pytest.raises(ValueError, match="distinct"):
        u.sheet(table, expr)


def test_excluded_aggregate_is_order_sensitive():
    d = u.read()
    assert d["eligible_for_mass_validation"] is False
    rows = [r for p in d["periods"].values() for r in p["intervals"].values()]
    assert len(rows) == 8 and all(q["n"] == 16 for q in rows)
    assert sum(q["row_matches"] for q in rows) == 120
    assert sum(q["formula_count"] for q in rows) == 105
    assert sum(q["first_equals_product"] for q in rows) == 6
    for v in d["periods"].values():
        assert list(v["intervals"]) == list(u.TIMES)
        assert sum(q["mean_g_if"] for q in v["intervals"].values()) == pytest.approx(
            v["sum_mean_g_if"]
        )
        for q in v["intervals"].values():
            assert q["forward_geo"] != q["reverse_geo"]
            assert not any(isinstance(x, (dict, list)) for x in q.values())
