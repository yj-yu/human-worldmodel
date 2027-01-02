"""Synthetic tests only. No IST files needed or packaged in the repository."""

from __future__ import annotations

import itertools
import json

import numpy as np
import pytest

from human_worldmodel.trials import stroke as s
from human_worldmodel.trials import stroke_population as pop
from tools.evidence import cohort_stroke_case as case
from tools.evidence import cohort_stroke_fit as build
from tools.evidence import cohort_stroke_metrics as met
from tools.evidence import cohort_stroke_source as src


def fake(n, seed):
    rng = np.random.default_rng(seed)
    x = np.column_stack(
        [
            rng.integers(19, 98, n),
            rng.integers(2, size=n),
            rng.integers(75, 245, n),
            rng.integers(48, size=n),
            rng.integers(2, size=(n, 4)),
            rng.integers(3, size=(n, 10)),
        ]
    ).astype(float)
    x[:, 12] = np.where(rng.random(n) < 0.84, x[:, 11], x[:, 12])
    x[rng.random(n) < 0.02, 7] = -1
    a = pop.randomized(seed + 17, n)
    site = np.arange(n) % 38
    u = rng.random((n, 5))
    early = u[:, 0] < s.logistic(-4.0 + 3.0 * (x[:, 8] == 2) + 0.03 * (x[:, 0] - 60))
    late = u[:, 1] < 0.15
    dep = u[:, 2] < s.logistic(-1 + 2 * (x[:, 11] == 1) + 0.04 * (x[:, 0] - 55))
    final = np.select([early | late, dep, u[:, 3] > 0.5], [1, 2, 3], 4)
    final[u[:, 4] < 0.01] = -1
    y = {
        "early": early.astype(int),
        "final": final,
        **{k: rng.integers(2, size=n) for k in s.EVENTS},
    }
    return x, a, site, y


def test_stroke_state_definitions_and_allowed_inputs():
    q = np.array([[0.2, 0.25, 0.5, 0.6], [1.0, 1.0, 0.0, 0.9], [0.0, 0.0, 0.0, 1.0]])
    state = s.probabilities(q)
    assert np.allclose(state.sum(axis=1), 1.0)
    assert state[0] == pytest.approx([0.2, 0.2, 0.3, 0.12, 0.18])
    assert state[2, 4] == 1
    assert np.all(s.probabilities(q, alive14=True)[:, 0] == 0)
    x, _, _, y = fake(140, 4)
    assert s.check(x).shape == (140, 18)
    assert s.features(x).shape == (140, 44)
    assert s.features(x, "demographic").shape == (140, 6)
    for j, v in [(2, np.nan), (0, 8), (3, 60), (10, 5), (1, -1)]:
        bad = x.copy()
        bad[0, j] = v
        with pytest.raises(ValueError):
            s.features(bad)
    assert set(s.stages(y)) == set(s.STAGES)
    y["early"][0] = 1
    y["final"][0] = 2
    with pytest.raises(ValueError, match="survival"):
        s.stages(y)
    marginal = s.stages(y, separate_endpoints=True)
    assert marginal["early"][0][0] and marginal["early"][1][0]
    assert not marginal["later"][0][0]
    assert marginal["dependence"][0][0] and marginal["dependence"][1][0]
    assert not marginal["recovery"][0][0]


def test_held_reader_does_not_access_labels_and_rejects_unknown_release():
    assert build.PLAN.read_bytes() == build.packed(build.plan())
    assert src.hospital("002") == src.hospital("2.0")

    def hospital(flag):
        return next(
            str(n) for n in range(1, 200) if src.held(src.hospital(str(n))) == flag
        )

    columns = {s: i for i, s in enumerate(src.BASE + src.FOLLOW)}

    def row(flag):
        z = {k: "N" for k in src.BASE}
        z.update(
            HOSPNUM=hospital(flag),
            RDELAY="12",
            AGE="72",
            SEX="F",
            RCONSC="D",
            RSBP="165",
            RDEF1="C",
            RXHEP="H",
            RXASP="Y",
            RATRIAL=" ",
        )
        # A baseline-only (short) row must work at a held site.
        return [z[k] for k in src.BASE] + (
            [] if flag else ["1", "0", "3", "0", "1", "0"]
        )

    x, a, groups, test, y = src._unpack(
        [(row(f), columns) for f in [True, False, True]]
    )
    assert x[0, :11].tolist() == [72, 1, 165, 12, 0, 0, 0, -1, 1, 0, 2]
    assert test.tolist() == [True, False, True]
    assert groups.tolist() == [0, 1, 0]
    assert a[0].tolist() == [1, 2]
    assert all((v[test] == -1).all() for v in y.values())
    assert y["final"].tolist() == [-1, 3, -1]
    with pytest.raises(IndexError):
        src._unpack([(row(True), columns)], score=True)
    with pytest.raises(ValueError):
        src.verified(b"invalid")
    with pytest.raises(ValueError):
        src.location(src.ROOT / "data")


