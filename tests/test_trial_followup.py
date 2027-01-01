"""Refits in a synthetic trial, unrelated to the protected app state."""

from __future__ import annotations

import numpy as np
import pytest

from human_worldmodel.trials import followup as fu
from human_worldmodel.trials import generator, response
from tools.evidence import cohort_safepak_fit as train
from tools.evidence import cohort_safepak_learn as fit


def test_ridge_distance_reconstructs_the_training_leverage_and_threshold():
    x = np.random.default_rng(112).normal(size=(80, 13)) + 10
    a = train.support(x)
    z = fit.design(x)
    diag = np.diag(z @ np.linalg.solve(z.T @ z + np.diag([0] + [12.0] * 13), z.T))
    assert a["p95"] + 1 / 80 == pytest.approx(np.quantile(diag, 0.95), abs=1e-9)
    assert sum(fu.unusual(a, v) for v in x) == 4
    assert not fu.unusual(a, x.mean(axis=0))
    assert fu.unusual(a, x.mean(axis=0) + 10)


def test_replay_tracks_two_visit_states_separately():
    q = response.profile(age=64, bmi=33, egfr=92, fpg=176, a1c=7.5, duration=5)
    first = fu.predict(q)
    visited = fu.predict(q, week12=7.1)
    again = fu.predict(q, week12=9.1)
    for mode in ("simulated", "simulated12", "common"):
        assert visited[mode] == first[mode] == again[mode]
    assert first["last"] is first["updated"] is first["learned"]["visit"] is None
    assert first["learned"]["unusual_visit"] is None
    assert first["learned"]["n"] == 149
    assert again["updated"] - visited["updated"] == pytest.approx(2.0)
    assert again["learned"]["visit"] - visited["learned"]["visit"] == pytest.approx(
        2 * 0.7954094979
    )
    assert first["learned"]["full"] == visited["learned"]["full"]
    other = fu.predict(q, week12=7.1, sensitivity=True)
    assert other["learned"]["n"] == 116
    assert other["simulated"] == visited["simulated"]
    assert other["learned"]["visit"] != visited["learned"]["visit"]
    usual = fu.predict(q, active=False, week12=7.3)
    assert usual["simulated"] == usual["common"] == 7.5
    assert usual["updated"] == 7.3
    both = fu.predict(q, su=True)
    assert both["simulated"] != first["simulated"]
    extra = fu.predict(q, insulin=True, dpp4=True)
    assert extra["simulated"] == first["simulated"]
    assert extra["learned"]["full"] != first["learned"]["full"]
    # Assignment and in-week measurements cannot enter a response curve
    # through a second visit or a fitted record.
    q["female"] = np.array([True])
    assert fu.predict(q)["simulated"] != first["simulated"]


def test_replay_suppresses_extrapolation_and_checks_inputs():
    q = response.profile(a1c=6.9, age=78, bmi=47, egfr=39, duration=37)
    r = fu.predict(q)
    assert set(r["outside"]) == {"a1c", "bmi", "age", "egfr", "duration"}
    assert r["learned"] is None and np.isfinite(r["simulated"])
    with pytest.raises(ValueError, match="Integer age"):
        fu.predict({**q, "age": np.array([74.1])})
    for v in (3.99, -3.0, np.nan, True, "7.1", 14.01):
        with pytest.raises((ValueError, TypeError)):
            fu.predict(q, week12=v)
    with pytest.raises(TypeError):
        fu.predict(q, active=1)
    with pytest.raises(ValueError):
        fu.predict(generator.generate(n=2, seed=42))
    with pytest.raises(ValueError):
        fu.predict(q, smoking="sometimes")
    with pytest.raises(ValueError):
        train.fit({"active": np.array([False] * 19 + [True] * 23)}, None, None, None)
