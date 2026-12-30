"""Synthetic clocks, grouped scores and frozen second-hour trajectories."""

import json
import subprocess
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import meal_path_assets as assets
from tools.evidence import meal_path_data as data
from tools.evidence import meal_path_fit as fit
from tools.evidence import meal_path_model as m
from tools.evidence import meal_path_pairs as paired
from tools.evidence import meal_path_score as score
from tools.evidence import meal_path_transfer as transfer


def toy(n=17):
    rng = np.random.default_rng(4785)
    t = np.arange(8)
    b = np.sin(t[None, :] / 3) * rng.uniform(5, 40, (n, 1))
    early = b[:, [0, 1, 3]] + rng.normal(0, 5, (n, 3))
    ctx = np.column_stack(
        [rng.normal(96, 9, n), rng.normal(98, 6, n), rng.uniform(0, 65, n)]
    )
    x = m.Prefix(early, b, ctx)
    return data.Panel(
        x, np.arange(n) % 7, b[:, 4:] + rng.normal(0, 4, (n, 4)), early - 0.75
    )


def test_causal_sequence_has_no_target_or_intervening_observation():
    panel = toy()
    prefix = panel.prefix
    x, anchor = m.features(prefix)
    assert x.shape == (17, 8, 7)
    assert (x[0, :, 3] == [1, 1, 0, 1, 0, 0, 0, 0]).all()
    assert np.all(x[:, [2, 4, 5, 6, 7], 2] == 0)
    np.testing.assert_allclose(x[:, 0, 1], prefix.body[:, 0] / 20)
    np.testing.assert_allclose(
        anchor[:, -1],
        prefix.body[:, -1]
        + (prefix.changes[:, -1] - prefix.body[:, 3]) * np.exp(-60 / 45),
    )
    assert [a.shape[1] for a in m.designs(x)] == [11, 12, 13, 14]
    with pytest.raises(ValueError, match="Incomplete"):
        replace(prefix, changes=panel.truth)
    with pytest.raises(ValueError, match="Incomplete"):
        replace(prefix, body=prefix.body[:, :7])
    ctx = prefix.context.copy()
    ctx[0] = [55, 231, 112]
    clipped, _ = m.features(replace(prefix, context=ctx))
    np.testing.assert_equal(clipped[0, 0, 4:6], [3, 2])
    hidden, sensor = m.features(prefix, ablate=True)
    assert not hidden[:, :, :2].any()
    np.testing.assert_allclose(hidden[:, [0, 1, 3], 2] * 20, prefix.changes)
    np.testing.assert_allclose(sensor[:, 0], prefix.changes[:, -1] * np.exp(-15 / 45))


def test_path_selection_preserves_late_target_and_earlier_ties():
    e = SimpleNamespace(
        signal=np.array(
            [[15, 10], [72.5, 24], [77.5, 25], [89.7, 23], [104.5, 17], [119, 10]]
        ),
        target=(35, 8),
    )
    assert data.targets(e) == [24, 23, 17, 8]
    e.signal[3, 0] = 87.49
    assert data.targets(e) is None
    e.signal[3, 0] = 77.5
    with pytest.raises(ValueError, match="ordered"):
        data.targets(e)


def test_group_holdouts_do_not_split_people():
    ids = np.repeat(np.arange(22), np.arange(1, 23))
    seen = np.zeros(len(ids))
    assigned = seen.copy()
    for train, cal, test in fit.splits(ids):
        groups = [set(ids[mask]) for mask in (train, cal, test)]
        assert sum(map(len, groups)) == len(set.union(*groups)) == 22
        assert np.all(train.astype(int) + cal + test == 1)
        seen += test
        assigned += cal
    assert np.all(seen == 1) and np.all(assigned == 1)
    with pytest.raises(ValueError, match="few"):
        next(fit.splits(np.array([0, 1, 2])))


def test_calibrate_one_max_scaled_error_per_meal_balancing_people():
    ids = np.array([0] * 30 + [1] * 2)
    y = np.zeros((32, 4))
    est = y.copy()
    est[:30, -1] = 1
    est[30, 0] = 10
    est[31, 1] = 9
    radii = m.radii(ids, {k: est for k in m.METHODS}, y)
    assert all(r == 20 for r in radii.values())
    half = np.broadcast_to(14 * m.SHAPE, y.shape)
    report = score.by_person(ids, y, np.zeros(32), est, half)
    np.testing.assert_allclose(report["joint"], [1, 0.5])
    np.testing.assert_allclose(report["mae"], [0.25, 19 / 8])
    np.testing.assert_allclose(report["direction_error"], [1, 0])
    assert report["coverage"].mean() > report["joint"].mean()
    with pytest.raises(ValueError, match="complete"):
        m.radii(ids, {"gru": est}, y)


