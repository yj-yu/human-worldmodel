"""Synthetic treadmill examples. No exam records or training runtime in CI."""

import hashlib
import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import cooldown_fit as train
from tools.evidence import cooldown_model as m


def forecast():
    return json.loads(m.LOCK.read_text(encoding="utf-8"))


def sample():
    r, e, f, p, q = (68, 151, 132, 162, 158)
    return {
        k: np.array([v], float) for k, v in zip("REFPQ", (r, e, f, p, q), strict=True)
    }


def test_plan_and_split_are_fixed_and_no_target_or_identifier_in_a_design():
    d = forecast()
    assert d["plan"] == m.PLAN == "f2861850748942fd8e4a2e48c556899eee9a7d7e"
    assert d["fit"] == {"cycle": "1999", "pulse": 1031, "cuff": 975}
    assert d["calibration"] == {"cycle": "2001", "pulse": 1193, "cuff": 1130}
    assert (
        hashlib.sha256(m.LOCK.read_bytes()).hexdigest()
        == "4c612fba72b63078ead93fd4bfcc269a45980f5fc233e6c07bcbcd6b5d3c4624"
    )
    assert d["models"].keys() == (m.PULSE | m.CUFF).keys()
    for key, (target, features) in (m.PULSE | m.CUFF).items():
        spec = d["models"][key]
        assert spec["inputs"] == list(features) and spec["target"] == target
        assert set(features) <= set("REFPQ") | set(m.CONTEXT)
        assert not {"SEQN", "CVDESVO2", "RIAGENDR", "CVDR2HR", "CVDR2SY"}.intersection(
            features
        )
        if target in ("F", "Q") or key.endswith("Initial") or key == "initial":
            assert not set("FQ").intersection(features)
        assert spec["radius"] > 0
        if key.startswith("net"):
            assert len(spec["net"]) == 3
            for net in spec["net"]:
                assert [np.shape(layer["w"]) for layer in net] == [
                    (12, len(features)),
                    (6, 12),
                    (1, 6),
                ]


@pytest.mark.parametrize(
    ("model", "value"),
    [
        ("early", 139.339874),
        ("initial", 118.066416),
        ("update", 113.396526),
        ("netInitial", 117.476923),
        ("netUpdate", 111.791643),
        ("pressureEarly", 154.957779),
        ("pressureInitial", 149.434987),
        ("pressureUpdate", 151.141858),
        ("pressureBoth", 151.083591),
        ("pulseBoth", 113.184486),
    ],
)
def test_point_predictions_need_only_measurements_available_by_issue(model, value):
    spec = forecast()["models"][model]
    x = {k: sample()[k] for k in spec["inputs"]}
    assert m.predict(spec, x)[0] == pytest.approx(value, abs=0.000001)
    # Including future values (even nonfinite ones) must have no effect.
    for k in set("FQYZ") - x.keys():
        x[k] = np.array([np.nan])
    assert m.predict(spec, x)[0] == pytest.approx(value, abs=0.000001)
    x[spec["inputs"][-1]][0] = np.nan
    with pytest.raises(ValueError, match="Missing"):
        m.predict(spec, x)


def test_no_future_target_in_updates_and_no_cuff_imputation():
    table = sample()
    u = forecast()["models"]["update"]
    initial = forecast()["models"]["initial"]
    no_cuff = {k: table[k] for k in "REF"}
    np.testing.assert_array_equal(m.predict(u, table), m.predict(u, no_cuff))
    shifted = {**table, "F": table["F"] + 10}
    np.testing.assert_array_equal(
        m.predict(initial, table), m.predict(initial, shifted)
    )
    assert m.predict(u, shifted)[0] > m.predict(u, table)[0]
    with pytest.raises(KeyError):
        m.predict(forecast()["models"]["pressureBoth"], no_cuff)


def test_calibration_uses_finite_sample_rank_and_signed_errors():
    assert m.radius(np.arange(1, 20)) == 18
    assert m.radius(-np.arange(1, 21)) == 19
    assert m.radius(np.arange(9)) == 8
    for data in (np.ones(8), np.ones((10, 1)), [0] * 12 + [np.nan]):
        with pytest.raises(ValueError):
            m.radius(data)


def test_regularization_is_independent_of_batch_duplication_and_offset():
    x = np.array([1.0, 4.0, 6.0, 1.0, 3.0, 8.0, 7.0])[:, None]
    y = 40 + 2 * x[:, 0]
    z, mu, sd = train.scaler(x)
    fit = train.ridge(z, y)
    assert fit["slope"][0] == pytest.approx(2 * sd[0] / 1.01)
    double = train.ridge(np.tile(z, (2, 1)), np.tile(y + 5, 2))
    assert double["slope"] == pytest.approx(fit["slope"])
    assert double["intercept"] == pytest.approx(fit["intercept"] + 5)
    assert mu[0] == pytest.approx(x.mean())
    with pytest.raises(ValueError):
        train.scaler(np.ones((4, 2)))


def test_convexity_bound_uses_unequal_durations_and_point_errors():
    assert m.curve(140, 130, 118) == (0, 0)
    assert m.curve(150, 110, 102)[1] == 0
    gap, slack = m.curve(142, 137, 109)
    assert gap == 22 and slack == 5
    assert m.curve(142 + slack, 137 - slack, 109 + slack)[0] == 0


def test_refuse_reading_survey_inside_repository():
    with pytest.raises(ValueError, match="checkout"):
        m.load(m.ROOT, "2003")
