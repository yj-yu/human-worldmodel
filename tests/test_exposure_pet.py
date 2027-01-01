"""Check data separation and the predeclared PET comparisons."""

import json
import math

import numpy as np
import pytest

from tools.evidence import exposure_pet as p
from tools.evidence import exposure_pet_verify as independent


def synthetic():
    # Deliberately unlike the source values. Both visits are held out together.
    rng = np.random.default_rng(738)
    pairs = rng.uniform(50, 200, size=(12, 2, 8))
    pairs[:, 0, 1] *= 2
    pairs[:, 1, 1] *= 0.8
    pairs[-1, 1, 3] = np.nan
    return pairs


def test_excluding_both_visits_and_never_conditioning_on_organs():
    raw = synthetic()
    a = p.crossfit(raw)
    changed = raw.copy()
    changed[3, 1, 1:] *= 1.5
    b = p.crossfit(changed)
    for method in p.METHODS:
        np.testing.assert_array_equal(a[method][3], b[method][3])
    changed[3, 1, 0] *= 1.25
    c = p.crossfit(changed)
    for method in p.BEFORE:
        np.testing.assert_array_equal(a[method][3], c[method][3])
    for method in p.GIVEN:
        np.testing.assert_allclose(a[method][3] * 1.25, c[method][3])
    assert a[p.REPLACE][2, 1] != b[p.REPLACE][2, 1]
    changed[3, 0, 1] *= 1.3
    d = p.crossfit(changed)
    assert d["second_mean"][3, 1] == a["second_mean"][3, 1]
    assert d[p.BUDGET][3, 1] != a[p.BUDGET][3, 1]


def test_integrated_tracer_budget_and_unobserved_tissue():
    raw = synthetic()
    out = p.crossfit(raw)
    for estimate in p.GIVEN:
        np.testing.assert_allclose(out[estimate][:, 0], raw[:, 1, 0])
    a = raw[:, 0, :]
    y = out[p.BUDGET]
    v = (p.WINDOW - p.FRACTION * a[:, 1]) / a[:, 0]
    np.testing.assert_allclose(a[:, 2:] / a[:, [0]], y[:, 2:] / y[:, [0]])
    np.testing.assert_allclose(y[:, 0] * v + p.FRACTION * y[:, 1], p.WINDOW)
    subset = raw.copy()
    subset[-1, 0, 3] = np.nan
    scores = p.score(subset)
    assert scores["paired_change"]["spleen"]["n"] == 11
    assert scores["pool_partition"]["tissues"]["n"] == 83
    with pytest.raises(ValueError):
        p.crossfit(raw, f=0.5)
    with pytest.raises(ValueError):
        p.crossfit(raw, W=0)
    with pytest.raises(ValueError):
        p.crossfit(raw[:1])
    with pytest.raises(ValueError):
        p.crossfit(raw * 0)


def test_independent_scalar_formulas_and_reordering():
    raw = synthetic()
    first = p.score(raw)
    samples = [
        [[float(v) if np.isfinite(v) else None for v in cells] for cells in row]
        for row in raw
    ]
    assert independent.verify(samples, first) == 204
    assert p.format_report(p.report(raw, {})) == p.format_report(
        p.report(raw[::-1], {})
    )
    for k in p.GIVEN:
        assert "blood" not in first[k]
    assert first[p.REPLACE]["kidney"] == first["same_partition"]["kidney"]
    assert first["pool_partition"]["liver"] == first[p.REPLACE]["liver"]


def test_archived_group_report_retains_failed_and_successful_methods():
    d = json.loads(p.OUT.read_text())
    assert d["archive"] == p.SHA and d["extraction"]["scans"] == 26
    assert not d["extraction"]["outside_rounding"]
    assert d["extraction"]["ratios"] == 180
    assert d["observed"]["blood"]["change_pct"] == pytest.approx(24.1, abs=0.02)
    assert d["observed"]["liver"]["change_pct"] == pytest.approx(-49.74, abs=0.02)
    assert d["observed"]["liver"]["decrease"] == 10
    assert d["observed"]["brain"]["n"] == 9
    assert d["observed"]["spleen"]["n"] == 10
    assert d["passes"] == {p.BUDGET: False, p.REPLACE: True}
    assert len(d["budgets"]) == 5 and all(v["minimum_v"] > 0 for v in d["budgets"])
    z = d["scores"]
    for method in z:
        assert z[method]["tissues"]["n"] == 69
        x = [math.log(z[method][r]["factor"]) for r in p.REGIONS[1:]]
        assert math.exp(sum(x) / 7) == pytest.approx(z[method]["tissues"]["factor"])
    assert z[p.REPLACE]["liver"]["correct"] == 10
    assert z["same_partition"]["liver"]["correct"] == 1
    assert z[p.BUDGET]["blood"]["factor"] > z["second_mean"]["blood"]["factor"]
    assert z["pool_partition"]["tissues"]["factor"] < z[p.REPLACE]["tissues"]["factor"]
    assert z["pool_partition"]["spleen"]["factor"] > z[p.REPLACE]["spleen"]["factor"]


def test_wrong_article_fails_before_parse(tmp_path):
    q = tmp_path / "other.pdf"
    q.write_bytes(b"Unrelated text")
    with pytest.raises(ValueError, match="supplement"):
        p.read_supplement(q)
    with pytest.raises(ValueError, match="supplement"):
        independent.read(q)
