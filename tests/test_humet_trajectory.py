"""Moment-based trajectory fits on synthetic participants, plus report reconciliation."""

import json
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import humet_trajectory_study as s

m, r = s.m, s.engine


def samples(n=8):
    return m.CENTER + np.random.default_rng(42).normal(size=(n, 56, 3)) * [16, 2, 2]


def test_direct_objective_derivative_and_holdout():
    assert all(s.audit(samples()).values())
    a = samples()
    population = r.collect(a)
    with pytest.raises(ValueError):
        population.problem()
    for bad in [np.zeros(8), np.full(8, -1), np.ones((2, 8)), np.full(8, np.nan)]:
        with pytest.raises(ValueError):
            population.weighted(bad)
    with pytest.raises(ValueError):
        r.collect(a, ["other"])
    with pytest.raises(ValueError):
        population.weighted(np.ones(8)).problem(False, -1)


@pytest.mark.parametrize("memory", [True, False])
def test_training_on_predicted_states_lowers_trajectory_loss(memory):
    a = samples()
    pop = r.collect(a).weighted(np.ones(8))
    p = pop.problem(memory)
    np.testing.assert_allclose(r.complete(p.hourly), m.fit(pop.hourly, memory))
    f = r.fit(p)
    assert f.converged and f.end < f.start and f.iterations > 0
    assert f.end == pytest.approx(s.explicit(a, f.weights, memory))
    if not memory:
        assert np.all(f.weights[-3:] == 0)
    assert not r.fit(p, limit=0).converged
    noisy = a.copy()
    # A's outcomes do not supply inputs to another episode. B's do.
    noisy[0, [15, 17, 18, 19]] += 50
    altered = r.collect(noisy).weighted(np.ones(8)).problem(memory)
    np.testing.assert_allclose(p.xx, altered.xx)
    assert not np.allclose(p.xy, altered.xy)


def test_invariance_to_other_visit_and_hidden_outcomes_on_both_clocks():
    a = samples()
    w, _ = s.train_folds(a)
    for name in s.TARGETS:
        ep = m.data.EPISODES[name]
        for revised in [False, True]:
            keep = [i - 1 for i in ep.past + ep.points[: 1 + int(revised)]]
            changed = a + 15
            changed[:, keep] = a[:, keep]

            def run(z, name=name, revised=revised):
                return s.visits(z, w, names=(name,), revise=revised)[name]

            original = run(a)
            for k, x in run(changed).items():
                np.testing.assert_array_equal(original[k], x)
            if revised:
                for key, unchanged in s.visits(a, w, names=(name,))[name].items():
                    np.testing.assert_array_equal(original[key][:, 0], unchanged[:, 0])
                    assert not np.allclose(original[key][:, 1:], unchanged[:, 1:])
    with pytest.raises(ValueError):
        s.project(w["hourly"], *m.observe(a, "A"), "A", observed=a)


def test_b_exclusion_removes_the_following_cycling_history():
    a = samples()
    b = a.copy()
    b[:, 29:39] += 100
    for exclude in [("B", "cycling"), ("B",)]:
        base, other = r.collect(a, exclude), r.collect(b, exclude)
        if "cycling" in exclude:
            for key in ["xx", "xy", "yy"]:
                np.testing.assert_array_equal(getattr(base, key), getattr(other, key))
            np.testing.assert_array_equal(base.hourly.xx, other.hourly.xx)
        else:
            assert not np.allclose(base.xy, other.xy)


def test_scores_use_same_people_and_joint_errors_and_reproduce_the_original():
    report = json.loads(s.OUTPUT.read_text())
    assert report["previous_sha256"] == sha256(s.prior.OUTPUT.read_bytes()).hexdigest()
    s.reconcile(report)
    main = report["primary"]
    assert main["n"] == 15 and main["wins"] == 8 and not main["unconverged"]
    assert main["fixed_interval"][0] < 0 < main["fixed_interval"][1]
    assert main["additional_fits"] == 15 * 14
    assert main["difference"] == pytest.approx(0.09245489)
    rows = report["exploratory_cancellation"]
    for k, v in rows.items():
        np.testing.assert_allclose(
            np.array(v["sum"]) - v["removed"], v["gap"], atol=1e-7
        )
        np.testing.assert_allclose(v["gap"], report["memory"]["paired"]["mae"][k])
    assert rows["trajectory"]["sum"][0] < rows["hourly"]["sum"][0]
    for name in s.TARGETS:
        e = report["memory"]["episodes"][name]
        assert e["mae"]["trajectory"][0] < e["mae"]["hourly"][0]
    assert report["memory"]["training"]["unconverged"] == 0
    assert report["memory"]["paired"]["negative_to_positive"]["trajectory"] == {
        "count": 3,
        "also_observed": 1,
    }
