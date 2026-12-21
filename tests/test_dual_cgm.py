"""Leakage, estimands and sensor-switch algebra on invented meals."""

from __future__ import annotations

import shutil
from collections import Counter
from dataclasses import replace

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import dual_cgm as m
from tools.evidence import dual_cgm_data as d


def panel():
    rng = np.random.default_rng(293)
    start = np.broadcast_to([40_000, 330_000], (9, 4, 2)).copy()
    start += np.arange(4)[None, :, None] * 60_000
    x = rng.normal(28, 15, (9, 4, 2, 8))
    y = 4 + 0.6 * x + rng.normal(0, 9, x.shape)
    start[1, 2:, 1] = -1
    y[1, 2:] = np.nan
    start[0, 1, 0] = -1
    x[0, 1] = np.nan
    return d.Panel(x, y, start)


def test_select_levels_subtract_each_own_baseline_and_do_not_repair_bad_clocks():
    base = d.RECIPES[0]

    def day(start, offset):
        return [
            d.Reading(
                (start + t) * 60,
                (100 + t, 150 + 2 * t + offset),
                "breakfast" if t == 0 else "",
                base if t == 0 else (),
                100 if t == 0 else 0,
            )
            for t in range(-180, 121)
        ]

    one = day(200, 0)
    first = one + day(1700, 10)
    counts = Counter()
    y, marks = d.aggregate(first, counts)
    assert counts["usable"] == 2
    assert marks[0].tolist() == [180 * 60, 1680 * 60]
    np.testing.assert_array_equal(y[0, 0, 0, 0], d.MINUTES + 10)
    np.testing.assert_array_equal(y[0, 0, 1, 1], 2 * (d.MINUTES + 10))
    np.testing.assert_array_equal(y[1, 0, 0, 0], d.MINUTES + 25)
    assert np.isnan(y[:, 1:]).all()
    for idx, changes, reason in [
        (180, {"consumed": 1}, "notExplicit100"),
        (0, {"meal": "snack"}, "overlap"),
        (300, {"meal": "snack"}, "overlap"),
        (156, {"values": (99, np.nan)}, "missingSignal"),
        (154, {"time": first[153].time}, "irregularGrid"),
    ]:
        entries = first.copy()
        entries[idx] = replace(entries[idx], **changes)
        counts = Counter()
        y, marks = d.aggregate(entries, counts)
        assert counts[reason] == 1
        assert marks[0, 0] == -1 and np.isnan(y[:, 0, 0]).all()
        assert marks[0, 1] >= 0 and np.isfinite(y[:, 0, 1]).all()
    y, marks = d.aggregate(first[1:], Counter())
    assert marks[0, 0] == -1
    y, marks = d.aggregate(first + day(3200, 0), Counter())
    assert (marks == -1).all()


def test_label_isolation_and_first_meal_reference():
    a = panel()
    i = 3
    r = m.evaluate(a)
    other = replace(a, later=1.3 * a.later + 33)
    changed = m.evaluate(other)
    for k in r.forecasts:
        np.testing.assert_array_equal(r.forecasts[k], changed.forecasts[k])
    mean, donor = m.prior(a.first, i, [0, 1])
    np.testing.assert_allclose(
        mean[:, 0], np.nanmean(np.delete(a.first, i, axis=0)[:, :2], axis=(0, 2))
    )
    modified = a.first.copy()
    modified[i] += 1e4
    for x, y in zip(m.prior(modified, i, [0, 1]), (mean, donor), strict=True):
        np.testing.assert_array_equal(x, y)
    # Reordering other subjects and swapping the names of both sensors cannot change the score.
    rev = replace(a, first=m.switched(a.first), later=m.switched(a.later))
    for method in m.METHODS:
        np.testing.assert_allclose(
            m.person_errors(r, method), m.person_errors(m.evaluate(rev), method)
        )
    np.testing.assert_allclose(
        m.gap(r), m.gap(m.evaluate(a.subset(slice(None, None, -1))))[::-1]
    )
    with pytest.raises(ValueError):
        m.forecast(a.first, 0, 1)
    with pytest.raises(ValueError):
        m.forecast(a.first[:5], 2, 1)
    a.starts[2, 1, 1] = a.starts[2, 1, 0] + 720 * 60 - 1
    assert not a.pairs()[2, 0]
    a.starts[2, 1, 1] += 1
    assert a.pairs()[2, 0]


