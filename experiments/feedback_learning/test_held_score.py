# SPDX-License-Identifier: MIT
"""End-to-end checks with fabricated values, unequal observation sets and ties."""

from types import SimpleNamespace

import numpy as np

import aggregate
import held_fit
import held_profiles as hp
import held_score
import held_time as ht


def test_two_language_paired_losses():
    rng = np.random.default_rng(818)
    n = 103
    tools = ("uniform", "en", "ko", "en_mean", "ko_mean", "direct", "projection")
    forecasts = {k: rng.random((n, 6)) for k in tools}
    z = rng.integers(2, size=(n, 6))
    out = held_score.direction(forecasts, z, 5, repeats=80)
    losses = []
    for key in ("en_mean", "ko_mean", "uniform"):
        error = (forecasts[key] - z)[:, :5]
        losses.append(
            np.column_stack([np.mean(abs(error), axis=1), np.mean(error**2, axis=1)])
        )
    change = (losses[0] + losses[1]) / 2 - losses[2]
    gen = np.random.Generator(np.random.PCG64(409612))
    samples = change[gen.integers(0, n, (80, n))].mean(1)
    bounds = np.quantile(samples, [0.025, 0.975], axis=0, method="linear")
    main = out["paired"]["balanced-uniform"]
    np.testing.assert_allclose(main["difference"], change.mean(0))
    np.testing.assert_allclose(main["ci95"], bounds)
    assert out["both_conditions"] == bool(bounds[1, 0] < 0 and bounds[0, 1] > 0)
    # A forecast averaging probabilities first benefits from Jensen's inequality.
    averaged = (forecasts["en_mean"] + forecasts["ko_mean"]) / 2
    assert np.mean(((averaged - z)[:, :5]) ** 2) < out["scores"]["balanced"][1]


def test_glucose_group_limits():
    last = np.repeat([1.0, 2.0, 3.0, 4.0], [50, 51, 49, 52])
    n = len(last)
    x = np.zeros((n, 6))
    x[:, ht.GLUCOSE] = last
    c = np.array([1.0, 2.0, 3.0])
    vals = held_fit.Predictions(x, x + 3, None, last + 2)
    result = held_score.glucose_scores(vals, last + 1, c, np.ones(n, bool), repeats=10)
    assert result["omitted_quartiles"] == 1
    assert {k: row["n"] for k, row in result["quartiles"].items()} == {
        "1": 50,
        "2": 51,
        "4": 52,
    }
    np.testing.assert_allclose(result["all"]["last"], [-1, 1, 1])
    np.testing.assert_allclose(
        result["squared_minus_absolute"]["difference"], [-1, -1, -1]
    )


def test_generated_banks_and_denominators():
    rng = np.random.default_rng(92832)
    units = SimpleNamespace(scales=np.ones(6), cuts=np.arange(3) + 2.5)
    ref = rng.uniform(1, 6, (140, 6))
    prep = held_fit.Predictions(ref, ref, None, None)
    n = 108
    x = np.full((n, 62), 40.0)
    last = ht.last(x)
    last[:] = rng.uniform(1, 6, (n, 6))
    last[0, 2] = np.nan
    x[1:3, 0] = [17.0, np.nan]
    y = last + rng.normal(0, 0.4, last.shape)
    y[3, 3] = np.nan
    clock = np.array(["ok"] * (n - 2) + ["short", "clock"])
    points = held_fit.Predictions(
        last, last + 0.01, rng.random(last.shape), last[:, 2] + 0.1
    )
    ham = 1 - np.mean(abs(hp.PATTERNS[:, None, :] - hp.PATTERNS[None, :, :]), axis=2)
    kernels = dict.fromkeys(("hamming", "en", "ko", "en_mean", "ko_mean"), ham)
    record, banks = hp.generate(
        points, prep, ref + rng.normal(size=ref.shape), units.scales, kernels
    )
    assert banks.codes.shape == (107, 128) and record["recipients"] == 107
    scores = held_score.evaluate(units, points, banks, x, clock, y, repeats=10)
    assert scores["adults_with_both_days"] == 104
    assert scores["any_repeat"] == 104
    assert scores["complete_repeats"] == 102
    assert scores["points"]["glucose"]["n"] == 103
    np.testing.assert_array_equal(scores["points"]["n"], [104, 104, 103, 103, 104, 104])
    method = scores["primary"]["scores"]
    np.testing.assert_allclose(method["balanced"], method["hamming"])
    np.testing.assert_allclose(
        method["uniform"][1], scores["two_slots"]["full_brier"][0]
    )
    np.testing.assert_allclose(
        method["hamming"][1], scores["two_slots"]["medoid_law"][0]
    )
    assert aggregate.encode(scores)
    y[:10] = np.nan
    mask = np.isfinite(y)
    limited = held_score.complete(banks, points, mask, y, repeats=10)
    assert limited == {"replication": "insufficient complete panels"}