def test_training_and_coherent_simulations_in_unseen_synthetic_samples():
    x, arms, _, y = fake(980, 333)
    model = s.learn(x, *arms.T, y)
    sampler = pop.learn(x)
    # Verify the exact form used in the browser export.
    model, sampler = json.loads(build.packed(build.simplify([model, sampler], 10)))
    sim = pop.generate(sampler, n=980)
    assert np.array_equal(sim[:100], pop.generate(sampler, 100))
    women = pop.generate(sampler, n=80, lo=67, hi=67, female=1)
    assert (women[:, :2] == [67, 1]).all()
    with pytest.raises(ValueError):
        pop.generate(sampler, n=1, lo=70, hi=50)
    with pytest.raises(ValueError):
        pop.generate(sampler, female=2)
    assert not np.array_equal(sim, pop.generate(sampler, n=980, seed=9))
    marginal = pop.states(model, sim)
    assert marginal.shape == (980, 5) and np.allclose(marginal.sum(axis=1), 1)
    paths = pop.sample_states(marginal, 5)
    assert set(paths) == set(range(5))
    curves = case.simulated(model, sampler, n=880)
    assert curves["generated"]["marginal"] == curves["shuffled"]["marginal"]
    assert (
        curves["generated"]["joint"]["arm+leg"] > curves["shuffled"]["joint"]["arm+leg"]
    )
    a, alloc, hosp, responses = fake(900, 639)
    pred = s.outcomes(model, a, *alloc.T)
    assert np.allclose(pred["clinical"], 1 - pred["states"][:, 3:].sum(axis=1))
    assert np.all(pred["clinical"] >= pred["death"])
    assert np.allclose(pred["given_survival"][:, 0], 0.0)
    score = met.evaluate(a, alloc, hosp, responses, pred, 0.0)
    assert score["brier_difference"]["clinical-demographic"]["mean"] < 0
    assert sum(score["status"]["predicted"]) == pytest.approx(1.0)
    assert score["models"]["clinical"]["n"] == score["complete"]
    assert len(score["aspirin"]["by_interaction"]) == 4
    assert score["aspirin"]["all"]["balanced_rd"] == pytest.approx(
        score["aspirin"]["paired"]["balanced_rd"], abs=1e-13
    )
    assert "nan" not in build.packed(score).decode().lower()


def test_bounds_ties_and_effect_scores_in_a_known_toy_example():
    y = np.array([0, 1, -1, 0, -1, -1])
    p = np.array([0.3, 0.7, 0.2, 0.15, 0.6, 0.45])
    q = np.array([0.6, 0.6, 0.6, 0.6, 0.6, 0.6])
    vals = []
    for labels in itertools.product((0, 1), repeat=3):
        full = y.copy()
        full[full < 0] = labels
        vals.append(np.mean((full - p) ** 2 - (full - q) ** 2))
    limits = met.missing(y, p, q)
    assert limits["low"] == pytest.approx(min(vals))
    assert limits["high"] == pytest.approx(max(vals))
    assert met.auc([0, 1, 1, 0], [0.1, 0.3, 0.7, 0.3]) == pytest.approx(0.875)
    assert met.auc([0, 0], [0.1, 0.3]) is None
    assert met.bootstrap(np.array([1.0, 0.0, 2.0]), [1, 2, 2], B=128)[0]["mean"] == 1
    a = np.tile([0, 1], 160)
    truth = {
        "direct_center": np.full(320, 0.5),
        "direct_difference": np.zeros(320),
        "interactions_difference": 1.0 - 2 * a,
    }
    contrast = met.aspirin(a, a, truth, np.arange(len(a)) % 7, 0.0)
    assert contrast["all"]["balanced_rd"]["mean"] == 1.0
    assert contrast["r_loss"]["interactions"] > contrast["r_loss"]["main"]


