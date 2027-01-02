# SPDX-License-Identifier: MIT
"""Synthetic checks of identifiability, personal history and conservation."""

import numpy as np
from scipy.special import expit

import flow_bounds as fb
from flow_fit import DESIGN, TIMES, model
from flow_history import configs, estimate, shrinkage
from flow_memory_model import BOTH, fit
from flow_response_model import (
    DELIVERY,
    MAX_FRACTION,
    N,
    Schedule,
    envelope,
    release_schedule,
)


def fabricated():
    rng = np.random.default_rng(8352)
    pop = model.evaluate(rng.uniform(-0.25, 0.25, size=14), DESIGN)[:, :, TIMES]
    curves = pop[None] * rng.uniform(0.45, 1.25, size=(9, 3, 2, 1))
    return curves, np.linspace(61.0, 86.0, len(curves))


def test_held_mass_and_dynamic_replay():
    # Pulse through the fastest route and release every arriving gram.
    ones = np.ones(N + 1)
    c = Schedule(0.17, 0.04 * ones, 0.02 * ones, ones)
    r, g, balance = c.run()
    np.testing.assert_allclose(r, DELIVERY, rtol=0, atol=1e-13)
    assert balance < 1e-10 and np.isfinite(g).all()
    assert np.all(r[:4] == 0)
    cumulative = np.cumsum(model.BASIS, axis=1)
    assert np.max(cumulative - cumulative[:1]) < 1e-10
    assert np.all(cumulative[:, -1] <= 75)
    assert 0 < MAX_FRACTION < 1
    # A delayed release can reproduce a much slower population path.
    for i in (1, 2):
        desired = expit(np.log(4.0) - 1) * model.BASIS[i]
        ctrl = release_schedule(desired)
        r, _, _ = Schedule(0.17, 0.04 * ones, 0.02 * ones, ctrl).run()
        np.testing.assert_allclose(r, desired, atol=1e-12)
    with np.testing.assert_raises(ValueError):
        release_schedule(np.roll(DELIVERY, -2))
    with np.testing.assert_raises(ValueError):
        release_schedule(-DELIVERY)
    with np.testing.assert_raises(ValueError):
        release_schedule(1.1 * DELIVERY)
    with np.testing.assert_raises(ValueError):
        Schedule(0.17, 0.04 * ones, 0.02 * ones, ones * 1.01).run()


def test_new_model_contains_reference():
    curves, mass = fabricated()
    f = fit(curves, mass)
    for h in range(3):
        basic = envelope(f, h, changing=False)
        flex = envelope(f, h)
        for obj in (basic, flex):
            for c in (f.bounds.low, 1.0, f.bounds.high):
                r, g, b = obj.parameters(c * obj.reference).run()
                np.testing.assert_allclose(r, c * f.nominal["rate"][h], atol=1e-11)
                np.testing.assert_allclose(g, obj.glucose, atol=1e-10)
                y = r[TIMES]
                p, check = obj.project(y)
                np.testing.assert_allclose(p, y, atol=1e-8)
                assert b < 1e-9 and np.max(check) < 1e-6
        for target in (curves[1, h, 0], np.zeros(len(TIMES)), np.ones(len(TIMES)) * 5):
            static = basic.project(target)[0]
            updated = flex.project(target)[0]
            baseline = fb.best_absolute(f.rate[h], target, f.bounds) * f.rate[h]

            def mae(x, reference=target):
                return abs(x - reference).mean()

            assert mae(updated) <= mae(static) + 1e-8
            assert mae(static) <= mae(baseline) + 1e-8


def test_cross_person_reliability():
    rng = np.random.default_rng(41)
    a = rng.normal(loc=0.78, size=(8, 3, 12))
    s = a.reshape(len(a), -1)
    v = (s @ s.T)[~np.eye(len(s), dtype=bool)].mean()
    expected = max(0, v / (s.mean(0) @ s.mean(0)))
    np.testing.assert_allclose(shrinkage(a), expected)
    assert shrinkage(np.zeros_like(a)) == 0
    assert shrinkage(np.ones_like(a)) == 1
    assert shrinkage(np.array([[-1, 1], [1, -1]])) == 0
    with np.testing.assert_raises(ValueError):
        shrinkage(a[:1])
    with np.testing.assert_raises(ValueError):
        list(configs(3))


def test_timewise_and_scalar_regressions():
    curves, mass = fabricated()
    train = curves[1:, :, 0]
    target = curves[0, :, 0]
    f = fit(curves[1:], mass[1:])
    for count in (1, 2):
        hfit = estimate(train, count)
        means = hfit.means
        forms = list(configs(count))
        assert len(forms) == 3 * (3 - count)
        n = len(train)
        inputs = np.concatenate(
            [(train[:, list(src)] - means[list(src)]).mean(1) for _, src in forms]
        )
        y = np.concatenate([train[:, h] for h, src in forms])
        ids = np.repeat(np.stack([np.eye(3)[h] for h, src in forms]), n, axis=0)
        for h, src in forms:
            x = target[list(src)]
            forecast = hfit.predict(h, src, x)
            xi = (x - means[list(src)]).mean(0)
            if count == 2:
                s = BOTH[h]
                prev = f.empirical(h, s, curves[0, list(s)])
                np.testing.assert_allclose(forecast["scalar"], prev, atol=1e-12)
            for t in range(len(TIMES)):
                for key, q, test in (
                    ("scalar", inputs.mean(1), xi.mean()),
                    ("pointwise", inputs[:, t], xi[t]),
                ):
                    beta = np.linalg.lstsq(
                        np.column_stack([ids, q]), y[:, t], rcond=None
                    )[0]
                    answer = max(0.0, beta[h] + test * beta[-1])
                    np.testing.assert_allclose(answer, forecast[key][t], atol=2e-12)
            with np.testing.assert_raises(ValueError):
                hfit.predict(src[0], src, x)
            np.testing.assert_allclose(
                forecast["adjusted"], np.maximum(0, means[h] + xi)
            )


def test_published_response_scores():
    import json
    from math import comb

    import aggregate

    a = json.loads(aggregate.reference("flow_response").read_text())
    assert a["people"] == 12 and set(a["training"]) == {"3", "11"}
    for n, g in a["training"].items():
        assert g["subsets"] == comb(12, int(n))
        assert g["held_per_person"] == comb(11, int(n))
        assert g["max_checks_in_billionths"]["plasma"] < 1000
        assert g["max_checks_in_billionths"]["grams"] < 100
        assert g["max_checks_in_billionths"]["gap"] < 100
        for source in g["sources"].values():
            assert 0 <= source["mean_weight"] <= 1
            for metric in ("mae", "mse"):
                row = source[metric]
                for name, value in row["means"].items():
                    assert abs(value - np.mean(row["by_history"][name])) < 1e-9
                for key, d in row["diff"].items():
                    left, right = key.split("_minus_")
                    assert (
                        abs(row["means"][left] - row["means"][right] - d["mean"]) < 1e-9
                    )
                    assert d["better"] + d["worse"] + d["tied"] == 12
                if n == "11" and metric == "mae":
                    for name in (
                        "joint",
                        "scaled",
                        "response",
                        "static",
                        "linear_response",
                    ):
                        assert row["means"][name] >= row["means"]["oracle"] - 1e-7
        # The complete crossover creates two contrasts per history
        # with each source and one with both. Their squared norms differ
        # by a constant factor after summing over all histories.
        weight = g["sources"]["1"]["mean_weight"]
        assert abs(weight - g["sources"]["2"]["mean_weight"]) < 1e-9
