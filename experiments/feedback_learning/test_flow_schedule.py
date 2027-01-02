# SPDX-License-Identifier: MIT
"""Sensitivity to the gain schedule in the response replay."""

import numpy as np

from flow_fit import TIMES
from flow_memory_model import fit
from flow_response_model import TIME, envelope
from test_flow_response import fabricated


def test_gain_schedule_contains_linear():
    f = fit(*fabricated())
    for h in range(3):
        coarse = envelope(f, h)
        fine = envelope(f, h, sampled=True)
        knots = np.r_[0, TIMES]
        np.testing.assert_array_equal(fine.mix[knots], np.eye(len(knots)))
        np.testing.assert_allclose(fine.mix.sum(1), 1, atol=1e-13)
        np.testing.assert_allclose(fine.mix @ knots, TIME, atol=1e-13)
        # Reproduce a line with nonzero slope in both bases.
        z = np.array([0.9, 0.65, 1.0, 0.9, 1.4])
        x = np.r_[z[0], (coarse.mix[knots] @ z[1:].reshape(2, -1).T).T.ravel()]
        np.testing.assert_allclose(coarse.response @ z, fine.response @ x, atol=1e-12)
        for y in (f.rate[h], np.linspace(0.3, 0.9, 12), np.zeros(12)):
            actual, checks = fine.reconstruct(y)
            original, _ = coarse.reconstruct(y)
            assert abs(actual[TIMES] - y).sum() <= abs(original[TIMES] - y).sum() + 1e-7
            assert np.max(checks) < 1e-6 and actual.min() >= 0
    with np.testing.assert_raises(ValueError):
        envelope(f, 0, sampled=True, changing=False)


def test_sampled_mass_and_path_variation():
    from flow_schedule import errors, interpolate

    # An increasing line uses a left endpoint for the replay ledger.
    # A standalone estimate is integrated with the trapezoidal rule.
    y = TIMES / 120
    line = interpolate(y)
    exact = errors(line, y, 59.5, 60.0, replay=True)
    other = errors(y, y, 59.5, 60.0, replay=False)
    np.testing.assert_allclose(exact, [0, 0, 0, 0.5, 1, 0], atol=1e-11)
    np.testing.assert_allclose(other, [0, 0, 0.5, 0, 1, 0], atol=1e-11)
    line[1] += 0.3
    changed = errors(line, y, 59.5, 60.0, replay=True)
    assert changed[0] == 0 and changed[-1] > 0 and changed[-2] > 1


def test_schedule_aggregates():
    import json

    import aggregate

    data = json.loads(aggregate.reference("flow_schedule").read_text())
    previous = json.loads(aggregate.reference("flow_response").read_text())
    for n, trial in data["training"].items():
        old = previous["training"][n]
        assert trial["subsets"] == old["subsets"]
        assert trial["per_person"] == old["held_per_person"]
        assert max(trial["checks_in_billionths"].values()) < 100
        for m, row in trial["results"].items():
            if m in ("mse", "mae"):
                for k in set(row["mean"]) & set(old["sources"]["2"][m]["means"]):
                    assert (
                        abs(row["mean"][k] - old["sources"]["2"][m]["means"][k]) < 1e-8
                    )
            for k, score in row["mean"].items():
                assert abs(np.mean(row["by_history"][k]) - score) < 1e-9
            for k, d in row.get("flexible_minus", {}).items():
                assert d["better"] + d["tied"] + d["worse"] == 12
                assert abs(row["mean"]["flexible"] - row["mean"][k] - d["mean"]) < 1e-9
    held = data["training"]["11"]["results"]["mae"]["mean"]
    assert held["flexible_oracle"] <= held["flexible"]
