"""Synthetic clocks, grouped scores and frozen second-hour trajectories."""

import json
from dataclasses import replace
from types import SimpleNamespace

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import meal_path_data as data
from tools.evidence import meal_path_fit as fit
from tools.evidence import meal_path_model as m
from tools.evidence import meal_path_score as score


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
