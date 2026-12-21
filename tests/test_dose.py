"""Synthetic tests of matched meal origins, clock boundaries and report."""

from __future__ import annotations

import json
from collections import Counter
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import dose_study as study

data, score = study.data, study.score
d = data.d


def source(person=0):
    def stamp(t):
        return (d.EPOCH + d.BIN * t).isoformat()

    rows = [
        (stamp(-1), None, [4, 0, 1]),
        (stamp(1), None, [20, 2, 1]),
        (stamp(24.5), "02:20:00", [50, 42, 13]),
        (stamp(24.99), None, [100, 20, 3]),
        (stamp(29), None, [300, 84, 24]),
        (stamp(37), None, [15, 2, None]),
        (stamp(37), "03:00:00", [8, 3, 1]),
        (stamp(48), None, [22, 3, 2]),
        (stamp(64), None, [24, 3, 2]),
        (stamp(65), None, [10, 3, 2]),
    ]
    n = 88
    logs = d.logs(0, n, [(t, *fields) for t, _, fields in rows], [], Counter())
    meals = data.bins(person, rows, 0, logs)
    t = np.arange(n)
    reads = np.stack(
        [120 + np.sin(t / 3) * 20, 70 + np.cos(t / 8) * 12], axis=-1
    ).astype(np.float32)
    return data.Session(meals, reads, logs, np.array([24, 30, 36, 42, 48, 54, 60]))


def test_recover_unclipped_quantities_and_count_unique_bins():
    s = source()
    assert s.foods.t.tolist() == [1, 24, 29, 37, 48, 64, 65]
    assert s.foods.first_second[1] == 150
    assert s.foods.durations["time_only"] == 2
    assert s.foods.durations["negative"] == 1
    assert s.foods.dose[1].tolist() == [150, 62, 16]
    assert s.foods.dose[2].tolist() == [300, 84, 24]
    assert np.isnan(s.foods.dose[3]).all()
    assert s.log[24, 3] == s.log[29, 3] == 3
    ix, report = data.evaluate([s, s, source(1)])
    assert report["support"]["in_window"]["all"] == {"bins": 21, "people": 2}
    assert report["support"]["in_future"]["all"]["bins"] == 18
    assert report["support"]["matched"]["known"]["bins"] == 12
    assert report["support"]["matched"]["box_or_more"] == {"bins": 3, "people": 2}
    carbs = report["support"]["span"]["limits"]["carb"]
    assert carbs["at"]["bins"] == carbs["over"]["bins"] == 3
    assert report["meals"]["clock_span"] == 6
    assert report["meals"]["unknown_dose"] == 3
    assert score.groups(ix)["without_later_meals"].sum() == 0
    assert score.groups(ix)["second_half_bin"].sum() == 3
    assert ix.windows.logs.shape == (12, 48, 16)
    np.testing.assert_array_equal(ix.targets[3], s.readings[[75, 87]])
    assert ix.windows.people.tolist() == [0] * 8 + [1] * 4


def test_membership_strictly_checks_both_histories_and_fixed_targets():
    s = source()

    def check(index, reason):
        v = source()
        v.readings[index, 1] = np.nan
        counts = Counter()
        keep = data.select(v, counts)
        assert not keep[1]
        assert counts[reason] >= 1
        assert np.array_equal(v.foods.t[keep], list(study.check.eligible(v)))

    for time, reason in [
        (23, "first_last"),
        (29, "new_last"),
        (35, "missing_target"),
        (47, "missing_target"),
        (slice(0, 7), "first_short"),
    ]:
        check(time, reason)
    s.readings[:6, 0] = np.nan
    assert data.select(s, Counter())[1]
    s.readings[8:14, 1] = np.nan
    s.readings[27, 1] = np.nan
    counts = Counter()
    assert not data.select(s, counts)[1] and counts["new_short"] >= 1
    s.log[24, 2] = 0
    with pytest.raises(ValueError, match="meal time"):
        data.bins(0, [], 0, s.log)


