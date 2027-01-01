"""Check proper scores independently, plus nested deletion and source-only fits."""

from __future__ import annotations

import math
from hashlib import sha256

import numpy as np
import pytest

from human_worldmodel.trials import probability as model
from tools.evidence import cohort_noise as noise
from tools.evidence import cohort_noise_refit as refit
from tools.evidence import cohort_noise_replay as transfer
from tools.evidence import cohort_safepak_learn as learn


def test_mixture_score_is_the_integral_of_squared_cdf_errors():
    a = model.Forecast([6.9, 8.3], 0.6, [8, 9.1], [0.85, 1.2], [0.35, 0.75])
    assert a.mean() == pytest.approx([7.285, 8.9])
    for v in (0.01, 0.1, 0.5, 0.9, 0.98):
        assert a.cdf(a.quantile(v)) == pytest.approx([v] * 2, abs=2e-8)
    # Numerical quadrature on either side of the discontinuity, using
    # math.erfc in place of the simulator's CDF and no energy identity.
    points, weights = np.polynomial.legendre.leggauss(128)
    outcomes = [6.15, 10.25]
    for i, y in enumerate(outcomes):

        def cdf(t, i=i):
            def norm(m, s):
                return 0.5 * math.erfc((m - t) / (s * math.sqrt(2)))

            w = a.share[i]
            return (1 - w) * norm(a.first[i], a.left_sd) + w * norm(
                a.second[i], a.right_sd[i]
            )

        value = 0
        for lo, hi, flag in ((-10, y, 0), (y, 30, 1)):
            grid = 0.5 * (hi + lo) + 0.5 * (hi - lo) * points
            value += (
                0.5
                * (hi - lo)
                * (weights @ np.array([(cdf(x) - flag) ** 2 for x in grid]))
            )
        assert a.crps(outcomes)[i] == pytest.approx(value, abs=4e-7)
    q = model.gaussian(0, 1)
    assert q.quantile(0.5) == pytest.approx(0, abs=1e-8)
    assert q.crps(0) == pytest.approx(
        (math.sqrt(2) - 1) / math.sqrt(math.pi), abs=1e-10
    )
    assert q.cdf(0) == 0.5


def test_mixture_training_minimizes_the_held_out_mean_crps():
    first = np.array([7, 7.4, 7.9, 7.8])
    second = np.array([8, 7.9, 8.5, 8])
    y = np.array([8.1, 6.5, 8.6, 7.6])
    w = model.min_crps_share(first, 0.6, second, 0.9, y)

    def f(x):
        return model.Forecast(first, 0.6, second, 0.9, x).crps(y).mean()

    assert 0 < w < 1
    assert f(w) < min(f(v) for v in np.linspace(0, 1, 101))
    assert model.min_crps_share(first, 0.6, first, 0.6, y) == 0
    assert model.min_crps_share(first, 0.6, second, 0.6, first) == 0
    assert model.min_crps_share(first, 0.6, second, 0.6, second) == 1


@pytest.mark.parametrize("bad", [True, "2", [], [[1]], np.nan, np.inf, None])
def test_invalid_forecasts_never_return_probability(bad):
    with pytest.raises((TypeError, ValueError)):
        model.gaussian(7, bad).cdf(7)
    with pytest.raises((TypeError, ValueError)):
        model.Forecast(7, 0.6, 8, 0.6, bad).mean()
    for u in (0, 1, -0.1, 1.01):
        with pytest.raises(ValueError):
            model.gaussian(7, 1).quantile(u)
    with pytest.raises(ValueError):
        model.gaussian(7, 0).crps(7)
    with pytest.raises(ValueError):
        model.Forecast(7, 0.6, 8, 0.6, -0.1).cdf(7)
    with pytest.raises(ValueError):
        model.Forecast(7, -0.6, 8, 0.6, 1.1).cdf(7)


def sample(n=60):
    rng = np.random.default_rng(54009)
    a = np.arange(n) % 2 == 0
    x = rng.normal(size=(n, 8))
    x[:, 0] += 7.9
    tau = np.where(a, -0.68, 0)
    y = x[:, 0] + tau + 0.15 * x[:, 1] + rng.normal(size=n)
    return {
        "outcome": y,
        "features": np.column_stack((x, a)),
        "active": a,
        "baseline": x[:, 0].copy(),
        "offset": tau,
    }


def test_scale_and_ensemble_exclude_held_out_outcome_even_for_hyperparameters():
    data = sample()
    i = 28
    result = noise.split(data, i)
    assert 0 <= result["share"] <= 1
    data["outcome"][i] += 90
    assert result == noise.split(data, i)
    # Direct training for every inner fold excludes both the outer held-out
    # participant and each inner participant used to estimate the scale.
    x = data["features"]
    y = data["outcome"]
    prior = data["offset"]
    use = np.arange(len(y)) != i
    pred = []
    for j in np.flatnonzero(use & data["active"]):
        train = use.copy()
        train[j] = False
        beta, _ = learn.ridge(x[train], y[train], prior[train])
        pred.append(prior[j] + beta[0] + x[j] @ beta[1:])
    error = y[use & data["active"]] - np.asarray(pred)
    assert result["adjusted_sd"] == pytest.approx(np.sqrt(np.mean(error**2)), abs=1e-10)
    with pytest.raises(ValueError):
        noise.split(data, 1)
    with pytest.raises(ValueError):
        noise.train(sample(12))


