"""Check open- and closed-loop information boundaries for the long forecasts."""

from __future__ import annotations

import json
from dataclasses import replace

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import rhythm_drift as drift


def signals():
    t = np.arange(24201) / 100
    hz = 1.84 + 0.018 * np.sin(2 * np.pi * t / 9)
    log = np.tile([1.0, 1, 1, 0, 0, 0], (len(t), 1))
    log[:, 0] = hz
    log[:, 4] = np.cos(2 * np.pi * t * 0.39)
    belt = 2 + 0.7 * np.sin(2 * np.pi * np.arange(2421) * 0.039)
    return log, belt


def issue(log, belt):
    return drift.walk(log, belt, 0, 2.5, 0, 1.91)


def paths(s):
    return drift.simulate(
        s,
        np.array([0]),
        drift.fit.Estimate(0.1, (-0.75, -0.11, 0.1, 0.82)),
        np.linspace(-0.002, 0.003, 6),
    )


def test_future_measurements_change_only_refreshed_predictions():
    log, belt = signals()
    d = issue(log, belt)
    a, y = paths(d)
    assert d.eligible.all()
    log[12001:, 0] += 0.08
    log[12001:, 4] *= -1
    belt[1201:] *= 2
    other = issue(log, belt)
    b, x = paths(other)
    assert other.eligible.all()
    assert other.next_hz[0] != d.next_hz[0] and not np.array_equal(
        other.values[0], d.values[0]
    )
    np.testing.assert_array_equal(a, b)
    for k in ("current", "arbitrary", "trailing", "fitted"):
        np.testing.assert_array_equal(x[k], y[k])
    for k in ("fresh", "rate"):
        for after, before in zip(x[k], y[k], strict=True):
            np.testing.assert_array_equal(after[:, :4], before[:, :4])
            assert not np.array_equal(after[:, 4:], before[:, 4:])


def test_a_rate_update_never_reads_a_later_phase():
    log, belt = signals()
    a = issue(log, belt)
    _, y = paths(a)
    controls = a.cue.copy()
    controls[:, 1:] *= -1
    _, z = paths(replace(a, cue=controls))
    np.testing.assert_array_equal(y["rate"], z["rate"])
    for j in range(3):
        np.testing.assert_allclose(y["fresh"][j][:, 4:], -z["fresh"][j][:, 4:])
    reverse = replace(a, cue=-a.cue)
    _, v = paths(reverse)
    np.testing.assert_array_equal(y["arbitrary"], v["arbitrary"])
    for name in drift.NAMES:
        if name != "arbitrary":
            np.testing.assert_allclose(y[name][1], -v[name][1])
    np.testing.assert_allclose(
        y["arbitrary"][1][0, 0] - y["arbitrary"][2][0, 0],
        -abs(drift.signal(a.rate[0, 0], (-0.75, -0.11, 0.1, 0.82))),
    )


def test_future_belt_is_only_a_scoring_label():
    log, belt = signals()
    d = issue(log, belt)
    a, y = paths(d)
    b, x = paths(issue(log, -4 * belt + 3))
    np.testing.assert_array_equal(a, b)
    for k in drift.NAMES:
        np.testing.assert_array_equal(y[k], x[k])
    # A new observation at 2 s cannot change the preceding change score.
    log[12199:12201, 4] *= -1
    _, z = paths(issue(log, belt))
    np.testing.assert_array_equal(z["fresh"][2][:, :4], y["fresh"][2][:, :4])


def test_constant_rate_matches_continuous_rotation_for_all_blocks():
    log, belt = signals()
    log[:, 0] = 0.39 * 5
    d = issue(log, belt)
    _, paths0 = paths(d)
    for k in ("fresh", "rate", "trailing"):
        for j in range(3):
            np.testing.assert_allclose(
                paths0[k][j], paths0["current"][j], atol=1e-11, rtol=0
            )
    assert np.max(abs(paths0["current"][0] - d.cue[0, 1:])) < 1e-10
    z = d.cue[0, 0]
    rate = 0.39
    estimate = drift.fit.Estimate(0.1, (-0.75, -0.11, 0.1, 0.82))
    p = drift.signal(rate, estimate.coefficients) * z
    for j, h in enumerate(drift.ENDS[1:]):
        x, y = drift.fit.transition(
            (p.real, p.imag), (z.real, z.imag), rate, estimate, h
        )
        np.testing.assert_allclose(paths0["current"][1][0, j], x[0], atol=1e-11)
        np.testing.assert_allclose(paths0["current"][0][0, j], complex(*y), atol=1e-11)


def test_unequal_valid_times_and_training_boundaries():
    np.testing.assert_allclose(
        drift.weights(np.array([0, 0, 0, 1]), np.array([2, 2, 9, 7])),
        [0.25, 0.25, 0.5, 1.0],
    )
    log, belt = signals()
    d = issue(log, belt)
    mask = d.issue < 192
    other = d.next_hz.copy()
    other[~mask] = np.nan
    np.testing.assert_array_equal(
        drift.learn(d, mask), drift.learn(replace(d, next_hz=other), mask)
    )
    # Muting any portion near all but two controls removes the walk.
    log[14500:21701, 5] = 1
    assert not issue(log, belt).eligible.any()


def test_published_24_second_agreement_does_not_transfer_to_synthetic_start():
    s = json.loads(drift.OUT.read_text())
    d = s["all"]
    assert d["eligible"] == 420 and d["comparisons"] == 20160 and d["ties"] == 0
    primary = d["blocks"]["20-24"]["direction"]["changes"]
    assert primary["fresh-current"]["change"] == 0.03125
    assert primary["fresh-rate"]["ci"][0] < 0 < primary["fresh-rate"]["ci"][1]
    assert d["blocks"]["0-24"]["direction"]["means"]["arbitrary"] < 0.51
