"""Forecasts using a generated visit cannot receive a held-out measurement."""

import json

import numpy as np
import pytest

from human_worldmodel.trials import landmark as lm
from tools.evidence import cohort_chicago_example as example
from tools.evidence import cohort_chicago_score as score
from tools.evidence import cohort_chicago_synthetic as check


def visits(n=64):
    rng = np.random.default_rng(731)
    q = {
        "first": (np.arange(n) % 2 == 1),
        "age": rng.integers(29, 69, n),
        "female": rng.random(n) < 0.48,
        "bmi": rng.uniform(20, 42, n),
        "duration": rng.uniform(1, 10, n),
        "adherence": rng.integers(40, 100, n),
        "diet": rng.random(n) * 7,
        "exercise": rng.random(n) * 7,
        **{f"h{k}": rng.uniform(5, 13, n) for k in (0, 6, 12, 18, 24)},
    }
    for k, t in enumerate((0, 6, 12, 18)):
        q[f"h{t}"][k] = np.nan
    return q


def test_learned_scenario_has_same_feature_order_and_does_not_require_endpoints():
    q = visits()
    small = {k: v for k, v in q.items() if k not in ("h12", "h18", "h24")}
    assert example.train(small) == example.train(q)
    assert example.train(q)["n"] == 62
    with pytest.raises(ValueError):
        example.train(visits(20))


def test_two_stage_estimator_matches_both_explicit_person_removed_fits():
    q = visits()
    n = len(q["first"])
    counts = 1 + np.arange(n) % 4
    first = lm.period(q, 1)
    test = lm.period(q, 2)
    here = check.invented(first, q["h12"], test, counts[None])[0]
    for j in range(6, 23):
        idx = np.repeat(np.delete(np.arange(n), j), np.delete(counts, j))
        train = {k: v[idx] for k, v in q.items()}
        mid = example.train(train)
        data = lm.period(train, 1)
        b = lm.illustration_fit(data, train["h12"])["update"]
        d = test.design[j].copy()
        d[8] = d[:8] @ mid["coef"] - 9.0
        assert here[j] == pytest.approx(d[:9] @ b, abs=1e-7)
    # Test-time midpoint, test identity's own fitting measurements and all
    # month 24 outcomes must be irrelevant. Month 12 is the permitted input.
    q["h0"][7] = q["h6"][7] = 5.0
    q["h18"].fill(np.nan)
    q["h24"].fill(20.0)
    after = check.invented(lm.period(q, 1), q["h12"], lm.period(q, 2), counts[None])[0]
    assert np.isfinite(after[3])
    assert after[7] == pytest.approx(here[7], abs=1e-11)
    assert np.isnan(after[2])


def test_released_assay_comparisons_match_the_locked_analysis():
    record = json.loads(check.FILE.read_bytes())
    measured = json.loads(score.FILE.read_bytes())
    for k in ("year1", "year2"):
        d = record[k]
        for model in ("entry", "update"):
            assert (
                d["error"][model]["mae"]
                == measured[k]["complete"]["models"][model]["mae"]
            )
        for name, row in d["contrasts"].items():
            a, b = name.split("-")
            assert row["difference"] == pytest.approx(
                d["error"][a]["mae"] - d["error"][b]["mae"], abs=2e-7
            )
            assert row["better"] + row["worse"] == d["n"]
    study = record["year2"]["contrasts"]
    assert study["example-entry"]["low"] < 0 < study["example-entry"]["high"]
    assert study["update-example"]["high"] < 0
    assert check._case(visits(), 2, 31)["n"] == 62
