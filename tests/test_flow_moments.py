"""Independent checks on flow_moments with artificial complete data and published means."""

import json
import math

import numpy as np
import pytest

from tools.evidence import flow_moments as f


def test_summary_matches_direct_fit_and_out_of_sample_errors():
    rng = np.random.default_rng(232604)
    rows = []
    for n in (105, 93):
        a = rng.normal(37, 9, n)
        v = rng.uniform(50, 490, n) - a * 0.5
        y = 10 + v * 0.02 - a * 0.07 + rng.normal(0, 3, n)
        ab, ay, vy = np.corrcoef((a, v, y))[np.triu_indices(3, 1)]
        stats = {
            "n": n,
            "a": a.mean(),
            "v": v.mean(),
            "y": y.mean(),
            "sa": a.std(ddof=1),
            "sv": v.std(ddof=1),
            "sy": y.std(ddof=1),
            "av": ab,
            "ay": ay,
            "vy": vy,
        }
        rows.append((np.column_stack((np.ones(n), a, v)), y, stats))
    x, y, dev = rows[0]
    for both in (False, True):
        which = [0, 1, 2] if both else [0, 2]
        model = f.fit(dev, both)
        fit = np.linalg.lstsq(x[:, which], y, rcond=None)[0]
        b = np.array([model["i"], model["ba"], model["bv"]])
        np.testing.assert_allclose(b[which], fit, rtol=1e-12)
        for features, target, d in rows:
            errors = features @ b - target
            assert f.score(d, model, d["av"]) == pytest.approx(
                {"bias": errors.mean(), "rmse": np.sqrt((errors**2).mean())}, abs=1e-11
            )


@pytest.mark.parametrize("key", f.OUTCOMES)
def test_witness_and_p_order(key):
    w = f.witness()
    j = f.read(f.JAVID, key)
    for name, z in w[key]["correlations"].items():
        assert round(float(z), 3) == j[name]
    for name in ("i", "bv"):
        assert round(w[key]["both"][name], 3) == j[name]
    other = next(k for k in f.OUTCOMES if k != key)
    assert round(w[key]["tests"]["p_age"], 3) == float(f.JAVID[other]["p_age"])
    s = f.check_javid(key)
    u = f.read(f.JAVID, key, True)
    assert not u["p_age"].overlaps(s["test_rounding"]["p_age"])
    assert s["test_rounding"]["p_volume"].lo > 0.0001
    assert not u["i"].overlaps(s["volume_rounding"]["i"])
    assert s["bias_rounding"].lo > 0 and f.check_thakur(key)["bias_rounding"].lo > 0
    assert f.dominance([f.read(f.JAVID, k, True) for k in f.OUTCOMES]) < 1


def test_test_uses_full_df_and_both_tails():
    # Independent quadrature of density proportional to (1-r²)^((df-2)/2).
    x, w = np.polynomial.legendre.leggauss(100)

    def tail(r):
        z = (x + 1) * (1 - r) / 2 + r
        return w @ ((1 - z * z) ** (495 / 2)) * (1 - r) / 2

    for r in (0.0, -0.12, 0.16, 0.01, 0.24):
        assert f.partial_p(r, 497) == pytest.approx(tail(abs(r)) / tail(0.0), abs=1e-12)
    assert f.partial_p(0.5, 1) == pytest.approx(2 / 3)
    with pytest.raises(ValueError):
        f.partial_p(0, 0)


def test_missing_correlation_and_rounded_scores():
    av = f.common_av()
    for r in (av.lo, av.hi):
        det = []
        for key in f.OUTCOMES:
            d = f.read(f.THAKUR, key)
            x, y = d["ay"], d["vy"]
            det.append(np.linalg.det([[1, r, x], [r, 1, y], [x, y, 1]]))
        assert min(det) == pytest.approx(0.0, abs=1e-14)
    for key in f.OUTCOMES:
        rows = f.score_rules(key)
        bound = rows["both"]["transfer"]["rmse"]
        for r in np.linspace(av.lo, av.hi, 41):
            value = f.score(f.read(f.THAKUR, key), rows["both"]["rule"], r)["rmse"]
            assert bound.contains(value)
        for name in ("print", "volume", "both"):
            assert (
                rows["constant"]["transfer_rounding"]["rmse"].hi
                < rows[name]["transfer_rounding"]["rmse"].lo
            )
        assert (
            rows["volume"]["development"]["rmse"]
            < rows["constant"]["development"]["rmse"]
        )


def test_reproduction_and_transcription():
    r = f.report()
    assert f.snapshot(r) == json.loads(f.OUT.read_text())
    assert r["thakur"]["max"]["bias_print"] + 24.32 == pytest.approx(63.326062)
    assert r["discussion_sensitivity"]["both_rounding"]["bv"].hi < 0.0315
    assert r["javid"]["avg"]["bias_print"] == pytest.approx(1.07356)
    assert r["scores"]["avg"]["constant"]["transfer"]["rmse"] == pytest.approx(
        math.sqrt((11.47 - 9.45) ** 2 + 0.999 * 2.55**2)
    )
