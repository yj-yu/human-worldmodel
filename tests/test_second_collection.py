"""Offline verification of the second NHANES collection comparison."""

import json
import os
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import second_collection as m
from tools.evidence import second_collection_data as data


def person(i, age=45, wt=1):
    return dict(SEQN=i, RIDAGEYR=age, wt=wt, SDMVSTRA=7, SDMVPSU=1 + i % 2)


def sample(i, v=14.0, t=35.0, w=49.0, y=33.0):
    return dict(SEQN=i, URXVOL1=v, URDTIME1=t, URDTIME2=w, URXVOL2=y, URXVOL3=999, URDTIME3=200)


def synthetic(n=96):
    rng = np.random.default_rng(33)
    rows = np.zeros(n, dtype=data.ROW)
    rows["first"] = rng.integers(5, 80, n)
    rows["elapsed"] = rng.integers(1, 200, n)
    rows["wait"] = rng.integers(10, 160, n)
    rows["second"] = rng.integers(0, 300, n)
    rows["weight"] = rng.uniform(0.25, 4, n)
    rows["unit"] = 1 + np.arange(n) % 2
    rows["stratum"] = 7
    return rows


def test_pairs_use_two_consecutive_positive_intervals_and_never_the_third():
    people = [person(i) for i in range(1, 10)] + [person(10, wt=0), person(11, age=17)]
    specimens = [
        sample(1, y=0),
        sample(2, w=0),
        sample(3, t=float("nan")),
        sample(4, v=0),
        sample(5, y=float("nan")),
        sample(6, w=float("inf")),
        sample(7, y=-1),
        sample(8, y=86),
        sample(10),
        sample(11),
    ]
    pairs, units, audit = data.assemble(people, specimens[::-1], "wt")
    assert pairs["second"].tolist() == [0, 86]
    assert units == [(7, 1), (7, 2)]
    assert audit["first_zero_second_median_ml"] == audit["second_zero"] == "sparse"
    assert audit["adults"] == audit["pairs"] + sum(audit["excluded"].values()) == 9
    assert audit["excluded"]["no_specimen_record"] == 1
    for invalid in ([sample(1), sample(1)], [sample(12)]):
        with pytest.raises(ValueError):
            data.assemble(people, invalid, "wt")
    with pytest.raises(ValueError):
        data.assemble(people + [person(1)], specimens, "wt")


def test_ridge_matches_unpenalized_intercept_and_penalty_on_standardized_columns():
    rows = synthetic()
    x, y = m.features(rows), rows["second"]
    z = (x - np.mean(x, axis=0)) / np.std(x, axis=0)
    models = m.fit(rows)
    for key, n in m.COLUMNS.items():
        a = np.column_stack([np.ones(len(z)), z[:, :n]])
        aug = np.diag([0] + [np.sqrt(0.01 * len(a))] * n)
        ref = np.linalg.lstsq(np.vstack([a, aug]), np.r_[y, np.zeros(n + 1)], rcond=None)[0]
        assert np.allclose(m.predict(models, rows)[key], np.maximum(a @ ref, 0), atol=1e-9)
    rows["first"] = 17
    assert m.fit(rows)["volume"][-2:] == [0.0, 0.0]


def test_input_clock_ablation_and_observation_separation():
    train, query = synthetic(), synthetic(22)
    models = m.fit(train)
    initial = m.predict(models, query)
    query["second"] += 510
    query["weight"] *= 17
    query["unit"] = 0
    for k, v in m.predict(models, query).items():
        assert np.array_equal(v, initial[k])
    query["elapsed"] *= 2
    later = m.predict(models, query)
    assert np.array_equal(initial["volume"], later["volume"])
    assert not np.array_equal(initial["history"], later["history"])
    assert later["carry"] == pytest.approx(initial["carry"] / 2)
    assert later["bounded"] == pytest.approx(
        np.clip(later["carry"] / query["wait"], 0.2, 3) * query["wait"]
    )


def test_rank_floor_and_preregistered_decision():
    assert m.radius(np.arange(9), np.zeros(9)) == 7
    assert m.radius(np.arange(10), np.zeros(10)) == 8
    with pytest.raises(ValueError):
        m.radius(np.arange(3), np.zeros(3))
    summary = m.evaluate(np.array([0, 4, 9]), np.array([1, 2, 4]), 2)
    assert summary["coverage"] == pytest.approx(2 / 3)
    assert summary["width"] == pytest.approx(11 / 3)
    assert summary["bias"] == -2.0
    test = dict(delta=-2, stability=[-4.0, -0.01])
    assert m.criterion({"delta": -0.1}, test)
    assert not m.criterion({"delta": 0}, test)
    assert not m.criterion({"delta": -0.1}, dict(test, stability=[-3, 0]))
    assert not m.criterion({"delta": -0.1}, dict(test, delta=-1.999))


