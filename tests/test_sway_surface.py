"""The room ships only training aggregates for four standing conditions."""

import hashlib
import json

import numpy as np
import pytest

from tools.evidence import sway_data as source
from tools.evidence import sway_fit as fit
from tools.evidence import sway_surface_data as tasks
from tools.evidence import sway_surface_fit as surface
from tools.evidence import sway_surface_score as check


def test_selection_fails_closed_on_missing_manifest_or_malformed_data():
    with pytest.raises(ValueError, match="manifest"):
        tasks.selected(b'{"files":[]}')
    for name in tasks.INCOMPLETE:
        assert int(name[3:5]) in source.TRAIN
        assert name[5:7] == "CF"
    values = np.zeros((1200, 6))
    assert tasks.validate(values) is values
    with pytest.raises(ValueError, match="centres"):
        tasks.validate(values.T)
    values[117, 3] = np.nan
    with pytest.raises(ValueError, match="centres"):
        tasks.validate(values)


def test_speed_is_horizontal_distance_per_second_with_one_vote_per_person():
    a = np.arange(1200)[:, None] * np.array([[3.0, 4.0, 0.0, 0.0, -5.0, 12.0]])
    first = np.stack([a, a * 3])
    b = np.full((1, 1200, 6), 1e7)
    observed = surface.speeds([first, b])
    np.testing.assert_allclose(observed, [[200, 0, 520], [0, 0, 0]])
    np.testing.assert_allclose(observed.mean(axis=0), [100, 0, 260])


def test_task_membership_export_and_simulation_coverage():
    training = json.loads(surface.REPORT.read_text())
    model = surface.BROWSER.read_bytes()
    assert training["asset_sha256"] == hashlib.sha256(model).hexdigest()
    assert (
        training["original_sha256"] == hashlib.sha256(fit.FIT.read_bytes()).hexdigest()
    )
    assert training["centres_sha256"] == tasks.DIGEST
    assert b"mkr.txt" not in model
    data = json.loads(model.decode().split("Object.freeze(")[1].split(");")[0])
    assert set(data) == {"conditions", "dense"}
    assert np.asarray(data["dense"]).shape == (64, 2)
    assert len(model) < 68000
    results = json.loads(check.REPORT.read_text())
    assert training["missing_trials"] == 4
    for c in ("OR", "CR", "OF", "CF"):
        state = data["conditions"][c]
        assert state["people"] == (38 if c == "CF" else 39)
        if c == "OR":
            assert "modes" not in state
        else:
            assert len(state["modes"]) == fit.N_BINS * 42
        m = training["conditions"][c]
        assert state["speed"] == m["mean_speed_mm_s"][2]
        assert m["trials"] == (113 if c == "CF" else 117)
        assert min(m["variance_kept"]) > 0.9999
        row = results["conditions"][c]
        assert row["test_people"] == 10 and row["test_trials"] == 30
        sim = row["simulation"]
        assert sim["frames"] == sim["seeds"] * fit.LENGTH == 153600
        assert sim["limited"] < 0.01 * sim["frames"]
        assert abs(sim["speed_mm_s"][2] - row["test_mean_speed_mm_s"][2]) < 1
        assert np.ptp(sim["head_speed_p05_p95_mm_s"]) < np.ptp(
            row["test_head_speed_p05_p95_mm_s"]
        )