def test_fit_and_post_hoc_replay_are_pinned_and_contain_only_summaries():
    d = noise.read()
    expected = [("all", 149, 72, 43, 61), ("sensitivity", 116, 59, 35, 47)]
    for k, total, n, before, after in expected:
        r = d[k]
        assert r["sample"] == total and r["n"] == n
        assert set(r["fit"]) == {"simulated_sd", "adjusted_sd", "share"}
        assert set(r["scores"]) == set(noise.MODELS)
        assert set(r["targets"]) == {"7.0", "6.5"}
        a, b = r["scores"]["adjusted"], r["scores"]["wide"]
        assert a["mae"] == b["mae"]
        assert a["covered"] == before and b["covered"] == after
        assert a["crps"] > b["crps"] and a["width"] < b["width"]
        assert a["interval_score"] > b["interval_score"]
        diff = r["crps_diff"]["wide-adjusted"]
        assert diff["lo"] < 0 < diff["hi"]
        for v in r["scores"].values():
            assert v["coverage"] + v["above"] + v["below"] == pytest.approx(1)
    replay = transfer.read()
    assert replay["post_hoc"] is True
    for name, digest in replay["files"].items():
        assert sha256(noise.FILE.with_name(name).read_bytes()).hexdigest() == digest
    r = replay["main"]
    assert r["mae"]["simulated"] < r["mae"]["wide"] < r["mae"]["adjusted"]
    for case in [r, *replay["sensitivity"].values()]:
        assert case["missing_gap"]["hi"] < 0
        for m in noise.MODELS:
            assert case["mae"][m] == pytest.approx(
                np.mean([abs(q["rates"][m] - q["observed"]) for q in case["rows"]]),
                abs=1e-8,
            )
    assert transfer.build() == replay


def test_double_deletion_matches_repeated_refits_for_every_patient_and_group():
    rows = sample(100)
    rows["female"] = np.arange(100) % 4 < 2
    rows["age"] = np.where(np.arange(100) < 50, 54, 55)
    slow = noise.held(rows)
    fast = refit.fast(rows)
    y = rows["outcome"][rows["active"]]
    for name in refit.MODELS:
        assert np.allclose(fast[name].mean(), slow[name].mean(), rtol=0, atol=1e-11)
        assert np.allclose(fast[name].left_sd, slow[name].left_sd, rtol=0, atol=1e-11)
        assert np.allclose(fast[name].crps(y), slow[name].crps(y), rtol=0, atol=1e-11)
    result = refit.audit(rows)
    assert result["n"] == dict(zip(refit.GROUPS, [50, 25, 25, 25, 25], strict=True))
    for before in ("adjusted", "simulated"):
        key = "wide-" + before
        change = slow["wide"].crps(y) - slow[before].crps(y)
        assert result["changes"]["all"][key]["estimate"] == pytest.approx(change.mean())
        assert result["changes"]["older-younger"][key]["estimate"] == pytest.approx(
            change[25:].mean() - change[:25].mean()
        )
        assert result["changes"]["female-male"][key]["estimate"] == pytest.approx(
            change[::2].mean() - change[1::2].mean()
        )
    rows["female"][:] = False
    with pytest.raises(ValueError):
        refit.audit(rows)
    rows["outcome"][5] = np.nan
    with pytest.raises(ValueError):
        refit.fast(rows)


def test_jackknife_audits_active_participants_across_two_marginal_splits():
    study = refit.read()
    assert study["source_fit"] == sha256(noise.FILE.read_bytes()).hexdigest()
    for case, counts in [
        ("all", [72, 38, 34, 30, 42]),
        ("sensitivity", [59, 29, 30, 27, 32]),
    ]:
        d = study[case]
        assert d["n"] == dict(zip(refit.GROUPS, counts, strict=True))
        assert set(d["changes"]) == set(refit.GROUPS) | {"older-younger", "female-male"}
        for group, delta in d["changes"].items():
            v = delta["wide-adjusted"]
            assert v["lo"] == pytest.approx(v["estimate"] - 1.96 * v["se"])
            assert v["hi"] == pytest.approx(v["estimate"] + 1.96 * v["se"])
            assert v["lo"] < 0 < v["hi"]
            if group in refit.GROUPS:
                s = d["crps"][group]
                assert s["wide"] - s["adjusted"] == pytest.approx(v["estimate"])
                assert s["wide"] < s["adjusted"] < s["simulated"]
        for model_name, score in d["crps"]["all"].items():
            assert score == pytest.approx(
                noise.read()[case]["scores"][model_name]["crps"]
            )