def test_equal_participants_and_switched_direction_summaries():
    owners = np.array([3, 1, 1, 1])
    np.testing.assert_allclose(
        m.per_person(owners, np.array([9.0, 5.0, 2.0, 2.0])), [3, 9]
    )
    r = m.evaluate(panel())
    table = m.scores(r)
    for task in table.values():
        for row in task.values():
            cells = row["direction"]
            assert row["switched"] == pytest.approx((cells["DL"] + cells["LD"]) / 2)
            assert row["same"] == pytest.approx((cells["DD"] + cells["LL"]) / 2)
        for method in ("averaged", "mean", "zero"):
            assert task[method]["switched"] == pytest.approx(task[method]["same"])
    score = m.primary(r)
    assert score["people"] == 9 and score["pairs"] == 24
    assert score["change"] == pytest.approx(score["shrink"] - score["mean"])
    np.testing.assert_allclose(m.primary(r)["limits"], score["limits"])
    assert "omitted" in m.primary(r.keep(r.owner < 4))


def test_device_error_identities_have_sign_and_zero_regions():
    p = np.array([[3.0, 3.0, 3.0, 1.0], [0.0, 0.0, 0.0, 1.0]])
    y = np.array([[5.0, 2.0, 1.0, 4.0], [4.0, 1.0, 2.0, 0.0]])
    overlap, product = m.overlap(p, y)
    np.testing.assert_allclose(overlap, [0, 1, -1, 0])
    np.testing.assert_allclose(product, [3, 3, -3, 0])
    r = m.evaluate(panel())
    for name in m.METHODS:
        check = m.diagnostic(r, name)
        assert check["switchCost"] == pytest.approx(
            m.person_errors(r, name).mean() - m.person_errors(r, name, False).mean()
        )
        assert check["switchCost"] == pytest.approx(
            check["positive"] - check["negativeMagnitude"]
        )
    assert m.diagnostic(r, "shrink")["switchMse"] == pytest.approx(
        m.ALPHA * m.diagnostic(r, "copy")["switchMse"]
    )


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
def test_browser_retention_matches_frozen_slope():
    pytest.importorskip("scipy")
    from tools.evidence import dual_cgm_study as s

    assert s.check_javascript(m.evaluate(panel())) == 48


def test_release_is_an_aggregate_with_a_rebuildable_figure():
    import json
    from pathlib import Path
    from xml.etree import ElementTree

    from tools.evidence import dual_cgm_plot as plot

    folder = Path(m.__file__).parent
    result = json.loads((folder / "dual_cgm_results.json").read_text())
    assert result["archive"] == d.SHA
    assert result["weight"] == pytest.approx(m.ALPHA)
    assert result["forecastChecks"] == 4 * result["primary"]["pairs"]
    assert result["primary"]["people"] == 32
    assert (
        result["primary"]["pairs"]
        == sum(result["eligibility"]["pairsByAlternative"])
        == 90
    )
    assert not {"history", "predictions", "targets", "sourceIds"}.intersection(result)
    for metric, entry in result["scores"].items():
        assert set(entry) == set(m.METHODS)
        for name, row in entry.items():
            assert sum(row["direction"].values()) / 2 == pytest.approx(
                row["switched"] + row["same"]
            )
            if name in ("copy", "shrink"):
                assert row["switchedVsMean"]["change"] == pytest.approx(
                    row["switched"] - entry["mean"]["switched"], abs=2e-8
                )
        assert (
            entry["copy"]["switchedVsMean"]["change"]
            * (1 if metric == "contrast" else -1)
            > 0
        )
    effect = result["primary"]
    assert effect["limits"][0] < 0 < effect["limits"][1]
    assert (
        effect["change"]
        == result["scores"]["contrast"]["shrink"]["switchedVsMean"]["change"]
    )
    raw = plot.render(result)
    assert raw == plot.PLOT.read_text()
    assert len(ElementTree.fromstring(raw)) >= 3
