"""Finger forecasting and data quality checks without participant files."""

import base64
import json

import numpy as np
import pytest

from tools.evidence import finger_goal as g


def test_finger_training_equals_weighted_refit_without_any_held_out_observation():
    rng = np.random.default_rng(212)
    tasks = ["A1", "B6", "C9", "C15"]
    persons = [
        {
            k: rng.normal(i * 3 + j * 6, 6, (1 + (i + j) % 4, g.duration(k), 22))
            for j, k in enumerate(tasks)
        }
        for i in range(5)
    ]
    training = g.Training(persons, 20)
    for held in (0, 2, 4):
        train = [p for i, p in enumerate(persons) if i != held]
        rows = [
            {k: g.examples(q[:, :, g.ANGLES], 20) for k, q in p.items()} for p in train
        ]
        centers = {
            k: sum(row[k].mean(axis=0) for row in rows) / len(train) for k in tasks
        }
        blind, goal = training.fold(held)
        # Independent normal equations over centered rows with unequal
        # trial lengths, repeats and two different clocks.
        for model in (goal, blind):
            clock = {}
            for k in tasks:
                keys = (
                    [k]
                    if model is goal
                    else [j for j in tasks if g.duration(j) == g.duration(k)]
                )
                clock[k] = np.mean([centers[j] for j in keys], axis=0)
                np.testing.assert_allclose(model.clock[k], clock[k], atol=2e-13)
            gram = np.zeros((36, 36))
            cross = np.zeros((36, 12))
            for row in rows:
                for k, z in row.items():
                    d = (z - clock[k]).reshape(-1, 48)
                    x, y = d[:, :36], d[:, 36:]
                    n = len(d) * len(rows) * len(tasks)
                    gram += x.T @ x / n
                    cross += x.T @ y / n
            np.testing.assert_allclose(
                model.W, np.linalg.solve(gram + 4 * np.eye(36), cross), atol=5e-13
            )
        # No unfrozen target can get into the input for the first origin.
        q = persons[held]["A1"][:, :, g.ANGLES]
        copy = q.copy()
        copy[:, 13:] += 500

        def p(a, models=(blind, goal)):
            return g.predict(models, "A1", g.examples(a, 20), 20)

        np.testing.assert_array_equal(p(q)[:, :, 0, :], p(copy)[:, :, 0, :])
        np.testing.assert_allclose(p(q)[2, :, 0], q[:, 12] + (q[:, 12] - q[:, 8]))


def test_finger_trial_rejections_trim_and_duplicate_exclusions(monkeypatch):
    def payload(value, n=198):
        return ((",".join([str(value)] * 22) + "\n") * n).encode()

    assert g.checked_trial(payload(1, 197), 198) is None
    assert g.checked_trial(payload("inf"), 198) is None
    assert g.checked_trial(b"1,2\n" * 198, 198) is None
    assert g.checked_trial(payload(1) + payload(2, 1), 198).shape == (198, 22)
    monkeypatch.setattr(g, "ACTIONS", ["A1"])
    raw = [(i, "A1", payload(i + 1)) for i in range(3)]
    raw.extend([(0, "A1", payload(6))] * 2)
    raw.extend([(0, "A1", payload("-0.00")), (2, "A1", payload(0, 201))])
    valid, stats = g.organize(raw)
    assert stats["copies_removed"] == 2
    assert stats["cross_person_values"] == 1
    assert stats["surplus_frames_trimmed_files"] == 1
    assert stats["used"] == 3
    for i, p in enumerate(valid):
        assert np.all(p["A1"] == i + 1)


def test_wrist_directions_require_strictly_opposite_signs_within_a_person():
    rows = []
    for i in range(3):
        person = {}
        for k in g.WRIST:
            trial = np.zeros((198, 4))
            if k == "B13":
                trial[69:129, [0, 2]] = 1
            elif k == "B14":
                trial[69:129, 0] = -1 if i else 0
                trial[69:129, 2] = 1
            elif k == "B15":
                trial[69:129, [1, 3]] = 1
            else:
                trial[69:129, [1, 3]] = -1
            person[k] = [trial]
        rows.append(person)
    checks, _ = g.wrist_check(rows)
    assert checks["center"]["pitch_opposite"] == [2, 0]
    assert checks["center"]["yaw_opposite"] == [3, 3]


def test_finger_reference_is_group_only_and_obeys_deployment_gate():
    data = json.loads(
        g.ASSET.read_text().split("HandData = ", 1)[1].strip().removesuffix(";")
    )
    doc = json.loads(g.REPORT.read_text())
    assert data["people"] == 63
    assert set(data) == {
        "people",
        "hz",
        "step",
        "methods",
        "overall",
        "accepted",
        "gestures",
    }
    assert list(data["gestures"]) == g.ACTIONS
    assert sum(q["count"] for q in data["gestures"].values()) == 14881
    h = doc["horizons"]["20"]
    assert h["origins"] == 989905 and h["improved"] == 58
    assert h["upper"] < 0 and h["reduction"] >= 0.05
    assert (
        h["mae"]["one_more"] < h["mae"]["hold"] < h["mae"]["goal"] < h["mae"]["blind"]
    )
    assert data["accepted"] is h["met"] is False
    assert doc["post_hoc_wrist_direction"]["center"]["pitch_opposite"] == [60, 3]
    for k, p in data["gestures"].items():
        assert set(p) == {"frames", "channels", "count", "curve", "mae"}
        n = p["frames"]
        assert n == g.duration(k)
        assert p["channels"] == (24 if k in g.WRIST else 22)
        assert g.knots(n)[-1] == n - 1 and (np.diff(g.knots(n)) > 0).all()
        buf = np.frombuffer(base64.b64decode(p["curve"], validate=True), dtype="<i2")
        mean, low, high = buf.reshape(len(g.knots(n)), 3, -1).transpose(1, 0, 2)
        assert np.all(low <= high) and mean.shape[1] == p["channels"]
        np.testing.assert_allclose(p["mae"], h["action_mae"][k], atol=5.1e-5)
    with pytest.raises(ValueError):
        g.packed(np.array([500.0]))
