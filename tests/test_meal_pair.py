"""Time-aligned blood and CGM targets on synthetic visits and locked aggregates."""

import json
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import meal_pair_fit as fit
from tools.evidence import meal_pair_model as m
from tools.evidence import meal_pair_score as score


def example():
    rng = np.random.default_rng(687)
    meter = rng.uniform(50, 195, (8, 7, 7))
    sensor = rng.uniform(50, 190, (8, 7, 9))
    reference = rng.uniform(-12, 67, (7, 5, 2))
    return meter, sensor, reference


def test_predictions_use_only_the_known_meal_and_two_earlier_sensor_values():
    meter, sensor, ref = example()
    x, y = fit.training_data(meter, sensor, ref)
    params = m.fit(*fit.split(x, y, 3, 0))
    pred = m.predict(x, params)
    for j, t in enumerate(m.TARGETS):
        other = sensor.copy()
        other[:, :, t // 15 :] += 5
        changed, _ = fit.training_data(meter + 27, other, ref)
        np.testing.assert_array_equal(x[:, :, : j + 1], changed[:, :, : j + 1])
        previous = sensor[3, 0, t // 15 - 2] - sensor[3, 0, 0]
        now = sensor[3, 0, t // 15 - 1] - sensor[3, 0, 0]
        single = m.issue(params, t, previous, now, *ref[0, j])
        assert y[3, 0, j, 0] == pytest.approx(meter[3, 0, j + 2] - meter[3, 0, 0])
        assert y[3, 0, j, 1] == pytest.approx(sensor[3, 0, t // 15] - sensor[3, 0, 0])
        for name in m.METHODS:
            np.testing.assert_allclose(single[name], pred[name][3, 0, j], atol=1e-10)
    new, _ = fit.training_data(meter + 4, sensor, ref + 11)
    np.testing.assert_array_equal(m.predict(new, params)["history"], pred["history"])
    with pytest.raises(ValueError):
        m.issue(params, 75, 10, 14, 15, 16)


def test_one_person_and_one_condition_are_never_in_their_training_fold():
    x, y = fit.training_data(*example())
    train = fit.split(x, y, 1, 6)
    assert len(train[0]) == 42
    expected = fit.crossfit(x, y)["paired"]
    y[1] += 12
    y[:, 6] += 17
    other = fit.crossfit(x, y)["paired"]
    np.testing.assert_array_equal(expected[1, 6], other[1, 6])
    assert not np.allclose(expected[3, 4], other[3, 4])


def test_fits_equal_augmented_lstsq_and_changing_one_channel_leaves_the_other_intact():
    x, y = fit.training_data(*example())
    features, responses = fit.split(x, y, 2, 3)
    params = m.fit(features, responses)
    shifted = responses.copy()
    shifted[:, :, 1] += 4
    second = m.fit(features, shifted)
    for name, p in [("paired", 4), ("history", 2), ("mean", 0)]:
        for t in range(5):
            design = np.column_stack(
                [np.ones(42), np.clip(features[:, t, :p] / 20, -4, 4)]
            )
            augmented = np.vstack([design, np.sqrt(42 * 0.05) * np.eye(p + 1)[1:]])
            targets = np.vstack([responses[:, t] / 20, np.zeros((p, 2))])
            coef = np.linalg.lstsq(augmented, targets, rcond=None)[0]
            np.testing.assert_allclose(params[name][t], coef, atol=1e-11, rtol=0)
            np.testing.assert_allclose(
                second[name][t, :, 0], coef[:, 0], atol=1e-11, rtol=0
            )
            assert second[name][t, 0, 1] == pytest.approx(coef[0, 1] + 0.2)


def test_same_prediction_can_improve_one_target_and_worsen_another():
    ids = np.array([9, 3, 3])
    truth = np.array([[6, 12], [6, 18], [6, 18]])
    preds = np.array([[5, 11], [4, 18], [4, 18]])
    scores = score.compare(ids, truth, preds)
    np.testing.assert_array_equal(scores["mae"], [[1.5, 10.5], [8.5, 0.5]])
    assert scores["blood"]["difference"] == -7 and scores["sensor"]["difference"] == 10
    assert scores["interaction"]["difference"] == -17
    assert scores["interaction"]["delete_one"] == [-24, -10]
    with pytest.raises(ValueError):
        score.compare(ids[1:], truth[1:], preds[1:])


def test_pair_coverage_requires_both_signals_at_that_one_time():
    truth = np.zeros((10, 5, 2))
    estimates = np.zeros_like(truth)
    estimates[:, 0, 0] = np.arange(1, 11)
    estimates[:, 1, 1] = 11
    np.testing.assert_array_equal(m.band(truth, estimates), [9, 11, 0, 0, 0])
    out = score.report(
        np.repeat(np.arange(10), 5),
        np.tile(np.arange(5), 10),
        truth.reshape(-1, 2),
        {k: estimates.reshape(-1, 2) for k in m.METHODS},
        np.array([9, 10, 0, 0, 0]),
    )
    assert out["point_coverage"] == pytest.approx([0.9, 0, 1, 1, 1])
    assert out["both_covered"] == pytest.approx(39 / 50)


def test_bath_model_represents_all_cells_without_individual_records():
    assert (
        sha256(m.FIT.read_bytes()).hexdigest()
        == "31e9d1f16d0e81af82dbd1055d71be304d9d0b3f5d67c5ca6dac4390c412b042"
    )
    assert (
        sha256(m.DEV.read_bytes()).hexdigest()
        == "c023cb12491681eed6e8e92c0f06df852e0e44ca06dc57c0ddd3a2eff5f9eff8"
    )
    frozen = json.loads(m.FIT.read_bytes())
    dev = json.loads(m.DEV.read_bytes())
    assert all(dev[k] == frozen[k] == v for k, v in m.SPEC.items())
    assert set(frozen) == set(m.SPEC) | {"params", "half"}
    assert dev["n"] == 15
    assert set(dev["menu"]) == set(m.source.FOODS)
    ref = m.reference()
    for i, name in enumerate(m.source.FOODS):
        np.testing.assert_allclose(dev["menu"][name]["body"], ref[i], atol=2e-7, rtol=0)
    a = dev["results"]["cross"]
    assert (a["people"], a["checks"], a["interaction"]["improved"]) == (15, 525, 15)
    assert a["sensor"]["interval"][0] > 0 > a["blood"]["interval"][1]


def test_absolute_and_change_clocks_use_different_origins_and_preserve_gaps():
    from tools.evidence import meal_pair_transfer as transfer

    base = [(t, 100 + t / 2, 95 + t / 5) for t in range(-45, 121, 5)]
    visits = [
        base,
        [(t, 130.0 if t == -15 else c, b + 12) for t, c, b in base],
        [(t, c if t != 0 else None, b) for t, c, b in base],
        [(t, None, b) for t, _, b in base],
    ]
    panel = transfer.panel(visits, -15)
    assert panel.flow() == {
        "sheets": 4,
        "no_baseline": 1,
        "incomplete": 1,
        "complete": 2,
        "available": 13,
        "with_zero": 2,
        "people_any": 3,
    }
    assert panel.available[2].tolist() == [False, False, True, True, True]
    who, slot, x, y = panel.rows(np.zeros((5, 2)), panel.available)
    np.testing.assert_array_equal(x[0], [12.5, 12.5, 0, 0])
    np.testing.assert_array_equal(y[0], [12, 20])
    np.testing.assert_array_equal(x[:5], x[5:10])
    np.testing.assert_allclose(y[5:10], y[:5])
    assert who[10] == 2 and slot[10] == 2
    shifted = transfer.panel(visits, 0)
    assert shifted.complete.tolist() == [True, True, True, False]
    with pytest.raises(ValueError):
        shifted.absolute()
    with pytest.raises(ValueError):
        panel.rows(np.zeros((5, 2)), np.ones_like(panel.available))
    with pytest.raises(ValueError):
        transfer.panel(visits, 15)
    # The raw comparison needs the actual onset CGM value, including at +30.
    a = panel.absolute()
    assert a["people"] == 2 and a["checks"] == 10
    assert a["mae"][0, 1] > 0


def test_no_refitting_with_new_participants_and_no_assumption_of_joint_coverage(
    monkeypatch,
):
    from tools.evidence import meal_pair_transfer as transfer

    monkeypatch.setattr(m, "fit", lambda *_: pytest.fail("No training in transfer"))
    saved, _ = transfer.frozen()
    assert set(saved["params"]) == {"paired", "history", "mean"}
    raw = m.EXT.read_bytes()
    assert (
        sha256(raw).hexdigest()
        == "4541cfc3791bb47a9eabbfa91604e6b6c4b0cb66b7700c89b9a0ebb5c07a0632"
    )
    report = json.loads(raw)
    assert (report["plan"], report["lock"], report["fit"], report["dev"]) == (
        m.PLAN,
        transfer.LOCK,
        transfer.FIT,
        transfer.DEV,
    )
    assert report["flow"]["common"] == 17
    assert (
        report["primary"]["cross"]["checks"] == 85
        and report["available"]["cross"]["checks"] == 116
    )
    assert report["primary"]["cross"]["blood"]["interval"][1] < 0
    assert report["primary"]["cross"]["sensor"]["interval"][0] > 0
    assert report["primary"]["matched_minus"]["body"]["blood"]["interval"][1] > 0
    assert report["primary"]["matched_minus"]["history"]["blood"]["improved"] == 0
    assert report["primary"]["both_covered"] == pytest.approx(50 / 85)
    assert report["absolute"]["interaction"]["interval"][0] > 0


def test_shared_fit_matches_browser_for_all_methods_clocks_and_clipping():
    import subprocess
    from pathlib import Path

    from tools.evidence import meal_pair_assets as assets

    bundle = assets.bundle()
    assert set(bundle) == {"mae", "menu", "meter", "model", "people"}
    assert assets.DEST.read_text(encoding="utf8") == assets.render()
    assert len(bundle["menu"]) == 7
    assert "plasma" not in assets.render().lower()
    assert "lboro" not in assets.render().lower()
    fit = json.loads(m.FIT.read_bytes())
    cases = json.loads(
        subprocess.check_output(
            ["node", Path(__file__).with_name("world_meal_pair.cjs")], timeout=30
        )
    )
    assert len(cases) == 4 * 5 * 4
    for case in cases:
        result = m.issue(
            fit["params"],
            case["at"],
            case["prev"],
            case["latest"],
            case["blood"],
            case["fluid"],
        )
        np.testing.assert_allclose(
            case["values"], result[case["method"]], rtol=0, atol=1e-11
        )


def test_two_language_report_keeps_both_targets_clocks_and_external_limits():
    from tools.evidence import meal_pair_paper as paper

    html = paper.PAGE.read_text(encoding="utf8")
    assert html == paper.render()
    assert "<script" not in html and "default-src 'none'" in html
    assert html.count('name="clock"') == 4
    assert html.count("<table") == 8
    assert html.count("<figure>") == 2
    for expected in (
        m.PLAN,
        paper.LOCK,
        paper.transfer.LOCK,
        "10.17632/3m82byt9s3.1",
        "10.17028/rd.lboro.23814873.v1",
        "CC BY 4.0",
        "CC BY-NC 4.0",
        "−6.65<small>[−8.33, −4.81]",
        "58.8%",
        "+5.17 [+4.36, +5.86]",
        "#world/calibration/meals/pair",
    ):
        assert expected in html
    index = paper.PAGE.with_name("index.html").read_text(encoding="utf8")
    assert index.count('href="meal-pair.html"') == 1 and paper.TITLE in index