def test_one_masked_meal_and_exact_release_times():
    s = source()
    s.readings[14, 0] = np.nan
    sample, _ = data.evaluate([s])
    w = sample.windows
    matches = [(s, t) for t in study.check.eligible(s)]
    for mode in score.ISSUES:
        lag = 0 if mode == "first" else 6
        x, which = score.features(w, mode)
        assert which.tolist() == [11 - lag, 23 - lag]
        x0, _ = score.features(w, mode, True)
        changed = x[0] != x0[0]
        assert np.flatnonzero(changed.any(1)).tolist() == [24 - lag]
        assert np.flatnonzero(changed[24 - lag]).tolist() == [3, 4, 5, 13]
        assert x0[0, 24 - lag, 2] == 1
        if mode == "clock":
            np.testing.assert_array_equal(x[:, 18:24, 18:20], 0)
            np.testing.assert_array_equal(x[:, 23, 20:22], 0.25)
        check = study.check.independent(matches, lag, 6 if mode == "new" else 0, False)
        np.testing.assert_allclose(x, check, atol=1e-6)
        fake = w.readings.copy()
        fake[:, 30 if mode == "new" else 24 :] = 901
        other = d.Windows(w.people, w.logs, fake)
        np.testing.assert_array_equal(x, score.features(other, mode)[0])
    with pytest.raises(ValueError, match="issue name"):
        score.features(w, "other")


def test_later_meal_and_target_are_never_seen():
    sample, _ = data.evaluate([source()])
    w = sample.windows
    ensemble, _ = score.train.restore(json.loads(score.train.FIT.read_bytes()))
    altered = w.logs.copy()
    altered[:, 36, 2:6] = [1, 2, 1, 2]
    readings = w.readings.copy()
    readings[:, 30:] = 1234
    for issue in score.ISSUES:

        def run(log, obs, mode=issue):
            x, where = score.features(d.Windows(w.people, log, obs), mode)
            return score.model.numpy_predict(ensemble[0], x)[:, where]

        a = run(w.logs, w.readings)
        np.testing.assert_array_equal(a, run(w.logs, readings))
        later = run(altered, readings)
        np.testing.assert_array_equal(a[:, 0], later[:, 0])
        assert not np.array_equal(a[:, 1], later[:, 1])


def test_person_weighting_and_minimum_support():
    sample, _ = data.evaluate([source(i) for i in range(10)] + [source(0)])
    fake = {
        key: sample.targets.astype(float).copy() for pair in score.DIFF for key in pair
    }
    fake["clock"][sample.windows.people == 0, 0, 0] += 20
    yes = np.ones(len(sample.targets), bool)
    r = score.summarize(sample, fake, yes)
    assert r["bins"] == 44 and r["people"] == 10
    delta = r["contrasts"]["new_minus_clock"]
    assert delta["error"]["mean"][0, 0] == -2
    assert delta["error"]["lower_count"][0, 0] == 1
    assert delta["absolute_shift"][0, 0] == 2
    limited = score.summarize(sample, fake, sample.windows.people < 9)
    assert limited == {"bins": 40, "people": 9}


def test_prespecified_analyses_and_pinned_aggregate():
    r = json.loads(study.REPORT.read_bytes())
    assert r["plan"] == data.PLAN
    for key, digest in r["files"].items():
        assert sha256((study.HERE / key).read_bytes()).hexdigest() == digest
    for k, n, p, diff in [("brno", 3074, 56, -0.802423), ("duke", 392, 14, -1.266734)]:
        site = r["sites"][k]
        assert site["verification"]["outputs"] == n * 24
        assert site["verification"]["max_difference"] < 0.000014
        assert site["support"]["matched"]["box_or_more"] == {"bins": 1, "people": 1}
        assert site["meals"]["matched"] == n
        for stats in site["support"].values():
            assert stats["known"]["bins"] == sum(
                v["bins"] for v in stats["bands"].values()
            )
        block = site["evaluation"]["all"]
        assert block["bins"] == n and block["people"] == p
        m = block["mae"]
        for a, b in score.DIFF:
            change = block["contrasts"][a + "_minus_" + b]
            np.testing.assert_allclose(
                np.array(m[a]) - np.array(m[b]), change["error"]["mean"], atol=2e-9
            )
            assert (
                np.array(change["absolute_shift"]) + 2e-9 >= np.abs(change["shift"])
            ).all()
        assert block["contrasts"]["new_minus_clock"]["error"]["mean"][0][
            0
        ] == pytest.approx(diff, abs=1e-6)
    assert set(r["sites"]["duke"]["evaluation"]["100_or_more"]) == {"bins", "people"}


def test_figure_is_derived_from_the_published_results():
    import xml.etree.ElementTree as etree

    from tools.evidence import dose_figure as fig

    assert fig.render() == fig.FILE.read_text()
    etree.fromstring(fig.render())
