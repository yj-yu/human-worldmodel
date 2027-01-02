"""Check the measurement boundary with a made-up test series."""

from __future__ import annotations

import json

import numpy as np
import pytest

from tools.evidence import cohort_kinetic_lock as lock
from tools.evidence import cohort_kinetic_plan as plan
from tools.evidence import cohort_kinetic_source as source


def invented():
    text = "study\tindividual\tintervention\tsubstance\tmeasurement_type\ttissue\tlabel\tcount\ttime\ttime_unit\tvalue\tvalue_unit\tmean\tunit\n"
    for i in range(9):
        text += f"{plan.NAME}\ttest\tDAP10\tdapagliflozin\tconcentration\tplasma\tdapagliflozin_test\t1.0\t{i * 30}\tmin\t{i + 1}.0\tmole/meter^3\t\tμg/l\n"
    return text.encode()


def test_forecast_reads_only_the_early_window():
    text = invented()

    def read(data, **opts):
        return source.selected(data, "test", **opts)

    np.testing.assert_allclose(read(text, figure=True), np.arange(1, 6))
    np.testing.assert_allclose(read(text, future=True), np.arange(6, 10) * 408873)
    delayed = text.replace(b"\t6.0\t", b"\tunreadable\t")
    np.testing.assert_array_equal(read(text), read(delayed))
    with pytest.raises(ValueError):
        read(delayed, future=True)
    early = text.replace(b"\t2.0\t", b"\tnan\t")
    np.testing.assert_array_equal(read(text, future=True), read(early, future=True))
    with pytest.raises(ValueError):
        read(early)
    for a, b in [
        (b"\t60\t", b"\t90\t"),
        (b"\t60\t", b"\t74\t"),
        (b"min", b"hr"),
        (b"DAP10", b"EMP10"),
        (b"mole/meter^3", b"ng/ml"),
        (b"plasma", b"urine"),
    ]:
        with pytest.raises(ValueError):
            read(text.replace(a, b))
    with pytest.raises(ValueError):
        read(b"\n".join(text.splitlines()[0:4]))


def test_lock_has_only_population_forecasts_and_summaries(tmp_path):
    z = json.loads(lock.FILE.read_bytes())
    assert (
        z["observations"] == 30
        and z["n"] == 6
        and z["target_hours"] == [2.5, 3.0, 3.5, 4.0]
    )
    assert z["plan_sha256"] == lock.PLAN_SHA
    v = z["aggregate_predictions"]
    assert set(v) == {"prior", "carry", "scale", *plan.RULES}
    for item in v.values():
        assert len(item["mean_ng_ml"]) == 4
        assert set(item) <= {
            "mean_ng_ml",
            "mean_width",
            "median_effective",
            "min_effective",
            "max_weight",
        }
    assert (
        v["prior"]["mean_ng_ml"]
        == json.loads(plan.FILE.read_bytes())["population"]["quantiles"][1][-4:]
    )
    assert v["all_five"]["min_effective"] > 300
    assert v["all_five"]["max_weight"] < 0.04
    assert v["all_five"]["mean_width"] < v["prior"]["mean_width"]
    cache = tmp_path / "simulation.npy"
    np.save(cache, np.ones((2, 9)))
    with pytest.raises(ValueError):
        lock.prior(cache)
