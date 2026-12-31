"""Analytic work, calibration leakage and held-person result checks."""

from __future__ import annotations

import json
from dataclasses import replace
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import joint_power_score as s
from tools.evidence import joint_power_verify as v

m, d = s.m, s.d


def sample():
    rng = np.random.default_rng(401)
    shape = (7, 3, 5)
    phase = np.linspace(0.0, 1.0, 150)
    angle = rng.uniform(-50, 50, (*shape, 5, 1)) * phase
    moment = rng.normal(size=(*shape, 3, 1)) * (phase - 0.5)
    duration = rng.uniform(0.84, 1.4, size=shape)
    return d.Data(
        angle,
        moment,
        d.product(angle[:, :, :, :3], moment, duration),
        duration,
        np.full(shape, 0.64),
    )


def test_units_sign_and_reversal():
    time = np.array([1.0, 2.0])
    angle = np.broadcast_to(np.linspace(0, 90, 150), (2, 3, 150))
    moment = np.ones_like(angle) * 2
    p = d.product(angle, moment, time)
    np.testing.assert_allclose(p[0], np.pi)
    np.testing.assert_allclose(p[1], np.pi / 2)
    np.testing.assert_allclose(m.integral(p, time)[..., 0], np.pi)
    np.testing.assert_allclose(m.integral(p, time)[..., 1], 0)
    reverse = d.product(angle[:, :, ::-1], moment, time)
    np.testing.assert_allclose(m.integral(reverse, time)[..., 1], np.pi)
    np.testing.assert_allclose(d.derivative(angle, time), v.velocity(angle, time))
    with pytest.raises(ValueError, match="duration"):
        d.derivative(angle, time * 0.0)
    with pytest.raises(ValueError, match="moment"):
        d.product(angle, moment * np.nan, time)
    with pytest.raises(ValueError, match="duration"):
        m.integral(p, time[:1])


def test_cell_rejections_and_zero_field_audit():
    q = sample()
    n = len(q.angle)
    group = {
        "events": {
            "StrideDetails": np.vstack(
                [np.arange(n), np.arange(n) + 110, np.full(n, 110), np.ones(n)]
            )
        },
        "forceplates": {"Force": np.zeros((n, 3, 150))},
    }
    for k, labels, vals in [
        ("Angles", d.JOINTS, q.angle),
        ("Moment", d.LABELS, q.moment),
        ("Power", d.LABELS, -q.power),
    ]:
        group["joint" + k.rstrip("s") + "s"] = {
            name + k: np.repeat(vals[:, 0, 0, i, None, :], 3, axis=1)
            for i, name in enumerate(labels)
        }
    for name in d.LABELS:
        group["jointPowers"][name + "Power"][0] = 0
    group["jointMoments"]["KneeMoment"][2] = np.nan
    block = d.cell(group)
    stats = d.audit([block])
    assert (
        stats["rejected"]
        == stats["allZero"]
        == stats["reconstructedNonzeroIfZero"]
        == 1
    )
    assert stats["negativeByJoint"] == [5] * 3 and stats["included"] == 6
    assert d.summarize(block, True) is not None
    group["events"]["StrideDetails"][3] = 9
    with pytest.raises(ValueError, match="complete"):
        d.cell(group)


def test_excluding_angles_and_person():
    data = sample()
    reference = m.endpoints(data)
    predicted = m.forecast(reference)
    # Changing every withheld target and all non-flat personal endpoints
    # must leave this person's entire prediction fixed.
    for x in (data.angle, data.moment, data.power, data.duration):
        x[:, :, d.MID] += 500
        x[2, :, d.ENDS] += 620
    fresh = m.forecast(m.endpoints(data))
    for k in m.METHODS:
        np.testing.assert_array_equal(predicted.paths[k][2], fresh.paths[k][2])
    np.testing.assert_array_equal(predicted.duration[2], fresh.duration[2])
    np.testing.assert_array_equal(predicted.slope[2], fresh.slope[2])
    data.power[2, :, 2] += 1
    final = m.forecast(m.endpoints(data))
    for k in m.METHODS:
        if k in ("own", "transfer", "learned"):
            assert not np.allclose(predicted.paths[k][2], final.paths[k][2])
        else:
            np.testing.assert_array_equal(predicted.paths[k][2], final.paths[k][2])
    np.testing.assert_allclose(predicted.paired[1, 2, 0], predicted.paired[2, 1, 1])
    assert np.isnan(predicted.paired[1, 1]).all()


def test_retention_interior_boundary_and_flat():
    dep = m.endpoints(sample())
    level = dep.power[:, :, 1]
    for a in (-0.2, 0.0, 0.75, 1.0, 1.3):
        p = np.stack([a * level + 1, level, a * level - 2], axis=2)
        fit = m.fit(replace(dep, power=p))
        np.testing.assert_allclose(fit.slope, np.clip(a, 0, 1), atol=1e-12)
        x = fit.level + 1
        personal = fit.predict(x)
        np.testing.assert_allclose(
            personal["learned"] - personal["midpoint"], 0.5 + 0.5 * np.clip(a, 0, 1)
        )
    fit = m.fit(replace(dep, power=np.zeros_like(dep.power)))
    np.testing.assert_array_equal(fit.slope, 0)
    with pytest.raises(ValueError, match="calibration"):
        fit.predict(level[0] * np.nan)
    with pytest.raises(ValueError, match="endpoint"):
        m.fit(sample())


def test_primary_aggregate_and_missingness():
    raw = d.RESULT.read_bytes()
    assert (
        sha256(raw).hexdigest()
        == "79338fae531e28bcaad5aa74516c83cc69cf70d8edd775fd5665075b930268c1"
    )
    a = json.loads(raw)
    assert a["plan"] == d.PLAN and a["archive"] == d.DIGEST
    for key, people in (("primary", 10), ("sensitivity", 7)):
        result = a[key]
        assert result["people"] == people and result["tasks"] == 6 * people
        assert result["vsMidpoint"]["learned"]["improved"] == people
        assert result["vsMidpoint"]["learned"]["high"] < 0
        assert result["identity"]["two"]["contrast"]["high"] < 0
        for method, metrics in result["metrics"].items():
            assert method in m.METHODS
            assert metrics["mae"] == pytest.approx(np.mean(metrics["profile"]))
    assert a["primary"]["vsMidpoint"]["learnedVsTransfer"]["high"] > 0
    for k, total, excluded, zero in (
        ("inputs", 4524, 0, 755),
        ("withheld", 2926, 1, 435),
    ):
        q = a["quality"][k]
        assert q["input"] == total and q["rejected"] == excluded
        assert q["allZero"] == q["reconstructedNonzeroIfZero"] == zero
        assert q["negativeByJoint"] == [total - excluded - zero] * 3
