"""Refitted short encoders must only see their assigned summary."""

from __future__ import annotations

from collections import Counter

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import state_history as h
from tools.evidence import state_review as check
from tools.evidence import state_train as train

s = h.s


def sample(i=0, n=330):
    data = np.random.default_rng(i).normal(size=(n, 2)) * [32.0, 18.0] + [100.0, 79.0]
    data[::17, 1] = np.nan
    start = 270 + i
    diary = s.d.logs(start, n, [], [], Counter())
    return s.replay.Session(i, start, data.astype("float32"), diary)


def issue(step=318, i=0):
    return s.Locations(np.array([i]), np.array([i]), np.array([step]))


def test_matched_summaries_agree_with_independent_closed_form_and_are_isolated():
    rows = [sample(), sample(1, 270)]
    rows[0].series[:92, 1] = np.nan
    rows[1].series[17:67] = np.nan
    rows[1].series[112] = [300, 180]
    idx = s.locations(rows, False)
    bank = h.window(rows, idx)
    errors = check.verify(rows, idx, bank.prefix)
    assert max(errors.values()) < 1e-10
    before = bank.prefix.initial("summary")
    assert np.all(before[idx.step == 24] == s.blank(1))
    bank.prefix.initial("summary")[:] = 0
    np.testing.assert_equal(before, bank.prefix.initial("summary"))
    x, state = bank.history("summary")
    full, last = s.history(rows, idx, True)
    same = full[idx.session[:, None], idx.step[:, None] + np.arange(-24, 0)]
    np.testing.assert_array_equal(x, same)
    np.testing.assert_array_equal(last, state)
    np.testing.assert_array_equal(s.future(rows, idx, state), s.future(rows, idx, last))
    for step in (23, 331):
        with pytest.raises(ValueError):
            h.window(rows, issue(step))
    with pytest.raises(ValueError):
        bank.history("unknown")
    with pytest.raises(ValueError):
        bank.history("summary", restore=4)


def test_only_the_two_recency_summaries_see_the_order_of_older_values():
    ss = sample()
    ss.series[:294, 0] = np.linspace(67, 156, 294)
    a = h.window([ss], issue())
    ss.series[:294, 0] = ss.series[293::-1, 0]
    b = h.window([ss], issue())
    for key in ("coverage", "mean", "spread"):
        np.testing.assert_allclose(
            a.prefix.initial(key), b.prefix.initial(key), rtol=0, atol=1e-10
        )
        np.testing.assert_array_equal(a.history(key)[0], b.history(key)[0])
    for key in ("weighted", "summary"):
        assert not np.allclose(a.history(key)[0], b.history(key)[0])
    ss.series[:294, 0] = 120.0
    c = h.window([ss], issue()).prefix
    np.testing.assert_allclose(a.prefix.initial("coverage"), c.initial("coverage"))
    assert not np.allclose(a.prefix.initial("mean"), c.initial("mean"))
    assert c.initial("mean")[0, 6] == pytest.approx(c.initial("spread")[0, 6])
    assert a.prefix.initial("spread")[0, 6] > a.prefix.initial("mean")[0, 6]


def test_neither_forced_outage_nor_available_history_include_hidden_samples():
    ss = sample()
    ss.series[306:318] = [150.0, 70.0]
    a = h.window([ss], issue())
    ss.series[306:] = [281.0, 177.0]
    b = h.window([ss], issue())
    for key in h.ARMS:
        for left, right in zip(
            a.history(key, restore=0), b.history(key, restore=0), strict=True
        ):
            np.testing.assert_array_equal(left, right)
        assert not np.array_equal(
            a.history(key, restore=1)[0], b.history(key, restore=1)[0]
        )
    assert np.all(a.readings[:, -1] == [150.0, 70.0])
    isolated = h.window([ss], issue())
    ss.series[318:] = np.nan
    changed = h.window([ss], issue())
    for key in h.ARMS:
        np.testing.assert_array_equal(isolated.history(key)[0], changed.history(key)[0])


def test_summary_fit_reuses_the_control_loss_and_mask_order():
    pytest.importorskip("torch")
    rows = [sample(j, 126 + j) for j in range(4)]
    base = train.t.Dataset(rows, s.WINDOW)
    for key in h.ARMS:
        fit = train.dataset(rows, key)
        assert fit.arm == base.arm and not fit.long
        assert fit.summary == base.summary
        for attr in ("weight", "targets", "keep"):
            np.testing.assert_array_equal(
                getattr(base, attr).numpy(), getattr(fit, attr).numpy()
            )
        for start, end in zip(
            fit.masks(np.random.default_rng(1)),
            base.masks(np.random.default_rng(1)),
            strict=True,
        ):
            np.testing.assert_equal(start.numpy(), end.numpy())
        assert fit.past.shape == base.past.shape
        np.testing.assert_array_equal(
            fit.past[:, :, :16].numpy(), base.past[:, :, :16].numpy()
        )
    with pytest.raises(ValueError, match="continuous"):
        train.t.Dataset(rows, s.STREAM, window_history=h.window)
