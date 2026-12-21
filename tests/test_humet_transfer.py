"""Synthetic inputs only. Clinical workbooks remain outside this project."""

import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import humet_transfer_check as check
from tools.evidence import humet_transfer_study as study

h = study.h
m = h.m


def artificial(n=5):
    return m.CENTER + np.random.default_rng(85).normal(size=(n, 56, 3)) * [18, 4, 3]


@pytest.mark.parametrize("channels", [2, 3])
def test_visits_are_independent_and_hidden_targets_never_enter_forecasts(channels):
    model = h.train(artificial())["trajectory"]
    data = np.maximum(artificial()[:, :9].reshape(5, 3, 3, 3)[..., :channels], 0)
    eligible = data[:, :, :2].copy()
    ref = h.forecast(model, eligible, 1.0)
    data[:, 1:, 1:] = 0
    data[:, 0, 2] = np.nan
    assert data.shape[1] == 3
    same = h.forecast(model, data[:, :, :2], 1.0)
    np.testing.assert_array_equal(same.at_120[:, 0], ref.at_120[:, 0])
    np.testing.assert_array_equal(same.at_60, ref.at_60)
    expected = h.forecast(model, eligible, 0.0)
    np.testing.assert_array_equal(
        h.forecast(model, data[:, :, :2], 0.0).at_120, expected.at_120
    )
    direct = m.predict(
        model.weights, expected.onset, np.zeros_like(expected.onset), h.EP
    )[0]
    np.testing.assert_allclose(expected.at_120, direct[:, :, 1])
    np.testing.assert_allclose(expected.at_60, direct[:, :, 0])
    if channels == 2:
        np.testing.assert_allclose(same.onset[..., 2], model.initial_lactate)
        np.testing.assert_allclose(same.value[..., 2], same.at_60[..., 2])
    with pytest.raises(ValueError, match="only"):
        h.forecast(model, data, 1.0)
    for k in (1.5, -0.2, np.nan):
        with pytest.raises(ValueError):
            h.forecast(model, eligible, k)


def test_projection_does_not_need_the_initial_state_after_complete_update():
    model = h.train(artificial())["trajectory"]
    data = np.maximum(artificial()[:, :6].reshape(5, 3, 2, 3), 0)
    full = h.forecast(model, data, 1.0)
    second = data.copy()
    second[:, :, 0] += 20
    alt = h.forecast(model, second, 1.0)
    assert not np.allclose(full.at_60, alt.at_60)
    np.testing.assert_allclose(full.final_raw, alt.final_raw)
    y = study.decompose(model, h.ARMS, "BE-BR", h.forecast(model, data, 0.0), full)
    np.testing.assert_allclose(y["change"], np.sum(y["from_each"], axis=0) + y["floor"])


def test_drink_units_and_archived_results():
    raw = np.array([[[[5.0, 48.0, 1.25]]]])
    np.testing.assert_allclose(h.convert(raw).ravel(), [90.078, 8.0, 11.26])
    with pytest.raises(ValueError):
        h.convert(raw, 2.0)
    u = json.loads(study.OUTPUT.read_bytes())
    assert u["plan"] == study.PLAN
    assert u["primary"]["n"] == 12 and u["primary"]["wins"] == 5
    assert u["primary"]["fixed_95"][0] < 0 < u["primary"]["fixed_95"][1]
    for label, n, negative, method in (
        ("exercise", 12, 28, "111"),
        ("water", 16, 16, "11"),
    ):
        cohort = u[label]
        assert len(cohort["arms"]) == len(cohort["observed"]) == len(method)
        dt = cohort["models"]
        for key, expected in (("hourly", 0), ("trajectory", negative), ("restart", 0)):
            test = dt[key]
            assert test["n"] == n
            assert sum(z[1] for z in test["raw_negative"]["replace"]) == expected
            assert sum(sum(z) for z in test["raw_negative"]["preserve"]) == 0
            for row in test["contrasts"].values():
                z = row["methods"]
                np.testing.assert_allclose(
                    np.subtract(z["replace"]["mean"], z["preserve"]["mean"]),
                    row["update"]["change"],
                    atol=2e-8,
                    rtol=0,
                )
                if key == "trajectory":
                    assert (
                        z[method] == z["replace"]
                        and z["0" * len(method)] == z["preserve"]
                    )
                    assert z["drink"] == z["preserve"]


def test_independent_feature_order_in_browser_cross_check():
    fit = h.train(artificial())["restart"]
    initial = [85.0, 9.0, 9.46]
    y = [132.0, 30.0, 10.0]
    for j in (0, 1):
        calc = h.forecast(fit, np.array([initial, y]), j)
        np.testing.assert_allclose(
            check.predict(fit.weights, [initial, y], j),
            calc.final_raw,
            rtol=0,
            atol=1e-10,
        )
