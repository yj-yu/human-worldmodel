"""Independent checks on bounds for paired volume and flow summaries."""

import json
from fractions import Fraction as F
from itertools import product
from math import comb

import numpy as np
import pytest

from tools.evidence import flow_moments as rates
from tools.evidence import flow_time as times


def test_primary_and_abstract_moment_sets_remain_distinct():
    for key in rates.OUTCOMES:
        alternate = rates.abstract(key)
        stats = alternate["fits"]
        assert stats["bias_rounding"].lo > 0
        assert not stats["both_rounding"]["bv"].overlaps(
            rates.Span.printed(rates.JAVID[key]["bv"])
        )
        table = rates.score_rules(key)
        for scores in (table, alternate["scores"]):
            bound = scores["constant"]["transfer_rounding"]["rmse"].hi
            for k in ("print", "volume", "both"):
                assert bound < scores[k]["transfer_rounding"]["rmse"].lo
        assert table["print"]["transfer"] == alternate["scores"]["print"]["transfer"]
        assert table["both"]["rule"] != alternate["scores"]["both"]["rule"]
    assert rates.read(rates.JAVID, "avg")["y"] == 11.47
    assert rates.ABSTRACT["avg"]["y"] == "11.71"
    assert rates.ABSTRACT["sv"] == "59"


def evaluate(poly, x):
    return sum(c * x**i for i, c in enumerate(poly))


def value(b, t):
    n = len(b) - 1
    return sum(z * comb(n, k) * t**k * (1 - t) ** (n - k) for k, z in enumerate(b))


def test_subdivision_reproduces_polynomial_exactly():
    a, b = F(5, 2), F(37, 2)
    for deg in range(6):
        p = [F((-2) ** j, j + 3) for j in range(deg + 1)]
        control = times.bernstein(p, a, b)
        half1, half2 = times.halves(control)
        for i in range(25):
            t = F(i, 24)
            z = evaluate(p, a + (b - a) * t)
            assert z == value(control, t)
            assert z == (value(half1, 2 * t) if 2 * t <= 1 else value(half2, 2 * t - 1))


@pytest.mark.parametrize("wide,sign", list(product((False, True), (1, -1))))
def test_envelope_identity_and_rejection(wide, sign):
    c = times.coefficients(wide, sign)
    proof = times.certify(c, sign, wide)
    assert 1 < proof["depth"] < 30
    v0, v1, q0, q1 = times.box(wide)
    A, B, C = times.poly(c, sign)
    for i, j in product(range(7), range(13)):
        v, q = v0 + (v1 - v0) * i / 6, q0 + (q1 - q0) * j / 12
        row = times.features(v, q)
        x = row[1]
        p = evaluate(A, q) * x * x + evaluate(B, q) * x + evaluate(C, q)
        assert p == sign * (v - q * times.dot(c, row))
        assert p >= 0
    # The global inequalities must reject a shifted contact. Check
    # values between the finite mesh of test points above.
    with pytest.raises(ValueError, match="Envelope"):
        times.certify((c[0] + F(sign, 10000), *c[1:]), sign, wide)


@pytest.mark.parametrize("sign", (1, -1))
def test_equal_weight_and_relaxed_witnesses(sign):
    _, points = times.GROUPS[sign]
    v, q = np.repeat(
        [[float(v), float(q)] for _, v, q in points], [n for n, _, _ in points], axis=0
    ).T
    assert v.size == 1000
    assert tuple(map(int, (v.min(), v.max(), q.min(), q.max()))) == (150, 1182, 3, 18)
    np.testing.assert_allclose(
        [v.mean(), q.mean(), v.std(ddof=1), q.std(ddof=1), np.corrcoef(v, q)[0, 1]],
        [420.93, 9.45, 97.89, 2.55, 0.18],
        rtol=0,
        atol=2e-11,
    )
    avg = (v / q).mean()
    # Direct elementwise remainder and denominator-weighted mean identity.
    offset = v / q * (q - q.mean()) ** 2 - np.cov(v, q, ddof=0)[0, 1]
    assert avg - v.mean() / q.mean() == pytest.approx(
        offset.mean() / q.mean() ** 2, abs=1e-12
    )
    e, h, a, b = times.empirical(sign)
    assert abs(avg - float(e)) < 1e-10
    assert a < 700 and b < F(1, 10**12)
    with pytest.raises(ValueError, match="fixed-point"):
        times.empirical(sign, F(1, 10**16))
    weights, y = times.relaxed(sign)
    assert min(weights) > 0 and sum(weights) == 1
    # Recompute *unscaled* raw moments, without the polynomial helper.
    coords = [tuple(map(F, p)) for p in times.SUPPORT[sign]]

    def mean(fn):
        return sum(w * fn(v, q) for w, (v, q) in zip(weights, coords, strict=True))

    mv, mq = F("420.93"), F("9.45")
    sv, sq = F("97.89"), F("2.55")
    assert mean(lambda v, q: v) == mv and mean(lambda v, q: q) == mq
    assert mean(lambda v, q: v**2) == mv**2 + F(999, 1000) * sv**2
    assert mean(lambda v, q: q**2) == mq**2 + F(999, 1000) * sq**2
    assert mean(lambda v, q: v * q) == mv * mq + F(999, 1000) * F(".18") * sv * sq
    assert mean(lambda v, q: v / q) == y
    dual = times.dot(times.coefficients(False, sign), times.target())
    assert 0 <= sign * (y - dual) < F(2, 10**7)
    penalty = times.correction(sign)
    assert (
        0
        < sign * (e - dual) - penalty - h
        < sign * (e - dual) - penalty + h
        < F(7, 1000)
    )


def test_summary_boxes_and_checked_artifact():
    data = times.report()
    assert json.loads(times.OUT.read_text(encoding="utf-8")) == data
    for scenario in ("printed", "rounding"):
        for row in data[scenario].values():
            assert row["elementary_gap"][0] > 0.067
            assert row["quadratic_gap"][0] > 0.849
            assert row["quadratic"][0] > row["ratio_of_means"][1]
    assert data["printed"]["sample_sd"]["attained_extrema"] == [
        45.542657792,
        53.796496531,
    ]
    assert data["rounding"]["sample_sd"]["attained_extrema"] is None
    assert (
        data["examples"]["upper"]["equal_weight_mean"][0]
        - data["examples"]["lower"]["equal_weight_mean"][1]
        > 8.246
    )
    # All 32 corners of the mean, SD and correlation box.
    for k in (times.BESSEL, F(1)):
        for sign in (1, -1):
            coefs = times.coefficients(True, sign)
            lo, hi = times.expected(coefs, True, k)
            for dx, dy, ds, dt, dr in product([F(1, 200), F(-1, 200)], repeat=5):
                x, y = dx / times.SV, dy / times.SQ
                s, t = 1 + ds / times.SV, 1 + dt / times.SQ
                moment = times.dot(
                    coefs,
                    (
                        1,
                        x,
                        y,
                        x * x + k * s * s,
                        x * y + k * s * t * (times.RHO + dr),
                        y * y + k * t * t,
                    ),
                )
                assert lo <= moment <= hi
