"""Conditional trajectory tests use synthetic sensors and public summaries only."""

import json

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import condition_study as report

study = report.study
m = study.m
d = study.dose.d
score = report.score


def meals(seed=1532):
    rng = np.random.default_rng(seed)
    ids = np.repeat(np.arange(56), 3)
    shape = (len(ids), 48)
    log = rng.uniform(size=(*shape, 16)).astype("float32")
    log[:, 24, 2] = log[:, 24, 13] = 1
    observations = rng.normal(size=(*shape, 2)) * d.SCALE + d.CENTER
    observations[:40, 24:27, 0] = np.nan
    first = rng.normal(size=(len(ids), 24, 2)) * 2 + d.CENTER
    return d.Windows(ids, log, observations), first


def test_diary_hidden_after_index_in_both_windows():
    w, _ = meals()
    for issue, j in (("first", 0), ("new", 6)):
        masked = study.inputs(w, issue, "index")
        full = study.inputs(w, issue, "recorded")
        a = 24 - j
        np.testing.assert_array_equal(masked[:, :a], full[:, :a])
        np.testing.assert_array_equal(masked[:, a, 2:6], w.logs[:, 24, 2:6])
        np.testing.assert_array_equal(masked[:, a, 12:14], w.logs[:, 24, 12:14])
        assert not masked[:, a, 6:12].any() and not masked[:, a, 14:16].any()
        assert not masked[:, a + 1 :, 2:16].any()
        assert not masked[:, 24:, 18:20].any()
        np.testing.assert_array_equal(masked[:, :, 16:], full[:, :, 16:])
        logs = w.logs.copy()
        logs[:, 25:, 2:16] = 1700
        logs[:, 24, 6:12] = 1701
        other = w.readings.copy()
        other[:, 24 + j :] = 10000
        changed = d.Windows(w.people, logs, other)
        np.testing.assert_array_equal(study.inputs(changed, issue, "index"), masked)


def test_no_evaluation_or_base_training_in_calibration():
    w, _ = meals()
    test_counts = cal_counts = np.zeros(len(w.people))
    for f in range(7):
        base, cal, test = study.dose.model.split(w.people, f)
        assert not (base & cal).any()
        np.testing.assert_array_equal(study.partition(w.people, test), cal)
        test_counts = test_counts + test
        cal_counts = cal_counts + cal
        assert not (cal & test).any()
    assert (cal_counts == 1).all() and (test_counts == 1).all()
    test[0] = ~test[0]
    with pytest.raises(ValueError):
        study.partition(w.people, test)


def test_weighted_fit_same_if_one_person_reported_twice():
    w, first = meals()
    ref, mass = m.fit(w.people, w.future, first)
    extra = np.r_[np.arange(len(first)), [0, 1, 2]]
    rep, availability = m.fit(w.people[extra], w.future[extra], first[extra])
    np.testing.assert_allclose(ref.mean, rep.mean, atol=1e-11)
    np.testing.assert_allclose(mass, availability)
    np.testing.assert_allclose(ref.cov, rep.cov, atol=1e-11)
    assert np.linalg.eigvalsh(ref.cov).min() > 0
    assert min(mass) < 1
    actual = w.future.copy()
    actual[:, 0] = np.nan
    with pytest.raises(ValueError, match="coordinate"):
        m.fit(w.people, actual, first)
    with pytest.raises(ValueError, match="multiple"):
        m.fit(w.people * 0, w.future, first)


