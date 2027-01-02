# SPDX-License-Identifier: MIT
"""The observation boundary must be testable on arbitrary synthetic streams."""

import tarfile
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

import features
import records as r

HEADER = b"Time,Parameter,Value\n"


def test_cut():
    x = b"00:00,RecordID,999\n00:00,Age,52\n00:00,Gender,0\n00:00,ICUType,3\n00:00,Glucose,120\n00:00,Height,-1\n"
    seen = b"23:59,Glucose,101\n23:59,Glucose,103\n23:59,K,-1\n"
    unknown = b"24:00,Glucose,not-a-value\n31:05,Unknown,not-a-value\n"
    old = features.encode(r.readings(BytesIO(HEADER + x + seen)))
    for block in (
        unknown,
        b"24:00,Glucose,400\n47:59,Glucose,340\n48:00,Glucose,150\n",
        b"",
    ):
        new = features.encode(r.readings(BytesIO(HEADER + block + x + seen)))
        for a, b in zip(old, new, strict=True):
            np.testing.assert_array_equal(a, b)
    day = features.History(old[0][None, :], old[1][None, :, :])
    assert day.get("Age")[0] == 52 and np.isnan(day.get("Height")[0])
    assert day.get("Glucose")[0] == 102 and day.get("Glucose", "count")[0] == 2
    assert (
        day.get("Glucose", "change")[0] == -18
        and day.get("Glucose", "lag")[0] == 1 / 60
    )
    assert day.get("K", "count")[0] == 0 and np.isnan(day.get("K")[0])
    assert day.labs().shape == (1, 8)
    assert np.isfinite(day.labs()).sum() == 1
    assert not np.isin(999, day.matrix())
    future = b"23:59,Glucose,invalid\n24:00,K,3\n24:00,K,4\n48:00,K,2\n48:01,K,8\n"
    assert r.readings(BytesIO(HEADER + future), later=True) == {
        "K": [(1440, 3.5), (2880, 2.0)]
    }
    with np.testing.assert_raises(ValueError):
        features.encode({"Glucose": [(1440, 80.0)]})


def test_archive():
    a, b = r.b_split(np.arange(31))
    assert r.b_split(np.arange(30, -1, -1)) == (a, b)
    assert len(a) == 15 and len(b) == 16 and a.isdisjoint(b)
    with np.testing.assert_raises(ValueError):
        r.b_split([1, 2, 1])
    with np.testing.assert_raises(ValueError):
        r.source(Path(__file__).parent, "a")
    with TemporaryDirectory() as d:
        with np.testing.assert_raises(ValueError):
            r.source(d, "../other")
        for name in ("set-a/../input.txt", "set-b/777.txt", "../../set-a/123.txt"):
            item = tarfile.TarInfo(name)
            item.size = 100
            with np.testing.assert_raises(ValueError):
                next(r.members([item], "a"))
        valid = tarfile.TarInfo("set-a/777.txt")
        valid.size = 20
        stream = r.members([valid, valid], "a")
        assert next(stream) == (777, valid)
        with np.testing.assert_raises(ValueError):
            next(stream)
