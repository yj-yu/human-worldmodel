"""Matched-time kinetic inequalities and a held-out group concentration file."""

from __future__ import annotations

import numpy as np
import pytest

from tools.evidence import cohort_split as locked
from tools.evidence import cohort_split_score as check


def test_scores_use_only_the_frozen_times_and_unit_scale():
    data = check.read()
    t = np.asarray(data["hours"])
    y = np.asarray(data["plasma_ng_ml"])
    assert y.max() == pytest.approx(83.004819)
    methods = check.frozen(t)
    assert 22 not in t and 22.0 in locked.read()["hours"]
    for k, v in methods.items():
        r = data["scores"][k]
        for tag, mask in (("first", t <= 12), ("evening", t > 12), ("all", t >= 0)):
            assert r[tag]["n"] == int(sum(mask))
            assert r[tag]["mae"] == pytest.approx(np.mean(abs(v[mask] - y[mask])))
            assert r[tag]["bias"] == pytest.approx(np.mean(v[mask] - y[mask]))
        assert r["profile"]["area"] == pytest.approx(
            r["profile"]["early_area"] + r["profile"]["late_area"]
        )
    a, b = data["scores"]["periodic"], data["scores"]["delay"]
    assert a["evening"]["mae"] == pytest.approx(16.6504, abs=5e-5)
    assert b["evening"]["mae"] == pytest.approx(4.7149, abs=5e-5)
    assert data["comparison"]["better"] == 9
    assert data["comparison"]["worse_at"] == [16.0]
    assert data["comparison"]["omit_one_max"] < -9.0
    with pytest.raises(ValueError):
        check.frozen([15.55])


def test_any_same_nonnegative_kernel_has_a_shared_error_floor():
    data = check.read()
    z = data["post_hoc_constraint"]
    assert z["violations"] == 8 and len(z["pairs"]) == 10
    assert z["finite_floor"] == pytest.approx(8.5439806)
    assert z["periodic_floor"] == pytest.approx(8.86499883)
    assert z["min_max_error"] == pytest.approx(25.58479)
    assert data["scores"]["periodic"]["all"]["mae"] >= z["periodic_floor"]
    assert data["scores"]["twice"]["all"]["mae"] >= z["finite_floor"]
    assert data["scores"]["delay"]["all"]["mae"] < z["finite_floor"]
    t = np.asarray([0.0, 1.0, 4.0, 12.0, 13.0, 16.0, 24.0])
    y = np.asarray([3.0, 6.0, 5.0, 2.0, 3.0, 7.0, 8.0])
    a = check.matched(t, y)
    assert a["periodic_floor"] == pytest.approx((6 + 3 + 2) / 7)
    assert a["finite_floor"] == pytest.approx(4 / 7)
    for bad in (t[:-1], np.array([0.0, 12.0, 12.0, 24.0]), t[1:]):
        with pytest.raises(ValueError):
            check.matched(bad, np.ones_like(bad))


def test_positive_periodic_filter_cannot_amplify_a_uniform_perturbation():
    fit = locked.inputs()
    h = np.asarray(check.read()["hours"])
    t = np.array([0.0, 1.0, 2.0, 6.0, 18.0, 24.0])
    cols = [locked.at(h, (t, y), fit) for y in np.eye(len(t))]
    for name in ("periodic", "delay", "delay_extent"):
        gain = 1.0 if name != "delay_extent" else 0.5 * (1 + fit["extent"])
        a = np.array([c[name] for c in cols])
        assert a.min() >= -1.0e-13
        np.testing.assert_allclose(a.sum(axis=0), gain, atol=1e-10)
    c = check.read()["comparison"]
    assert c["uniform_perturbation_limit"] == pytest.approx(-0.25 * c["difference"])
