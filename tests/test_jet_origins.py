"""Verify the source-to-cup calculation against an independent path."""

from __future__ import annotations

import shutil

import pytest

from tools.evidence import jet_origins

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="Node runs the browser equations")


def test_marks_do_not_change_physical_outputs():
    rows = jet_origins.examples()
    stats = jet_origins.summary(rows)
    assert stats["exchange_pairs"] == 48
    assert stats["share_drop_pp"] == pytest.approx([0.7143106365, 6.173551501, 20.55251137])
    short = stats["regular_clock_examples"]
    assert [row["part"] for row in short] == ["all"] * 4 + ["first", "last"]
    assert all(row["low"] <= row["marked"] <= row["high"] <= row["mg"] for row in rows)
    assert short[4]["marked"] > short[5]["marked"]
    assert short[3]["mg"] == short[4]["mg"] == short[5]["mg"]


def test_shortened_partition_matches_all_packet_boundaries():
    pytest.importorskip("scipy.optimize")
    rows = jet_origins.examples(True)
    assert all("proof" not in r for r in jet_origins.summary(rows)["regular_clock_examples"])
    assert max(jet_origins.verify(rows).values()) < 2e-7


def test_arrivals_crossing_a_partial_withdrawal():
    # The first half of this pulse loses 60% of its contents. The second
    # half arrives in full. The target takes 40% of both contributions.
    assert jet_origins.retention(7, 11, [(9, 0.6), (14, 0.4)]) == pytest.approx(0.28)
    assert jet_origins.retention(-2, 2, [(4, 1)]) == pytest.approx(0.5)
    assert jet_origins.retention(3, 7, [(20, 1), (25, 1)]) == 0