def test_sequential_and_joint_conditioning_with_missing_values():
    w, first = meals()
    model, _ = m.fit(w.people, w.future, first)
    prefix = w.future[:, :6]
    assert model.update([], []) is model
    for key in m.REVEAL:
        x = m.reveal(prefix, key)
        mu, sd = m.endpoints(model, first, x)
        for i in (0, 41):
            r = ((x[i] - first[i, :6]) / d.SCALE).ravel()
            at = np.flatnonzero(np.isfinite(r))
            joint = model.update(at, r[at])
            np.testing.assert_array_equal(joint.mean[at], r[at])
            sequential = model
            for j in at[::-1]:
                sequential = sequential.update([j], [r[j]])
            np.testing.assert_allclose(joint.mean, sequential.mean, atol=1e-12)
            np.testing.assert_allclose(joint.cov, sequential.cov, atol=1e-12)
            np.testing.assert_allclose(joint.cov, joint.cov.T)
            assert np.linalg.eigvalsh(joint.cov).min() > -1e-10
            assert (joint.cov.diagonal() <= model.cov.diagonal() + 1e-10).all()
            np.testing.assert_allclose(
                mu[i], (first[i] + joint.mean.reshape(-1, 2) * d.SCALE)[[11, 23]]
            )
            np.testing.assert_allclose(
                sd[i],
                (np.sqrt(joint.cov.diagonal().reshape(-1, 2)) * d.SCALE)[[11, 23]],
            )
    with pytest.raises(ValueError, match="already"):
        joint.update([at[-1]], [1])
    with pytest.raises(ValueError):
        model.update([0, 0], [0, 1])
    with pytest.raises(ValueError):
        m.endpoints(model, first, w.future)


def test_conditional_intervals_retain_only_arrived_values():
    w, first = meals()
    model, _ = m.fit(w.people, w.future, first)
    changes = w.future[:, :6].copy()
    partial = m.reveal(changes, "glucose")
    changes[:, :, 1] += 100
    np.testing.assert_array_equal(partial, m.reveal(changes, "glucose"))
    x, y = m.endpoints(model, first, partial)
    changed = first.copy()
    changed[:, 12:] += 10
    u, v = m.endpoints(model, changed, partial)
    np.testing.assert_array_equal(x[:, 0], u[:, 0])
    np.testing.assert_allclose(u[:, 1] - x[:, 1], 10)
    np.testing.assert_array_equal(y, v)
    mu = 100.0
    sd = 10.0 / m.Z
    hit, width, score_value = score.interval(np.array([100.0, 120.0]), mu, sd)
    np.testing.assert_array_equal(hit, [True, False])
    assert width == pytest.approx(20.0)
    np.testing.assert_allclose(score_value, [20.0, 220.0])


def test_report_matches_protocol_and_stored_population_fit():
    doc = json.loads(report.REPORT.read_bytes())
    models = json.loads(report.FITS.read_bytes())
    assert doc["protocol"] == models["protocol"] == report.PLAN
    assert models["weights"] == report.digest(study.dose.train.FIT)
    assert doc["previous"] == report.digest(report.BASE)
    assert models["participants"] == 56 and models["bins"] == 3074
    for key, params in models["fits"].items():
        assert set(params) == {"cov", "observed", "mean"}
        assert np.linalg.eigvalsh(params["cov"]).min() > 0
        assert np.shape(params["cov"]) == (48, 48)
        assert 0 < min(params["observed"]) <= max(params["observed"]) <= 1
        brno = doc["sites"]["brno"][key]
        assert brno["checks"]["test_bins"] == brno["checks"]["calibration_bins"] == 3074
        assert brno["checks"]["splits"] == 7
        if key == "index":
            assert brno["independent"]["max_difference"] < 0.0001
        for site, p, n in (("brno", 56, 3074), ("duke", 14, 392)):
            group = doc["sites"][site][key]["groups"]
            assert group["all"]["people"] == p and group["all"]["bins"] == n
            for part in group.values():
                if part["people"] < 10:
                    assert set(part) == {"people", "bins"}
                    continue
                for k, delta in part["conditioned_minus"].items():
                    error = np.array(part["mae"]["both"]) - part["mae"][k]
                    np.testing.assert_allclose(error, delta["mean"], atol=2e-9)
                    assert (
                        np.array(delta["lower_count"])
                        + delta["ties"]
                        + np.array(delta["higher_count"])
                        == part["people"]
                    ).all()
                intervals = part["intervals"]
                assert (
                    np.array(intervals["both"]["width"]) <= intervals["prior"]["width"]
                ).all()
                for r in intervals.values():
                    assert (
                        0
                        <= r["all_four"]
                        <= np.min(r["coverage"])
                        <= np.max(r["coverage"])
                        <= 1
                    )
                    assert (np.array(r["score"]) >= r["width"]).all()


def test_chart_redraws_from_recorded_results():
    from tools.evidence import condition_figure

    content = condition_figure.render()
    assert condition_figure.IMAGE.read_text() == content
    assert "63.8%" in content and "80.7%" in content and "+0.175" in content
