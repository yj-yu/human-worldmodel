"""Prediction-side time and study barriers for the formulation transfer."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_reference as f


class Hidden(dict):
    def __getitem__(self, key):
        if key not in {"time"}:
            raise AssertionError("Unexpected access to target metadata or value")
        return super().__getitem__(key)


def early(h, value):
    return {
        "time": str(h),
        "time_unit": "hr",
        "mean_unit": f.UNIT,
        "mean": str(value),
        "measurement_type": "concentration",
        "study": "Chen2020",
        "label": "Fasting_T_EMP10",
        "substance": "empagliflozin",
        "tissue": "plasma",
        "count": "29",
    }


def test_prefix_is_a_physical_barrier():
    first = early(1, 0.00029)
    second = early(2, 0.00033)
    visible = f.read_inputs(
        [
            Hidden(time=".5"),
            first,
            Hidden(time="1.5"),
            second,
            Hidden(time="2.5"),
            Hidden(time="24"),
        ],
        "chen",
        "test",
    )
    assert visible == {1: 0.00029, 2: 0.00033}
    for bad in [
        [first],
        [first, second, second],
        [{**first, "individual": "name"}, second],
        [first, {**second, "mean_unit": "mg"}],
    ]:
        with pytest.raises(ValueError):
            f.read_inputs(bad, "chen", "test")
    with pytest.raises(ValueError):
        f.predict({}, "chen", 0.5, visible, {**visible, 4: 0.0032})


def test_weight_and_targets():
    lock = json.loads(f.OUT.read_text())
    assert lock["plan"] == f.PLAN and lock["revision"] == f.REV
    assert f.learn()["weight"] == pytest.approx(0.7454051421)
    assert f.coefficient([[0, 0]]) == 0
    assert f.coefficient([[2, 1]]) == 1
    assert f.coefficient([[-2, 1]]) == 0
    with pytest.raises(ValueError):
        f.adjust([2], [0], [1], 0.7)
    with pytest.raises(ValueError):
        f.adjust([2], [3], [1], 1.2)
    archive = f.d.pinned()
    for row in lock["cases"].values():
        times = np.asarray(row["hours"])
        assert len(row["early_test_raw"]) == 2
        assert times[-1] == 24
        np.testing.assert_allclose(
            np.asarray(row["reference_raw"]) * f.SCALE, row["reference"]
        )
        for model in row["models"].values():
            primary, other = model["starts"].values()
            assert primary["objective"] < other["objective"]
            assert other["deep_mg"][-1] > 8 * primary["deep_mg"][-1]
            for result in (primary, other):
                v = f.single(archive, row["mg"], result["factors"], times, check=True)
                np.testing.assert_allclose(v, result["plasma"], rtol=2.0e-7)
        a = row["predictions"]
        np.testing.assert_allclose(a["half"], np.sqrt(np.array(a["full"]) * a["fixed"]))
        np.testing.assert_allclose(a["copy"], row["reference"])
        assert len(row["alternatives"]) == 3


def test_refit_without_a_late_test_observation():
    pytest.importorskip("scipy")
    data = json.loads(f.OUT.read_text())
    for k, v in data["cases"].items():
        r = f.predict(
            f.d.pinned(),
            k,
            f.learn()["weight"],
            dict(zip(v["hours"], v["reference_raw"], strict=True)),
            dict(zip(f.SAMPLES, v["early_test_raw"], strict=True)),
        )
        for name, forecast in v["predictions"].items():
            np.testing.assert_allclose(forecast, r["predictions"][name], rtol=3e-5)
