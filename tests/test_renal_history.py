"""Numeric LP and independent fractional checks of a shared renal response."""

import json
from fractions import Fraction
from itertools import pairwise

import pytest

from tools.evidence import renal_history_exact as exact


def test_rational_certificates_from_publisher_pixel_coordinates():
    rows = list(exact.verify())
    assert len(rows) == 6
    assert all(hi - lo < Fraction(1, 10**9) for _, lo, hi in rows)
    assert rows[0][1] > 4 and rows[1][1] > 1
    assert rows[-1][1] > Fraction(9, 10)
    assert all(a[1] > b[2] for a, b in pairwise(rows))
    proof = exact.read("renal_history_certificate.json")["60"]
    with pytest.raises(ArithmeticError):
        exact.bounds({**proof, "dual": []}, 0, 60, Fraction(0))
    with pytest.raises(ValueError):
        exact.bounds({**proof, "dual": [[0, -1]]}, 0, 60, Fraction(0))


def models():
    pytest.importorskip("scipy")
    from tools.evidence import renal_history_study as model

    return model


def test_nominal_histories_align_by_age_and_preserve_limits():
    m = models()
    np = m.np
    data = m.d.collect()
    assert data.panel.size == 50
    assert data.weight.sum() == pytest.approx(1)
    assert data.ages.tolist() == list(range(61))
    assert data.hi.shape == (50, 61)
    for i, t in enumerate(m.d.src.series()):
        keep = data.panel == i + 1
        assert data.weight[keep].sum() == pytest.approx(0.2)
        np.testing.assert_allclose(data.rate_high[keep], t.rates, atol=1e-11)
        for minute, curve in zip(data.minute[keep], data.hi[keep], strict=True):
            assert curve[0] == pytest.approx(np.interp(minute, t.at, t.plasma))
            assert curve[minute:].min() == curve[minute:].max() == t.plasma[0]
    jump = m.d.collect(jump=True)
    t = m.d.src.series()[0]
    pos = np.flatnonzero(jump.ages == 5)[0]
    assert jump.hi[0, pos] == t.plasma[1]
    assert jump.hi[0, pos + 1] == t.plasma[0]
    assert jump.directed(5)[0][0] >= t.plasma[1]
    with pytest.raises(ValueError):
        data.directed(3.5)


def test_directed_bound_triangle_and_response_extension_for_known_delay():
    m = models()
    np = m.np
    data = m.d.collect()
    for w in (0, 7, 55):
        cap, dist = data.directed(w)
        assert np.min(dist) >= 0
        assert not dist.diagonal().any()
        assert np.min(dist[:, :, None] + dist[None, :, :] - dist[:, None, :]) >= -1e-12
        z = np.maximum(0, data.hi[:, : w + 1] - 9).mean(axis=1)
        assert np.all(z <= cap)
        assert np.max(z[:, None] - z[None, :] - dist) < 1e-12
        np.testing.assert_allclose(data.extension(z, w), z)
    with pytest.raises(ValueError):
        m.lp.constraints(data, 5, gain=0.7)
    with pytest.raises(ValueError):
        m.d.collect(pixels=2).extension(z, 60)


def test_same_minute_certificate_and_widened_constraints():
    m = models()
    d = m.d.collect()
    a = m.lp.witness(d)
    assert [a[k] for k in ("from", "to", "minute", "distance")] == [3, 5, 10, 0]
    assert 15.9 < a["min_joint_error"] < 16.0
    assert (d.hi[24] < d.hi[46]).all()
    r = m.d.collect(2, 0.3)
    b = m.lp.witness(r)
    assert b["distance"] > 0 and b["lag"] == 8 and b["min_joint_error"] > 14.35
    assert (r.lo <= d.lo).all() and (r.hi >= d.hi).all()
    assert (r.directed(60)[1] >= d.directed(60)[1]).all()
    assert (r.rate_low <= d.rate_low).all() and (r.rate_high >= d.rate_high).all()
    # The optimal response for the relaxation must obey the pair's bound.
    _, cert = m.lp.solve(r, 60)
    err = m.lp.slack(r, m.np.array(cert["q"]))
    assert err[24] + err[46] + 1e-9 >= b["min_joint_error"]


def test_optima_monotone_and_examples_reproducible():
    m = models()
    expected = json.loads(m.RESULT.read_text())
    prior = json.loads(m.CERT.read_text())
    out, proof = m.analysis()
    assert out == expected
    assert prior.keys() == proof.keys()
    m.verify(prior)
    for k in ("common", "separate"):
        assert len(out[k]) == 61 and max(m.np.diff(out[k])) <= 0
    assert out["sensitivity"]["omit3"][1] > 0.7
    assert out["separate"][-1] < 0.002