def test_numpy_equations_match_torch_including_reset_bias(monkeypatch):
    torch = pytest.importorskip("torch")
    torch.set_num_threads(1)
    monkeypatch.setattr(m, "STEPS", 3)
    panel = toy()
    x, a = m.features(panel.prefix)
    layers = fit.network(x, (panel.truth - a) / 20, m.hour.weights(panel.ids), 911)
    result = m.recurrent(x, json.loads(json.dumps(layers)))
    assert result.shape == (len(panel.ids), 4)
    with pytest.raises(ValueError, match="weights"):
        m.recurrent(x, {**layers, "b": np.nan})


def test_second_hour_fit_has_no_held_out_identifiers_or_labels():
    fit_doc = json.loads(m.FIT.read_text())
    dev = json.loads(m.DEV.read_text())
    assert all(fit_doc[k] == v == dev[k] for k, v in m.SPEC.items())
    assert set(fit_doc) == set(m.SPEC) | {
        "parameters",
        "radius",
        "files",
        "manifest",
        "meals",
        "people",
    }
    assert fit_doc["people"] == 58 and fit_doc["meals"] == 586
    assert set(fit_doc["radius"]) == set(m.METHODS)
    assert len(dev["partitions"]) == 6 and all(sum(p) == 58 for p in dev["partitions"])
    results = dev["all"]
    assert results["paired"]["gru_vs_linear"]["mae"]["interval"][0] < 0
    assert results["paired"]["gru_vs_linear"]["mae"]["interval"][1] > 0
    assert results["paired"]["linear_vs_decay"]["mae"]["interval"][1] < 0
    assert (
        results["methods"]["linear"]["joint"] < results["methods"]["linear"]["coverage"]
    )
    assert results["methods"]["linear"]["mae"] < results["methods"]["gru"]["mae"]


def test_last_plan_step_cannot_revise_earlier_output_and_sensor_ablation_ignores_body():
    params = json.loads(m.FIT.read_text())["parameters"]
    p = toy().prefix
    previous = m.predict(p, params)
    new_body = p.body.copy()
    new_body[:, -1] += 60
    later = m.predict(replace(p, body=new_body), params)
    for k in m.METHODS:
        np.testing.assert_allclose(
            previous[k][:, :3], later[k][:, :3], rtol=0, atol=1e-12
        )
    assert not np.allclose(previous["gru"][:, -1], later["gru"][:, -1])
    sensor_only = m.predict(replace(p, body=p.body * 2 + 20), params)["sensor"]
    np.testing.assert_array_equal(previous["sensor"], sensor_only)


def test_forecast_storage_never_consults_final_targets():
    saved = json.loads(m.FIT.read_text())
    a = toy()

    def run(panel):
        row = score.Forecasts.empty(len(panel.ids))
        row.assign(
            np.arange(len(panel.ids)), panel, saved["parameters"], saved["radius"]
        )
        return row

    out = run(a)
    changed = run(replace(a, truth=a.truth + 100))
    for field in ("center", "half", "neutral", "late"):
        for k, v in getattr(out, field).items():
            np.testing.assert_array_equal(v, getattr(changed, field)[k])
    with pytest.raises(ValueError, match="repeated"):
        out.assign(np.arange(len(a.ids)), a, saved["parameters"], saved["radius"])
    assert (
        score.report(a, out)["methods"]["gru"]["mae"]
        != score.report(replace(a, truth=a.truth + 100), changed)["methods"]["gru"][
            "mae"
        ]
    )


def test_browser_runs_all_models_and_radii_without_future_inputs():
    cases = json.loads(
        subprocess.check_output(
            ["node", Path(__file__).with_name("world_meal_path.cjs")], timeout=30
        )
    )
    raw = np.array([d["values"] for d in cases])
    context = np.array([[d["values"][0], d["median"], d["iqr"]] for d in cases])
    p = m.Prefix(
        raw[:, 1:] - raw[:, 0, None], np.array([d["body"] for d in cases]), context
    )
    fit_doc = transfer.frozen()
    points = m.predict(p, fit_doc["parameters"])
    for k in m.METHODS:
        for key, s in (("center", 0), ("low", -1), ("high", 1)):
            result = np.array([[row[key] for row in d["result"][k]] for d in cases])
            target = points[k] + s * fit_doc["radius"][k] * m.SHAPE
            np.testing.assert_allclose(result, target, rtol=0, atol=1e-9)