def test_rescaled_unit_totals_include_empty_clusters_and_keep_singletons():
    rows = synthetic(3)
    rows["unit"] = [1, 1, 2]
    rows["stratum"] = [1, 1, 2]
    loss = np.array([2, 6, -4])
    units = [(1, 1), (1, 2), (2, 2)]
    # The second unit of stratum one contributes no records. Its selection
    # leaves only the singleton. The other draw doubles two records.
    assert m.resample(rows, units, loss) == pytest.approx([-4, (2 * 8 - 4) / 5])
    rows["stratum"] = 7
    rows["unit"] = [1, 1, 2]
    assert m.resample(rows, [(7, 1), (7, 2)], loss) == pytest.approx([-4, 4])


def test_calibration_never_refits_and_target_changes_do_not_alter_intervals():
    rows = synthetic()
    samples = {k: (rows.copy(), [(7, 1), (7, 2)], {}) for k in data.PERIODS}
    original = m.study(samples)
    samples["P"][0]["second"] += 250
    changed = m.study(samples)
    assert original["test"] != changed["test"]
    assert original["radii"] == changed["radii"]
    # Isolate a change in the calibration period from the target change above.
    samples["P"][0]["second"] -= 250
    samples["I"][0]["second"] += 250
    recalibrated = m.study(samples)
    assert original["models"] == changed["models"] == recalibrated["models"]
    assert original["radii"] != recalibrated["radii"]
    assert original["test"]["delta"] == pytest.approx(recalibrated["test"]["delta"])


def test_median_comparison_is_separate_and_robust_to_a_large_tail():
    pytest.importorskip("scipy.optimize")
    x = np.arange(15).reshape(-1, 1)
    y = 12 + 2.0 * x[:, 0]
    y[-1] = 1e5
    assert m.lad(x, y) == pytest.approx([12.0, 2.0])


def test_published_pair_comparison_and_separate_loss_functions():
    report = json.loads(m.REPORT.read_text())
    assert report["train_n"] == sum(report["cohorts"][k]["pairs"] for k in "FGH")
    assert report["calibration"]["n"] == 890
    test = report["test"]
    assert test["n"] == report["cohorts"]["P"]["pairs"] == 1134
    scores = test["scores"]
    assert test["delta"] == pytest.approx(scores["history"]["mae"] - scores["volume"]["mae"])
    assert scores["history"]["mae"] > scores["baseline"]["mae"]
    assert scores["history"]["rmse"] < scores["baseline"]["rmse"]
    assert test["stability"][1] < 0
    assert not report["promising"] and not m.criterion(report["calibration"], test)
    for period in report["cohorts"].values():
        assert period["adults"] == sum(period["excluded"].values()) + period["pairs"]


@pytest.mark.skipif("HWM_SECOND_COLLECTION" not in os.environ, reason="needs external NCHS XPORT files")
def test_reproduce_from_checked_downloads():
    samples = {k: data.read(Path(os.environ["HWM_SECOND_COLLECTION"]), k) for k in data.PERIODS}
    assert m.normalized(m.study(samples)) == json.loads(m.REPORT.read_text())
    pytest.importorskip("scipy.optimize")
    assert m.normalized(m.compare_median(samples)) == json.loads(
        m.REPORT.with_name("second_collection_median.json").read_text()
    )


def test_frozen_browser_values_and_optional_local_training():
    import subprocess

    from tools.evidence import collection_browser as c

    text = c.OUTPUT.read_text()
    published = json.loads(text.removeprefix(c.HEADER).removesuffix(";\n"))
    assert text == c.publish(published["moments"])
    assert list(published["moments"]) == list("FGHI")
    for k, g in published["moments"].items():
        matrix = np.asarray(g)
        assert matrix.shape == (7, 7)
        np.testing.assert_allclose(matrix, matrix.T)
        assert np.linalg.eigvalsh(matrix)[0] > 0
        assert matrix[0, 0] == json.loads(m.REPORT.read_text())["cohorts"][k]["pairs"]
    with pytest.raises(ValueError):
        c.publish(dict(published["moments"], P=[]))
    with pytest.raises(ValueError):
        c.moment(synthetic(8))
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_collection_fit.cjs"))], check=True, timeout=45
    )


@pytest.mark.skipif("HWM_SECOND_COLLECTION" not in os.environ, reason="needs external NCHS XPORT files")
def test_reproduce_local_browser_training_and_scores():
    from tools.evidence import collection_browser as c

    rows = {k: data.read(Path(os.environ["HWM_SECOND_COLLECTION"]), k)[0] for k in data.PERIODS}
    c.check(c.build(rows))
    c.verify(rows)
