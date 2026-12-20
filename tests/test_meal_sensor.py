"""Examples for the locked meal sensor comparison. Only synthetic episodes."""

from __future__ import annotations

import shutil
from dataclasses import replace
from datetime import datetime

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import sensor_external as evaluate
from tools.evidence import sensor_model as model
from tools.evidence import sensor_sources as sources
from tools.evidence import sensor_study as study
from tools.evidence import sensor_train as train


def curves(x=1.0):
    t = np.arange(121)
    return np.array([30 * x * np.sin(t / 50), 40 * x * np.sin(t / 40)])


def cases():
    episodes = []
    for i in range(7):
        time = np.arange(4.9, 120, 5)
        y = 30 * np.sin(time / 40 + i / 9)
        episodes.append(
            study.Episode(
                str(i % 4),
                (40.0, 8.0, 10.0, 5.0),
                np.column_stack([time, y]),
                (y[11], y[-1]),
            )
        )
    return episodes


def test_causal_filter_is_equivalent_to_batch_conditioning_the_same_prefix():
    fit, _ = evaluate.frozen()
    a = curves()[0]
    old = fit.export()
    x = model.Sensor(fit, a)
    rows = cases()[0].signal[:6]
    # Compute the block Gaussian conditional separately, with irregular times.
    query = np.array([60, 93.6, 120])
    prior, prior_scale = x.forecast(query)
    times = rows[:, 0]
    b, f = model.basis(times), model.basis(query)
    v = b @ fit.covariance @ b.T + np.eye(len(times)) * 25
    k = np.linalg.solve(v, b @ fit.covariance @ f.T).T
    predicted, _ = x.forecast(times)
    expected = prior + (rows[:, 1] - predicted) @ k.T
    for t, y in rows:
        x.observe(t, y)
    result, sd = x.forecast(query)
    np.testing.assert_allclose(result, expected, atol=1e-9)
    np.testing.assert_allclose(sd**2, prior_scale**2 - (k @ v @ k.T).diagonal())
    assert np.all(sd <= prior_scale)
    assert np.all(sd >= 5)
    assert old == fit.export()
    with pytest.raises(ValueError):
        x.forecast([25])
    with pytest.raises(ValueError):
        x.observe(t, y)
    with pytest.raises(ValueError):
        x.observe(t + 1, np.nan)
    with pytest.raises(ValueError):
        x.forecast([121])
    with pytest.raises(ValueError):
        model.predict(fit, curves(), [[30.01, 15]], 30)
    with pytest.raises(ValueError):
        model.Fit.read({**old, "covariance": -np.eye(7)})
    np.testing.assert_allclose(x.forecast(query)[0], result)


def test_input_ablation_and_clock_have_identical_exposure():
    fit, _ = evaluate.frozen()
    rows = cases()[0].prefix(30)
    a, scale = model.predict(fit, curves(), rows)
    b, scale_b = model.predict(fit, curves(0.45), rows)
    for method in ("timing", "timing_open", "last", "trend", "damped"):
        np.testing.assert_allclose(a[method], b[method])
    np.testing.assert_allclose(scale, scale_b)
    assert not np.allclose(a["action"], b["action"])
    reference, _ = model.predict(fit, np.array([fit.reference] * 2), rows)
    np.testing.assert_allclose(reference["timing"], reference["action"])
    assert a["last"].tolist() == [rows[-1, 1]] * 2
    # A future change in the drive cannot reach an earlier time.
    c = curves()
    c[0, 61:] += 100
    updated, _ = model.predict(fit, c, rows)
    assert a["action"][0] == updated["action"][0]
    assert a["action"][1] != updated["action"][1]
    # The legacy updates are matched at the true, non-integer observation time.
    for i, method in enumerate(("fixed_update", "kinetic_update")):
        d = study.duke.update(curves()[i : i + 1], rows[-1:, 0], rows[-1:, 1])
        np.testing.assert_allclose(d["decay"][0], a[method])


def test_hidden_future_and_other_meals_of_same_person_cannot_leak_into_scoring():
    data = cases()
    u = np.asarray([curves(i + 1) for i in range(len(data))])
    initial, scale = train.crossfit(data, u)
    # All of the person's later outcomes are changed, as is their
    # other meal. These edits must not alter the first meal's forecast.
    for i in (0, 4):
        case = data[i]
        signal = case.signal.copy()
        signal[signal[:, 0] > (0 if i else 30), 1] += 90
        data[i] = replace(case, signal=signal, target=(160, 185))
    u[4] *= 100
    perturbed, updated = train.crossfit(data, u)
    for k in initial:
        np.testing.assert_allclose(initial[k][0], perturbed[k][0], atol=1e-12)
    np.testing.assert_allclose(scale[0], updated[0], atol=1e-12)
    assert not np.allclose(initial["action"][4], perturbed["action"][4])
    assert not np.allclose(initial["timing"][1], perturbed["timing"][1])
    assert not np.allclose(initial["action"][1], perturbed["action"][1])


def test_person_weights_score_pairs_and_crossfit_quantiles():
    ids = ["s", "s", "s", "d"]
    rows = np.array([[2, 1], [2, 1], [2, 1], [4, 7]])
    np.testing.assert_allclose(model.weights(ids), [1 / 6, 1 / 6, 1 / 6, 1 / 2])
    out = study.contrast(ids, rows)
    assert out["difference"] == [3, 4, 3.5]
    assert out["equal_meal_difference"] == [2.5, 2.5, 2.5]
    q = train.calibration(ids, rows, dict.fromkeys(model.MODES, 0), np.ones_like(rows))
    np.testing.assert_allclose(q["action"], [4, 7])


