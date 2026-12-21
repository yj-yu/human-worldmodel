"""Small generated records exercise clock alignment without any study file."""

from __future__ import annotations

import io
from collections import Counter
from datetime import datetime

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import glucdict_data as d


def test_channel_selection_ignores_identifiers_and_other_sensors():
    text = b"\xef\xbb\xbf1,9,4,8,1\n21,1000,66.000\r\n19,2,0\n21,2000,67.000"
    assert list(d.src.measured(io.BytesIO(text), "Watch")) == [
        b"21,1000,66.000\n",
        b"21,2000,67.000\n",
    ]
    glucose = (
        b"Index,Timestamp (YYYY-MM-DDThh:mm:ss),Glucose Value (mg/dL),Time,ID\n"
        b"1,2026-12-03T10:31:00,111,8888,abc\n"
        b"2,2026-12-03T10:36:00,Low,8889,xyz\n"
    )
    out = list(d.src.measured(io.BytesIO(glucose), "Glucose"))
    assert out == [b"2026-12-03T10:31:00,111\n", b"2026-12-03T10:36:00,Low\n"]
    with pytest.raises(ValueError):
        list(d.src.measured(io.BytesIO(text), "Phone"))
    with pytest.raises(ValueError):
        d.src.verified_layout([])


def test_ties_are_not_extra_evidence_and_invalid_readings_are_missing(tmp_path):
    file = tmp_path / "glucose.txt"
    file.write_text(
        "2024-04-01T08:05:00,102\n2024-04-01T08:05:00,103\n"
        "2024-04-01T08:10:00,80\n2024-04-01T08:10:00,80\n"
        "2024-04-01T08:11:00,Low\n2024-04-01T08:15:00,401\n"
    )
    c = Counter()
    _, x = d.glucose(file, c)
    np.testing.assert_equal(x, [80])
    assert c["glucose_conflicts"] == 1 and c["glucose_extra_rows"] == 2
    assert c["glucose_invalid"] == 2
    f = tmp_path / "watch.txt"
    f.write_text(
        "".join(f"21,{i * 1000},68.000\n" for i in range(90)) * 2 + "21,0,50.000\n"
    )
    watch = d.pulse([f], c)
    assert not d.slots(watch, "utc", "watch", c)
    assert c["pulse_conflicts"] == 1 and c["pulse_unique"] == 89
    with f.open("a") as fp:
        fp.write("21,90000,92.0\n")
    bins = d.slots(d.pulse([f], Counter()), "utc", "watch", c)
    assert bins[0] == [(0, 68.0)]


def test_ambiguous_hour_splits_local_clock_and_never_carries_a_session_state():
    def slot(value):
        return (datetime.fromisoformat(value) - d.EPOCH) // d.FIVE

    repeated = slot("2021-10-31T01:20")
    assert d.local_slot(repeated, "glucose") is None
    assert d.local_slot(repeated - 24, "watch") is None
    assert d.local_slot(repeated - 36, "watch") is None
    start = slot("2021-10-30T21:00")
    clocks = start + np.arange(108)
    y = 100 + np.sin(np.arange(len(clocks)))
    cgm = clocks * 300, y
    t = np.arange(start - 36, start + 108 - 24)
    pulse = (
        (t[:, None] * d.MILLIS + 1000 * np.arange(90)).ravel(),
        np.full(len(t) * 90, 76.0),
    )
    counts = Counter()
    segments = d.segments(2, cgm, pulse, "local", counts)
    assert len(segments) == 2 and counts["glucose_ambiguous"] == 12
    assert counts["watch_ambiguous"] == 24 * 90
    assert all(a.person == 2 for a in segments)
    assert segments[0].end + 12 == segments[1].start
    assert all(np.isfinite(a.series).all() for a in segments)
    assert all((d.s.eligible(a, False) >= 24).all() for a in segments)
    with pytest.raises(ValueError):
        d.segments(2, cgm, pulse, "unknown", counts)


def test_bin_ending_boundary_belongs_to_next_bin_without_backward_fill():
    pairs = np.array([299, 300, 305, 327, 900]), np.array([110, 120, 160, 117, 106])
    assert d.slots(pairs, "utc", "glucose", Counter())[0] == [
        (0, 110),
        (1, 120),
        (3, 106),
    ]
    assert not d.slots((np.array([1]), np.array([65])), "utc", "watch", Counter())
