"""Verify reference timing and paired-slope exclusion on small fabricated data."""

from __future__ import annotations

import json
from dataclasses import replace

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import rhythm_transfer as tx


def fake():
    t = []
    for i in range(11):
        for j, r in enumerate(tx.data.RATIOS):
            baseline = tx.data.Signals(21.0 + i, 20.0 + i, 10.0 + i, 97.0 + i)
            guided = tx.data.Signals(
                (100 + i) / (r * 2.0),
                23.0 + i - 2 * np.log(r / 2),
                11.7 + 0.4 * i,
                92.0 + i,
            )
            t.append(tx.data.Trial(i, r, j + 1, 100.0 + i, baseline, baseline, guided))
    return tx.fit.batch(t)


def test_both_endpoints_excluded_in_successive_folds():
    d = fake()
    u, t = tx.paired(d, True)
    assert len(t) == 55
    train, test = tx.split(d, u, t, 3, [3.0])
    assert test.sum() == 1 and train.sum() == 30
    assert not (d.person[t[train]] == 3).any()
    assert not np.isin(3.0, d.ratio[np.r_[t[train], u[train]]])
    first = tx.slope(d, u, t, train)
    altered = d.outcome.copy()
    altered[(d.person == 3) | (d.ratio == 3), 1] *= 1.2
    new = tx.slope(replace(d, outcome=altered), u, t, train)
    np.testing.assert_array_equal(first, new)
    assert first[4] == first[1] - first[0]


def test_requires_an_earlier_reference_and_never_reads_target_as_input():
    d = fake()
    u, t = tx.paired(d)
    assert len(t) == 44
    swap = d.order.copy()
    swap[1] = 7
    with pytest.raises(ValueError, match="not earlier"):
        tx.paired(replace(d, order=swap))
    pos = t[0]
    pred = tx.predictions(d, u, t, d.baseline)[0]["transfer"]
    other = d.outcome.copy()
    other[pos, 1:3] *= 1.4
    other[pos, 4] = other[pos, 1] / other[pos, 0]
    changed = tx.predictions(replace(d, outcome=other), u, t, d.baseline)[0]["transfer"]
    np.testing.assert_array_equal(pred[0], changed[0])
    assert not np.array_equal(pred, changed)
    np.testing.assert_allclose(pred[:, 0] * pred[:, 4], pred[:, 1])


def test_assignment_resampling_uses_no_self_donors():
    x = np.ones((10, 3))
    factors = np.arange(1.0, 11.0)
    result = tx.exchange(x, factors, factors[:, None] * x)
    assert result["discarded"] == 0
    assert result["own"] == 0
    assert result["swap"]["change"] == pytest.approx(-11 / 3)
    assert result["swap"]["improved"] == 10
    # Independently remove all repeated copies of the recipient.
    samples = np.random.default_rng(72319).integers(0, 10, size=(10000, 10))
    diffs = -np.abs(samples[:, :, None] - samples[:, None, :]).astype(float)
    diffs[diffs == 0] = np.nan
    boot = np.nanmean(diffs, axis=2).mean(axis=1)
    np.testing.assert_allclose(result["swap"]["ci"], np.percentile(boot, [2.5, 97.5]))


def test_predefined_transfer_counts_and_bounds():
    report = json.loads(tx.OUT.read_text())
    base = report["reference"]["all"]
    assert base["errors"]["q"]["trials"] == 56
    change = base["errors"]["q"]["changes"]["transfer-command"]
    assert change["change"] == pytest.approx(-0.15705941)
    assert change["ci"][0] < 0 < change["ci"][1]
    assert base["exchange"]["h"]["trials"] == 52
    assert report["successive"]["all"]["q"]["trials"] == 70
    assert report["successive"]["decrease"] is None
    assert "S01_" not in str(report)
    assert report["protocol"] == tx.PROTOCOL and report["source"] == tx.data.EXPECTED