def test_alignment_never_uses_the_nearest_future_value_for_the_update():
    t = datetime.fromisoformat("2132-03-01 09:30:00")
    sample = {
        -15: 90,
        -10: 110,
        0: 101,
        20: 120,
        28: 112,
        30.1: 250,
        58: 143,
        62: 165,
        120: 107,
    }
    values = {t + d * study.MINUTE: v for d, v in sample.items()}
    food = (70, 14, 22, 0)
    reason, record = study.aligned("a", food, t, sorted(values), values)
    assert reason == "included"
    assert record.target == (43, 7)
    np.testing.assert_allclose(record.prefix(30), [[20, 20], [28, 12]])
    assert not study.enough([1, 25, 30.01, 42])
    v = t + 28 * study.MINUTE
    values[v] = None
    del values[v]
    assert study.aligned("a", food, t, sorted(values), values)[0] == "early"
    with pytest.raises(ValueError):
        sources.units([30])
    assert sources.units([90, 101, 125]) == 1
    assert sources.units([5.5, 6, 8]) == 18.0182


def test_brno_duplicate_times_meal_grouping_and_isolation():
    t = datetime.fromisoformat("2131-01-01 10:00")
    record = f"Time;Carbs;Fats;Protein\n{t};48,50;1;9\n{t};10;3;1\n"
    v = (
        "Timestamp;Glycemia\n"
        + "".join(f"{t + d * study.MINUTE};5,1\n" for d in range(-200, 131, 5))
        + f"{t + 60 * study.MINUTE};5,9\n"
    )
    episodes, counts, scale = sources.brno([("A", record, v), None])
    assert scale == 18.0182
    assert counts["onsets"] == counts["included"] == counts["missing_files"] == 1
    assert episodes[0].food == (58.5, 4, 10, 0)
    np.testing.assert_allclose(episodes[0].target, [0.4 * scale, 0])
    shifted = sources.brno([("A", record, v)], -10)[0]
    np.testing.assert_allclose(shifted[0].target, [0, 0])
    blocked = record + f"{t + 120 * study.MINUTE};na;1;1\n"
    _, counts, _ = sources.brno([("A", blocked, v)])
    assert counts["neighbour"] == 2
    with pytest.raises(ValueError):
        sources.brno([("A", record, v), ("A", record, v.replace("5,1", "90"))])


@pytest.mark.skipif(
    not shutil.which("node"),
    reason="Node required for the same kinetics as the browser",
)
def test_venous_outcomes_have_no_influence_on_sensor_predictions():
    def generate(scale):
        return [
            [
                (t, 5.6 + t / 240, 5.3 + t * scale if t % 15 == 0 else None)
                for t in range(-45, 241, 5)
                if t not in (-10, -5)
            ]
        ]

    fit, q = evaluate.frozen()
    a, p1, _, _ = sources.loughborough(generate(0.01))
    b, p2, _, _ = sources.loughborough(generate(0.025))
    assert len(a) == len(p1) == 1
    assert a[0].signal[:, 0].tolist() == [15, 20, 25, 30]
    assert a[0].food[0] == pytest.approx(2121 * 0.76 / 4.184 / 4)
    np.testing.assert_allclose(a[0].target, np.array([70, 130]) * 18.0182 / 240)
    report = evaluate.score(fit, q, a, p1)
    other = evaluate.score(fit, q, b, p2)
    assert report["sensor"] == other["sensor"]
    assert report["plasma"] != other["plasma"]
    assert (
        report["update_gap_plasma_minus_sensor"]
        != other["update_gap_plasma_minus_sensor"]
    )
    c, _, _, _ = sources.loughborough(generate(0.01), 0)
    assert c[0].signal[:, 0].tolist() == [5, 10, 15, 20, 25, 30]


@pytest.mark.skipif(
    not shutil.which("node"), reason="Node is needed for the sensor lab"
)
def test_browser_uses_the_external_fit_for_both_modes_and_sensor_bands():
    import json
    import subprocess

    from tools.evidence import sensor_browser

    assert sensor_browser.render() == sensor_browser.ASSET.read_text(encoding="utf-8")
    entries = [
        replace(c, food=(28.1 + i * 17, 11.4, 12.8, 4.1)) for i, c in enumerate(cases())
    ]
    fit, q = evaluate.frozen()
    curves = study.inputs(entries)
    batch = [
        {
            "nutrients": list(c.food),
            "readings": [{"minute": m, "glucose": v + 150} for m, v in c.prefix(30)],
            "baseline": 150,
        }
        for c in entries
    ]
    script = """
    for(const name of ['dynamics','meal_model','pathway','sensor_weights','meal_sensor'])
      require('./src/human_worldmodel/studio3d/assets/hwm_'+name+'.js');
    const {Dynamics,MealSensor}=HWMStudio;
    const tests=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    console.log(JSON.stringify(tests.map(({nutrients,readings,baseline})=>{
        const [amount,fat,protein,fiber]=nutrients;
        const meal=Dynamics.makeEvent('meal',0,{amount,fat,protein,fiber});
        const f=MealSensor.project(meal,baseline,readings,30);
        return f.targets();
    })));
    """
    node = subprocess.run(
        ["node", "-e", script],
        cwd=study.meal.HERE.parents[1],
        input=json.dumps(batch, allow_nan=False),
        text=True,
        capture_output=True,
        check=True,
    )
    estimates = json.loads(node.stdout)

    for points, episode, phys in zip(estimates, entries, curves, strict=True):
        out, scale = model.predict(fit, phys, episode.prefix(30))
        for j, row in enumerate(points):
            assert not row["outside"]
            for method in ["fixed_update", "timing", "action"]:
                assert row[method] == pytest.approx(out[method][j], abs=1e-10)
            for name in model.MODES:
                assert row["band"][name] == pytest.approx(
                    q[name][j] * scale[j], abs=1e-10
                )