def test_locked_training_artifacts_and_virtual_enrollment():
    params = json.loads(build.PARAMETERS.read_bytes())
    lock = json.loads(build.FILE.read_bytes())
    plan = build.plan()
    assert plan["original"] == "33fc6e420d3a4d45db201f5b10a8bbb6f4866b97"
    assert build.digest(build.PLAN.read_bytes()) == params["plan"] == lock["plan"]
    assert build.digest(build.packed(params)) == lock["params"]
    assert sum(v["participants"] for v in lock["sizes"].values()) == src.N
    assert lock["sizes"]["held"] == {"participants": 6114, "sites": 145}
    assert lock["training_visit_conflicts"] == 1
    assert set(params) == {
        "credit",
        "license",
        "outcomes",
        "enrollment",
        "plan",
        "constant_rd",
    }
    assert lock["mean"]["clinical"] == pytest.approx(sum(lock["mean"]["states"][:3]))
    assert (
        lock["generator"]["shuffled"]["marginal"]
        == lock["generator"]["generated"]["marginal"]
    )
    x = pop.generate(params["enrollment"], 1024, lo=68, hi=68, female=1)
    assert np.all(x[:, 0] == 68) and np.all(x[:, 1] == 1)
    # Even a single age/sex stratum contains distinct presentations.
    simple = s.forward(params["outcomes"], x, 0, 0, method="demographic")
    clinical = pop.states(params["outcomes"], x)
    assert np.max(np.ptp(simple, axis=0)) < 1e-12
    assert clinical[:, :3].sum(axis=1).std() > 0.10
    assert np.allclose(clinical.sum(axis=1), 1)


def test_score_rebuilds_digest_before_any_held_outcome_is_available(monkeypatch):
    from tools.evidence import cohort_stroke_score as score

    params, lock = score.artifacts()
    assert params["plan"] == lock["plan"]
    x, a, site, y = fake(150, 15)
    test = site % 3 == 1
    groups = {
        k: {"participants": int(ix.sum()), "sites": len(set(site[ix]))}
        for k, ix in [("train", ~test), ("held", test)]
    }
    passes = []

    def masked(directory, *, score=False):
        passes.append(score)
        assert not score
        return x, a, site, test, {k: np.where(test, -1, v) for k, v in y.items()}

    monkeypatch.setattr(src, "load", masked)
    monkeypatch.setattr(score, "artifacts", lambda: (params, {**lock, "sizes": groups}))
    with pytest.raises(ValueError, match="Forecasts changed"):
        score.score(None)
    assert passes == [False]


def test_score_matches_its_release_and_aggregate_identities():
    from tools.evidence import cohort_stroke_score as score

    _, lock = score.artifacts()
    data = json.loads(build.SCORE.read_bytes())
    assert data["lock"] == score.LOCK
    assert data["held_forecasts_sha256"] == lock["held_forecasts_sha256"]
    m = data["evaluation"]
    assert m["all"] == m["complete"] + m["missing_bounds"]["missing"] == 6114
    assert m["hospitals"] == lock["sizes"]["held"]["sites"]
    assert m["models"]["clinical"]["events"] == 3677
    assert all(r["agrees"] for r in data["full_study"].values())
    for arm in ("aspirin", "heparin"):
        rows = [data["full_study"][v] for v in (arm, "avoid_" + arm)]
        assert sum(r["n"] for r in rows) == src.N
        assert sum(r["n6"] for r in rows) == lock["training_endpoint"] + m["complete"]
        assert sum(r["day14_deaths"] for r in rows) == 1781
    for key in ("observed", "predicted"):
        assert sum(m["status"][key][:2]) == pytest.approx(m["models"]["clinical"][key])
        assert sum(m["status"][key]) == pytest.approx(1)
    for tab in ("groups", "calibration"):
        assert min(v["n"] for v in m[tab].values()) >= met.MINIMUM
    primary = m["brier_difference"]["clinical-demographic"]
    loss = m["models"]["demographic"]["brier"]
    assert primary["mean"] == pytest.approx(m["models"]["clinical"]["brier"] - loss)
    assert data["relative_reduction"] == pytest.approx(-primary["mean"] / loss)
    assert primary["high"] < 0 and m["missing_bounds"]["high"] < 0
    assert (
        m["aspirin"]["paired"]["interaction_minus_main"]["low"]
        < 0
        < m["aspirin"]["paired"]["interaction_minus_main"]["high"]
    )
    en = data["enrollment"]
    assert en["generated"]["marginal"] == en["shuffled"]["marginal"]
    assert en["generated"]["joint"]["rmse"] < en["shuffled"]["joint"]["rmse"]
