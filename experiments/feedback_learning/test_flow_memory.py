# SPDX-License-Identifier: MIT
"""Synthetic leak checks and accounting for a held visit."""

import numpy as np

import flow_fit as ff
from flow_memory import predictions
from flow_memory_checks import check_link, compare_conditions
from flow_memory_model import BOTH, center, fit, slopes


def test_sources_only():
    rng = np.random.default_rng(118)
    pop = ff.model.evaluate(np.zeros(14), ff.DESIGN)[:, :, ff.TIMES]
    train = pop[None] * rng.uniform(0.7, 1.3, size=(7, 3, 2, 1))
    kg = np.linspace(65, 87, 7)
    f = fit(train, kg)
    held = train[:2]
    for h, s in enumerate(BOTH):
        permitted = held[:, list(s)]
        forecast, c = f.predict(h, s, permitted)
        assert forecast.shape == (2, len(ff.TIMES))
        assert np.max(f.check(h, c[0])) < 1e-9
        for bad in [(h,), (s[0], s[0]), (0, 1, 2)]:
            with np.testing.assert_raises(ValueError):
                f.predict(h, bad, held[:, list(bad)])
        if h == 0:
            with np.testing.assert_raises(ValueError):
                f.predict(h, s, permitted, variable="mass", mass=kg[:2])
        else:
            with np.testing.assert_raises(ValueError):
                f.predict(h, s, permitted, variable="mass")
        with np.testing.assert_raises(ValueError):
            center(pop.mean(-1), s, permitted[:, :1])
    # Refit after altering a target. None of that person's feasible
    # predictions for that visit can see the change.
    small = train[:4]
    p, _, single, _, _, _ = predictions(small, kg[:4])
    for h in range(3):
        edit = small.copy()
        edit[0, h] *= 1.4
        q, _, aux, _, _, _ = predictions(edit, kg[:4])
        for method in p:
            if method != "hindsight":
                np.testing.assert_array_equal(p[method][0, h], q[method][0, h])
        np.testing.assert_array_equal(single[0, :, h], aux[0, :, h])


def test_coefficient_and_direct_control():
    rng = np.random.default_rng(801)
    r = rng.uniform(0.01, 0.98, size=(3, 12))
    x = rng.normal(size=(8, 3, 2))
    b = np.array([0.013, 0.042])
    y = r * (1 + x @ b)[..., None]
    np.testing.assert_allclose(slopes(r, y, x), b, atol=1e-12)
    np.testing.assert_array_equal(slopes(r, y, np.zeros_like(x)), np.zeros(2))
    panel = np.stack([y, y * 100], axis=2)
    f = fit(panel, np.full(8, 70.0))
    z = panel[:, :, 0].mean(-1)
    d = z - z.mean(0)
    source = (d.sum(1, keepdims=True) - d) / 2
    full = np.column_stack([np.tile(np.eye(3), (8, 1)), source.ravel()])
    coefs = np.linalg.lstsq(full, y.reshape(-1, 12), rcond=None)[0]
    expected = np.maximum(0, full @ coefs).reshape(8, 3, 12)
    for h, s in enumerate(BOTH):
        got = f.empirical(h, s, panel[:, list(s)])
        np.testing.assert_allclose(got, expected[:, h], atol=1e-12)


def test_exchange_and_contrasts():
    rng = np.random.default_rng(614)
    y = rng.standard_normal((2, 3, 12))
    p = rng.standard_normal((2, 3, 12))
    a, b, disc = check_link(y, p, np.zeros((3, 12)))
    assert disc < 1e-12
    np.testing.assert_allclose(a[2], np.mean(abs(p[::-1] - y), axis=(0, 2)))
    np.testing.assert_allclose(b[1], np.mean((p - y) ** 2, axis=(0, 2)))
    obs = rng.normal(size=(12, 3, 12))
    # Third condition only. A wrong choice includes a poisoned arm.
    single = np.full((12, 3, 3, 12), np.nan)
    for s in (0, 1):
        single[:, s, 2] = obs[:, 2] + 1.0
        single[:, s, 1 - s] = obs[:, 1 - s] + 1.0
    result = compare_conditions(obs, np.zeros_like(obs), single)
    for v in result.values():
        assert np.isfinite(v["mae"]["rate"]) and v["mae"]["rate"] < 1e-12


def test_cross_visit_aggregates():
    import json

    import aggregate

    v = json.loads(aggregate.reference("flow_memory").read_text())
    assert v["people"] == 12 and v["mass_entries"] == {"BR": 12, "FE": 0, "BE": 0}
    assert len(v["single_source"]) == 6
    assert v["links"]["mae"]["all"]["pairs"] == 66
    assert v["links"]["mae"]["mass_neighbors_exercise"]["pairs"] == 6
    for group in (v, v["exercise"]):
        scores = group["scores"]
        for m, row in scores.items():
            assert abs(np.mean(row["mae_by_condition"]) - row["mae"]) < 1e-9
            if m in ("rate", "joint", "glucose", "mass", "mass_rate"):
                assert row["mae"] >= scores["hindsight"]["mae"] - 1e-9
        for tag, row in group["contrasts"].items():
            if tag.endswith("_by_condition"):
                continue
            a, b = tag.split("_minus_")
            for loss in ("mae", "mse"):
                d = row[loss]
                assert abs(scores[a][loss] - scores[b][loss] - d["mean"]) < 1e-9
                assert d["better"] + d["tied"] + d["worse"] == 12
    ledger = v["joint_envelope"]
    np.testing.assert_array_equal(ledger["low"]["glucose"], ledger["high"]["glucose"])
    for k in ("low", "high"):
        a = ledger[k]["appeared"]
        assert len(a) == 121 and a[0] == 0 and 0 < a[-1] < 75 and min(np.diff(a)) >= 0
