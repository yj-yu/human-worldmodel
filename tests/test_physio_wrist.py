"""Synthetic selective ZIP reads and wrist recording boundaries."""

import gzip
import io
import zipfile
import zlib

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import physio_wrist as source
from tools.evidence import physio_wrist_data as prep


def archive(key="e4/record"):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_LZMA) as z:
        for stream in source.STREAMS:
            z.writestr(f"{key}/{stream}.csv", f"csv {stream}")
        z.writestr("e4/demo.pkl", "unused")
        z.writestr("other/TEMP.csv", "non-wrist")
        z.writestr("other/e4/EDA.csv", "non-wrist")
        z.writestr("../../../outside.txt", "never extract")
        z.writestr(
            "pad.bin", b"x" * (source.TAIL + 30), compress_type=zipfile.ZIP_STORED
        )
    return out.getvalue()


def test_range_boundaries_and_omitted_channels(tmp_path, monkeypatch):
    data = archive()
    events = []

    def fetch(file, total, first, end):
        events.append((first, end))
        assert (file, total) == (123, len(data))
        return data[first:end]

    monkeypatch.setattr(source, "fetch", fetch)
    meta = 123, len(data), source.sha(data[-source.TAIL :])
    expected = [{k: f"csv {k}".encode() for k in source.STREAMS}]
    assert list(source.read_file(tmp_path, meta, True)) == expected
    assert list(source.read_file(tmp_path, meta)) == expected
    assert len(events) == 2
    assert events[1][0] == 0 and events[1][1] < 2048
    assert len(list(tmp_path.iterdir())) == 4
    with pytest.raises(ValueError, match="ZIP directory"):
        list(source.read_file(tmp_path, (123, len(data), "0" * 64)))
    source.cache_path(tmp_path, 123, 0, "TEMP").write_bytes(gzip.compress(b"csv TEST"))
    with pytest.raises(ValueError, match="wrist bytes"):
        list(source.read_file(tmp_path, meta))
    assert zlib.crc32(b"csv TEST") != zlib.crc32(b"csv TEMP")


def test_reader_checks_archive_spans_and_channels(tmp_path):
    f = source.Spans(100, b"abc")
    f.seek(-2, 2)
    assert f.read() == b"bc"
    f.seek(0)
    with pytest.raises(OSError, match="unavailable"):
        f.read(1)
    with pytest.raises(OSError):
        f.seek(-1)
    with pytest.raises(ValueError):
        source.fetch(123, 100, -1, 25)
    with pytest.raises(ValueError):
        source.fetch(123, 100, 5, 106)
    with (
        zipfile.ZipFile(io.BytesIO(archive("other/sub"))) as z,
        pytest.raises(ValueError, match="Incomplete"),
    ):
        source.entries(z)
    with pytest.raises(ValueError, match="workers"):
        source.manifest(tmp_path, jobs=4)


def test_recording_ids_never_bridge_sessions():
    from collections import Counter

    counts = Counter()

    def stream(minutes):
        return {
            k: (f"0\n{hz}\n" + (str(v) + "\n") * (hz * minutes * 60)).encode()
            for k, hz, v in (("HR", 1, 79), ("TEMP", 4, 30), ("EDA", 4, 0))
        }

    assert prep.recording(0, 0, stream(45), counts) is None
    assert prep.recording(0, 1, stream(45), counts) is None
    assert counts["recordings_too_short"] == 2
    e = stream(75)
    assert prep.recording(0, 2, {**e, "HR": b"0\n1\n"}, counts) is None
    assert counts["recordings_with_unusable_channel"] == counts["HR_no_values"] == 1
    out = prep.recording(0, 3, e, counts)
    assert out.score_mask(3).tolist() == [True] and not out.score_mask(6).any()
    assert out.session.tolist() == [3]
    assert not out.logs.any() and np.isnan(out.state[:, :, 0]).all()
    assert out.state[0, 14].tolist()[1:] == [79, 30, 0]
