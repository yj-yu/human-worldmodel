"""Test a schedule-aware readout and the no-lookahead restrictions."""

from __future__ import annotations

import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import motion_adapter as a


def example():
    n = 7
    logs = np.zeros((n, 36, 16), np.float32)
    values = np.tile([101, 70.0], (n, 36, 1))
    logs[:, :, 12:] = 1
    logs[0, 21, 6] = 1
    logs[1, 22:24, 7] = 1
    logs[2, 24:36, 6] = 0.2
    logs[3:, 28:31, 6] = 1
    values[:, 28:31, 1] = 95
    return a.m.exposures(np.arange(n), np.zeros(n), logs, values, broad=True)[0]


def test_eligibility_and_inputs_for_mismatched_plans():
    z = example()
    assert list(z.person) == [1, 2, 3, 4, 5, 6]
    delay = a.schedule(z, "delayed")
    hidden = a.schedule(z, "withheld")
    assert not hidden.motion[:, 24:].any()
    assert not hidden.supplied[:, 24:, 1].any()
    assert hidden.supplied[:, :, 0].all()
    assert delay.supplied.all()
    for x in (delay, hidden):
        assert np.array_equal(x.motion[:, :24], z.motion[:, :24])
        assert np.array_equal(x.target, z.target)
        assert np.array_equal(x.delivered, z.delivered)
    assert not delay.motion[:, 24:26].any()
    assert np.array_equal(delay.motion[:, 26:], z.motion[:, 24:-2])
    assert a.original.lagged_motion(hidden)[0, 0].sum() == 2
    assert not a.original.lagged_motion(hidden)[:, 2:].any()


def test_correction_uses_no_later_actions():
    z = example()
    engine = a.original.Observer.public()
    paths = a.apply(engine, z, np.arange(1, 16))
    before, after = paths["recorded"], paths["delayed"]
    assert np.array_equal(before[2:, :4], after[2:, :4])
    assert np.array_equal(before[2:, :4, 0], before[2:, :4, 2])
    np.testing.assert_allclose(before[2:, 4, 2] - before[2:, 4, 0], 1)
    assert np.array_equal(after[2:, 4, 0], after[2:, 4, 2])


def test_fit_matches_direct_regularized_cost_and_person_weighting():
    z = example()
    y = np.full_like(z.target, 70.0)
    beta = a.fit(z, y)
    x = a.original.lagged_motion(z)
    err = (y + x @ beta) - z.target
    grad = (
        np.mean(
            x * err[:, :, None]
            + a.original.centered(x) * a.original.centered(err)[:, :, None],
            axis=(0, 1),
        )
        + 0.002 * beta
    )
    np.testing.assert_allclose(grad, 0, atol=1e-10)
    # Duplicating one person's only hour cannot change the optimum.
    z2 = z.subset([0, 1, 2, 3, 4, 5, 0, 0, 0])
    np.testing.assert_allclose(
        a.fit(z2, np.full_like(z2.target, 70.0)), beta, atol=1e-10
    )
    assert not a.fit(z.subset(slice(0)), None).any()


def test_original_and_added_rows_cover_all_hours():
    report = json.loads(a.OUTPUT.read_bytes())
    assert report["plan"] == a.PLAN
    assert report["timingReport"] == a.m.stream.digest(a.original.OUTPUT)
    for site in ("brno", "hupa"):
        data = report[site]
        assert data["prior"]["hours"] + data["added"]["hours"] == data["all"]["hours"]
        for subset in ("all", "prior", "added"):
            rows = data[subset]
            for which in a.SCHEDULES:
                stats = rows[which]
                paired = stats["paired"]
                assert paired["mae"]["mean"] == pytest.approx(
                    stats["corrected"]["mae"] - stats["original"]["mae"], abs=1e-6
                )
                for contrast in paired.values():
                    assert (
                        sum(contrast[k] for k in ("better", "tied", "worse"))
                        == rows["people"]
                    )
                assert paired["mse"]["mean"] == pytest.approx(
                    paired["centeredMSE"]["mean"] + paired["squaredMeanError"]["mean"],
                    abs=1e-6,
                )
