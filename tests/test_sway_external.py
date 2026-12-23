"""Synthetic checks for the Delft replication. No external files are needed."""

import io
from zipfile import ZIP_DEFLATED, BadZipFile, ZipFile

import numpy as np
import pytest

from tools.evidence import sway_delft as source
from tools.evidence import sway_external as score
from tools.evidence import sway_transfer as transfer


def fake():
    # [anterior, vertical, right], at 100 Hz. The horizontal translations
    # have exact block means and each marker has a known left/right mate.
    offsets = np.array(
        [
            [70, 1000, 80],
            [70, 1000, -80],
            [-70, 1000, 80],
            [-70, 1000, -80],
            [0, 1500, 180],
            [0, 1500, -180],
            [100, 1800, 65],
            [100, 1800, -65],
            [-100, 1800, 65],
            [-100, 1800, -65],
        ],
        float,
    )
    t = np.arange(6003)[:, None, None]
    return offsets + t * np.array([0.001, 0, -0.002])


def trc(markers, dt=0.01):
    dst = io.BytesIO()
    dst.write(b"PathFileType\nDataRate\n")
    n = len(markers)
    dst.write(f"100\t100\t{n}\t10\tmm\n".encode())
    dst.write(("Frame#\tTime\t" + "\t\t\t".join(source.MARKERS[::-1]) + "\n").encode())
    dst.write(
        (
            "\t\t" + "\t".join(f"{k}{m + 1}" for m in range(10) for k in "XYZ") + "\n\n"
        ).encode()
    )
    frame = np.arange(n)
    np.savetxt(
        dst,
        np.column_stack([frame + 1, dt * frame, markers[:, ::-1].reshape(n, -1)]),
        fmt="%.6f",
        delimiter="\t",
    )
    return dst.getvalue()


def test_sources_rotate_with_the_room_and_stop_before_incomplete_blocks():
    raw = fake()
    q = source.coordinates(trc(raw))
    np.testing.assert_allclose(raw, q, atol=1e-10)
    series = source.convert(q)
    assert series.shape == (1200, 6)
    expected = np.column_stack(
        [0.005 * np.arange(1200) + 0.002, -0.01 * np.arange(1200) - 0.004]
    )
    np.testing.assert_allclose(series, np.tile(expected, (1, 3)), atol=1e-9)
    for sign in [1, -1]:
        c, s = np.cos(0.617), np.sin(0.617)
        rotation = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]) @ np.diag([1, 1, sign])
        rotated = raw @ rotation + [489, 102, 557]
        shifted = source.convert(rotated)
        np.testing.assert_allclose(shifted - shifted[0], series - series[0], atol=1e-9)
    with pytest.raises(source.Invalid, match="timing"):
        source.coordinates(trc(raw, 0.012))


def test_sensor_gaps_exclude_the_same_origins_from_every_estimator():
    raw = fake()
    raw[1012, 3, 0] = np.nan
    raw[3001, 7] = 0
    series = source.convert(raw)
    assert np.flatnonzero(np.isnan(series).any(axis=1)).tolist() == [202, 600]
    keep = source.origins(series)
    assert keep[0] == 34 and keep[-1] == 1194
    assert set(range(34, 1195)) - set(keep) == set(range(197, 237)) | set(
        range(595, 635)
    )
    raw[101:] += [31, 0, -92]
    moved = source.convert(raw)
    np.testing.assert_array_equal(moved[:20], series[:20])
    raw[:51, 4] = 0
    with pytest.raises(source.Invalid, match="incomplete calibration"):
        source.convert(raw)
    for m, reference, label in [(4, 5, "shoulder span"), (0, 2, "pelvis depth")]:
        raw = fake()
        count = 1 if m == 4 else 2
        raw[:100, m : m + count] = raw[:100, reference : reference + count]
        with pytest.raises(source.Invalid, match=label):
            source.convert(raw)


def test_deposited_and_replicated_predictors_match_without_the_future():
    rng = np.random.default_rng(42412861)
    y = rng.normal(size=(1200, 6))
    at = transfer.ORIGINS
    for delay in score.DELAYS:
        weights = {
            k: rng.normal(size=(len(a) * len(b), 2))
            for k, (a, b) in transfer.MODELS.items()
        }
        p = score.predict(y, at, weights, delay)
        reference = transfer.forecast(y[None], delay, weights)
        for k, values in reference.items():
            np.testing.assert_allclose(p[k], values[0], atol=1e-10)
        before = y.copy()
        before[at[0] - delay + 1 :] = np.nan
        one = score.predict(before, at[:1], weights, delay)
        for k, val in one.items():
            np.testing.assert_allclose(val, p[k][:1], atol=1e-10)
        with pytest.raises(ValueError, match="origin"):
            score.predict(y, np.array([31 + delay]), weights, delay)


def test_counts_and_uncertainty_are_grouped_by_person():
    def trial(n, joint, dense):
        row = np.zeros(len(score.METHODS))
        row[score.METHODS.index("joint")] = joint**2 * n
        row[score.METHODS.index("dense_head")] = dense**2 * n
        return n, row

    people = [[trial(20, 3, 1), trial(30, 1, 1)], [trial(1000, 1, 2)], [trial(5, 1, 1)]]
    result = score.compare(people)
    d = result["joint_minus_dense_head"]
    assert d["mean_mm"] == pytest.approx((np.sqrt(4.2) - 2) / 3, abs=1e-6)
    assert d["ties"] == 1 and d["people_improved"] == 1
    assert d["two_sided_sign_p"] == 1
    assert score.two_sided_sign(-np.ones(13)) == 1 / 4096
    assert score.two_sided_sign(np.zeros(9)) == 1


def test_partial_download_rejects_bad_bytes_without_unpacking_paths(
    tmp_path, monkeypatch
):
    buf = io.BytesIO()
    raw = b"synthetic only" * 2000
    with ZipFile(buf, "w", compression=ZIP_DEFLATED) as z:
        z.writestr("unused", b"irrelevant")
        z.writestr("a/trial.trc", raw)
    contents = buf.getvalue()
    with ZipFile(buf) as z:
        first = z.getinfo("a/trial.trc").header_offset
        stop = z.start_dir
    monkeypatch.setattr(source, "SIZE", len(contents))
    monkeypatch.setattr(source, "TAIL", len(contents) - stop)
    r = source.Record("a/trial.trc", "fake", "V", first, stop)
    chunk = contents[first:stop]
    tail = contents[stop:]
    assert source.extract(tmp_path, tail, r, chunk) == raw
    with pytest.raises(BadZipFile):
        source.extract(tmp_path, tail, r, b"bad!" + chunk[4:])
    assert not list(tmp_path.iterdir())
    with pytest.raises(ValueError, match="directory"):
        source.records(tail)
