"""Pinned reader, sensor clocks, aggregate transfer checks and frozen selector."""

import io
import json
from dataclasses import replace

import numpy as np
import pytest

from tools.evidence import optical_archive as archive
from tools.evidence import optical_dalia as dalia


def test_archive_digest_precedes_any_record_interpretation_and_rejects_other_layouts():
    with pytest.raises(ValueError, match="digest"):
        next(archive.checked(io.BytesIO(b"other")))
    with pytest.raises(ValueError, match="Unexpected keys"):
        archive.record({3: b"rpeaks"})
    with pytest.raises(ValueError, match="layout"):
        archive.fields(b"X")
    with pytest.raises(ValueError, match="boundary"):
        archive.fields(b"Sno quotes\n")
    # A global is an opaque token. Only the fixed prefix is scanned.
    sample = b"carray\narray\nS'bytes\\x00\\n'\nL4096L\n" + b"(" * 401
    assert archive.fields(sample + b"trailing bytes") == {1: b"bytes\x00\n", 2: 4096}


def tiny():
    t = np.arange(16 * 64) / 64
    x = np.sin(2 * np.pi * t * 1.5)
    return archive.Record(
        np.zeros((512, 3)), x, np.full(5, 90.0), np.zeros(64), np.arange(0, 11200, 700)
    )


def test_common_prefix_midpoint_and_truncated_record_accounting():
    r = tiny()
    r.activity[[16, 24, 32, 40, 48]] = [2, 1, 8, 0, 4]
    s, c = dalia.prepare(2, r)
    assert s.peaks.optical.tolist() == [90] * 5
    assert s.activity.tolist() == [
        "stairs",
        "sitting",
        "working",
        "transition",
        "cycling",
    ]
    assert c["mismatched_records"] == 0
    x = replace(
        r, label=np.r_[r.label, 42], optical=r.optical[:-1], activity=r.activity[:32]
    )
    z, c = dalia.prepare(2, x)
    assert (
        c["mismatched_records"],
        c["excess_label"],
        c["excess_optical"],
        c["excess_motion"],
    ) == (1, 2, 0, 1)
    assert z.activity.tolist() == ["stairs", "sitting", "unknown", "unknown"]
    assert np.all(z.y == 90)
    x = replace(r, label=np.array([np.nan, 0, 90, 99, 72]), activity=np.full(64, 8.2))
    z, c = dalia.prepare(8, x)
    assert c["used"] == 3 and c["missing_reference"] == 2
    assert z.activity.tolist() == ["unknown"] * 3


def test_published_labels_are_used_verbatim_and_peak_check_is_independent():
    r = tiny()
    r = replace(r, rpeaks=np.repeat(r.rpeaks, 2))
    duplicates, error = dalia.clock(r)
    assert duplicates == 16 and error.tolist() == [30] * 5
    s, _ = dalia.prepare(3, r)
    assert s.y.tolist() == [90] * 5
    assert (
        dalia.evaluate([(i, r) for i in range(1, 16)])["methods"]["optical"]["mae"] == 0
    )
    with pytest.raises(ValueError, match="Duplicate"):
        dalia.evaluate([(1, r), (1, r)])
    with pytest.raises(ValueError, match="15 unique"):
        dalia.evaluate([(5, r)])


def test_report_is_linked_to_the_frozen_exercise_fit_and_includes_all_activities():
    result = json.loads(dalia.OUTPUT.read_text())
    assert result["fit_commit"] == dalia.FREEZE
    assert result["fit_sha256"] == dalia.DIGEST
    assert result["data_zip_sha256"] == archive.SHA
    assert result["people"] == result["records"] == 15
    assert result["selection"]["used"] == result["selection"]["windows"] == 64697
    assert result["clock_check"]["pairs"] == result["windows"]
    assert result["clock_check"]["duplicates"] == 4
    assert set(result["activities"]) == set(dalia.ACTIVITIES)
    assert sum(v["windows"] for v in result["activities"].values()) == result["windows"]
    assert result["activities"]["lunch"]["people"] == 14
    assert result["methods"]["learned"]["changed_n"] == 3261
    for name, c in result["contrasts"].items():
        left, right = name.split("_minus_")
        assert c["difference"] == pytest.approx(
            result["methods"][left]["mae"] - result["methods"][right]["mae"], abs=2e-10
        )
        assert c["interval"][0] < c["difference"] < c["interval"][1]
    assert result["contrasts"]["learned_minus_optical"]["interval"][0] > 0
    assert result["contrasts"]["discount_minus_optical"]["interval"][1] < 0