def test_paired_device_extraction_and_later_measurements_are_separate():
    def make(t):
        return SimpleNamespace(
            time=t * 60, values=(95 + max(0, t) / 4, 105 + max(0, t) / 8)
        )

    rows = [make(i) for i in range(-1440, 121)]
    label, (ctx, early, truth) = paired.extract(rows, 0)
    assert label == "eligible"
    np.testing.assert_array_equal(ctx, [[95, 95, 0], [105, 105, 0]])
    np.testing.assert_array_equal(early[1], [15 / 8, 30 / 8, 60 / 8])
    np.testing.assert_array_equal(truth[0], [75 / 4, 90 / 4, 105 / 4, 120 / 4])
    rows[-1].values = (200, 200)
    _, changed = paired.extract(rows, 0)
    np.testing.assert_array_equal(changed[0], ctx)
    np.testing.assert_array_equal(changed[1], early)
    assert not np.array_equal(changed[2], truth)
    assert paired.extract(rows[320:], 0) == ("insufficient_day", None)
    rows[1440].values = (np.nan, 105)
    assert paired.extract(rows, 0) == ("invalid_levels", None)


def test_transfer_never_refits_and_excludes_the_guard_window(monkeypatch):
    def forbidden(*args, **kwargs):
        raise AssertionError("Training or calibration in transfer")

    monkeypatch.setattr(fit, "train", forbidden)
    monkeypatch.setattr(m, "radii", forbidden)
    monkeypatch.setattr(m, "regress", forbidden)
    panel = toy()
    saved = transfer.frozen()
    test = transfer.evaluate(panel, saved, paired=True)
    assert test["horizons"] == (90, 105, 120)
    truth = panel.truth.copy()
    truth[:, 0] += 60
    other = replace(panel, truth=truth)
    altered = transfer.evaluate(
        paired.combine(panel, other), saved, paired=True, devices=2
    )
    for k in m.METHODS:
        assert test["methods"][k]["mae"] == pytest.approx(altered["methods"][k]["mae"])
    assert altered["meals"] == test["meals"]
    with pytest.raises(ValueError, match="Paired"):
        paired.combine(panel, replace(panel, ids=panel.ids[::-1]))


def test_second_hour_assets_match_locks_and_preserve_negative_results():
    saved, dev, ext = assets.load()
    assert assets.render() == assets.DEST.read_text()
    assert saved["plan"] == dev["plan"] == ext["plan"] == m.PLAN
    assert assets.initial(dev, ext) == "linear"
    duke = ext["duke"]["all"]
    assert (duke["people"], duke["meals"]) == (14, 131)
    assert (
        duke["methods"]["hold"]["mae"]
        < duke["methods"]["linear"]["mae"]
        < duke["methods"]["gru"]["mae"]
    )
    assert duke["methods"]["linear"]["joint"] < 0.8
    assert duke["delay"]["mae"]["linear"]["improved"] == 0
    assert ext["paired"]["availability"] == 75
    both = ext["paired"]["both"]
    assert (both["people"], both["meals"], both["devices"]) == (34, 258, 2)
    for k in m.METHODS:
        scores = [ext["paired"][d]["methods"][k]["mae"] for d in ("dexcom", "libre")]
        assert np.mean(scores) == pytest.approx(both["methods"][k]["mae"])
    assert "by-nc-sa" in ext["paired"]["notice"]


def test_bilingual_report_tracks_all_horizons_and_the_prespecified_contrast():
    from tools.evidence import meal_path_paper as paper

    _, _, ext = assets.load()
    doc = paper.PAGE.read_text(encoding="utf-8")
    assert doc == paper.render()
    assert "<script" not in doc and "default-src 'none'" in doc
    assert doc.count("<table>") == 10
    assert doc.count("<figure") == 3 and doc.count("<polyline") == 6
    for at in (0, *m.HORIZONS):
        assert doc.count(f'id="at{at}"') == doc.count(f'for="at{at}"') == 1
    for v in (
        m.PLAN,
        transfer.LOCK,
        "CC BY 4.0",
        "ODC Attribution 1.0",
        "CC BY-NC-SA 4.0",
        "10.13026/hv8f-3w60",
        "10.13026/aw6y-fc44",
        "10.13026/3z8q-x658",
        "14 of 14",
        "14명 모두",
        "77.8%",
        "91.5%",
        paper.interval(ext["duke"]["all"]["paired"]["gru_vs_linear"]["mae"]),
        paper.interval(ext["paired"]["both"]["paired"]["gru_vs_linear"]["mae"]),
        "world/calibration/meals/path",
    ):
        assert v in doc
    index = paper.PAGE.with_name("index.html").read_text(encoding="utf-8")
    assert index.count('href="meal-path.html"') == 1
