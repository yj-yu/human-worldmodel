# SPDX-License-Identifier: MIT
"""Report and split checks which never read the archived study."""

import json
from unittest.mock import patch

import numpy as np

import aggregate
import flow_bounds as fb
import flow_fit as ff
import records


def test_nested_isolation():
    # Encode a synthetic person in each cell. Verify training membership in
    # every fit and selection, including cache hits when two people are out.
    n = 12
    values = np.broadcast_to(np.arange(n)[:, None, None, None], (n, 3, 2, 12)).copy()

    def model(rows, *, extended=False):
        assert len(rows) == n - (1 if extended else 2)
        return set(rows[:, 0, 0, 0].tolist())

    def rule(rows, *, max_only=False):
        for fit, target in rows:
            assert target[0, 0] not in fit
        return [(fit, target[0, 0]) for fit, target in rows]

    with patch.object(ff, "fitted", model), patch.object(ff, "choose", rule):
        results = list(ff.nested(values))
    assert len(results) == n
    for i, (train, policy) in enumerate(results):
        assert train == set(range(n)) - {i}
        for inner in policy.values():
            assert len(inner) == n - 1
            assert {j for _, j in inner} == train
            assert all(fit == train - {j} for fit, j in inner)


def test_flow_frozen_inputs():
    lock = json.loads(aggregate.reference("flow_fit").read_text())
    stats = json.loads(aggregate.reference("flow").read_text())
    assert stats["forecast"] == aggregate.digest(lock)
    assert lock["model"] == records.fingerprint(
        ff.ROOT / "tools/evidence/glucose_transit_model.py"
    )
    assert lock["minutes"] == list(range(10, 121, 10))
    assert (lock["people"], lock["visits"]) == (12, 36)
    assert lock["inner_training_size"] == 10 and lock["outer_training_size"] == 11
    assert lock["arm_order"] == list(ff.model.ARMS[:3])
    ledger = stats["ledger"]
    assert max(ledger["max_discrepancy_in_trillionths"]) < 5.0
    pair = ledger["grams_by_minute"]
    left, right = pair["low"], pair["high"]
    expected = np.r_[0, np.cumsum(ff.model.DRINK)]
    for row in (left, right):
        mass = sum(np.asarray(row[k]) for k in ("appeared", "in_transit", "remainder"))
        np.testing.assert_allclose(
            mass, np.broadcast_to(expected, (3, 121)), rtol=0, atol=2e-10
        )
    np.testing.assert_allclose(left["glucose"], right["glucose"], rtol=0, atol=2e-10)
    gap = np.asarray(right["appeared"]) - left["appeared"]
    assert np.min(np.diff(gap, axis=1)) >= -2e-10
    np.testing.assert_allclose(gap[:, -1], ledger["width_grams_mean"], atol=2e-10)
    np.testing.assert_allclose(
        gap[:, -1].mean(), ledger["width_grams"]["mean"], atol=2e-10
    )


def test_flow_decision():
    stats = json.loads(aggregate.reference("flow").read_text())
    score = stats["late"]
    assert score["policies"]["guided"]["observations"] == 0
    assert score["policies"]["learned"]["selected"] == {"60 min, move 1": 12}
    rows = score["mean_absolute"]
    assert rows["learned"] == rows["60"] and rows["shared"] == rows["guided"]
    assert score["max_glucose_change_in_trillionths"] < 5
    for name, stress in score["stress"].items():
        assert stress[0] == rows[name]
    assert all(a == rows["shared"] for a in score["stress"]["guided"])
    assert rows["hindsight"] == stats["bounds"]["late"]["best_mae"]
    assert rows["unchanged"] == stats["reference"]["rate"]["glucose"]["late_mae"]
    np.testing.assert_allclose(
        np.mean([rows[t] for t in ff.TIMING[1:]]), rows["uniform"], atol=1e-10
    )
    for name, delta in score["minus_shared"].items():
        assert delta["better"] + delta["tied"] + delta["worse"] == 12
        np.testing.assert_allclose(
            delta["mean"], rows[name] - rows["shared"], atol=2e-10
        )
    assert stats["bounds"]["all"]["incompatible_at"] == [36] * 4


def test_zero_and_noisy_saturation():
    box = fb.Bounds(0.8, 1.1)
    for y in (0.0, 0.2, 1.0):
        r = np.array([0.125, 0.25, 0.1])
        exact = fb.tolerance(r, r * 0 + y, box)
        top = min((y + exact) / r)
        bottom = max((y - exact) / r)
        assert max(bottom, box.low) <= min(top, box.high) + 1e-12
        assert np.all(fb.expected_abs(0.2, 0.25, 0.3, 1.0, 0, r, y, box) == abs(y - r))
