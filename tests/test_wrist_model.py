"""Unit checks on synthetic clocks, meals, policies and recurrent forecasts."""

import gzip
import hashlib
from collections import Counter

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import wrist_data as d
from tools.evidence import wrist_download as files
from tools.evidence import wrist_model as m


def synthetic(n=3, steps=48):
    rng = np.random.default_rng(12)
    batches = []
    for i in range(n):
        state = d.decode(rng.normal(0, 0.35, (steps, 4)))
        x = np.zeros((steps, 6), dtype=np.float32)
        x[:, 4:] = 1
        x[15, :4] = [1, 1, 0.4, 0.2]
        batches.append(d.windows(i + 1, i, 0, state, x, training=True))
    return d.join(batches)


def test_distinct_sample_clocks_and_partial_bin_cutoff():
    counts = Counter()

    def block(origin, hz, s, n):
        return (str(origin) + "\n" + str(hz) + "\n" + (str(s) + "\n") * n).encode()

    assert d.exam_signal(block(210, 1, 85, 180), "HR", counts) == {0: 85, 1: 85}
    assert d.exam_signal(block(211, 1, 85, 180), "HR", counts) == {1: 85}
    assert d.exam_signal(block(210, 4, 0, 720), "EDA", counts) == {0: 0, 1: 0}
    assert d.exam_signal(block(210, 4, 14, 720), "TEMP", counts) == {}
    with pytest.raises(ValueError):
        d.exam_signal(block(210, 1, 25, 400), "TEMP", counts)
    assert counts["temperature_out_of_range"] == 720 and counts["pulse_short_bins"] == 1


def test_check_raw_byte_integrity_before_reading_gzip(tmp_path):
    raw = b"message"
    (tmp_path / "file.csv.gz").write_bytes(gzip.compress(raw))
    assert files.read(tmp_path, "", "file.csv", hashlib.sha256(raw).hexdigest()) == raw
    with pytest.raises(ValueError):
        files.read(tmp_path, "", "file.csv", "invalid")
    with pytest.raises(ValueError):
        files.read(tmp_path, "", "../unexpected", "")
    with pytest.raises(ValueError):
        files.outside(d.__file__)


def test_medians_include_tied_stamps_and_drop_bad_times():
    pytest.importorskip("pandas")
    text = (
        "datetime, temp\n"
        + ("2001-01-01 00:04:59.750,31\n" * 180)
        + ("2001-01-01 00:04:59.750,33\n" * 180)
        + "2001-01-01 00:05:00.000,35\ninvalid,40\n"
    )
    counts = Counter()
    assert list(d.duke_signal(text.encode(), "TEMP", counts).values()) == [32]
    assert counts["temp_time_missing"] == 1
    assert counts["temperature_short_bins"] == 1
    stamp = np.tile([1, 0], 100)
    assert d.medians(stamp, np.tile([70, 80], 100), 1, counts) == {0: 80, 1: 70}


def test_clock_alignment_and_missing_future_are_endpoint_specific():
    x = np.tile(d.CENTER, (17, 1))
    x[:, 0] = np.nan
    assert len(d.windows(1, 1, 0, x[:14])) == 0
    v = d.windows(1, 1, 1, x)
    assert len(v) == 1 and v.score_mask(3).all()
    assert not v.score_mask(6).any()
    assert not v.score_mask(3, glucose=True).any()
    assert not v.train_mask().any()
    v.state[:, 7, 3] = np.nan
    assert not v.score_mask(3).any()
    assert len(d.windows(1, 1, 1, x[:16])) == 0


def test_observation_flags_ages_and_unknown_log():
    data = synthetic()
    keep = m.visibility(len(data))
    history = d.normalize(data.state[:, :12])
    x = m.encode(history, data.logs, keep)
    assert not x[:, 12:, 4:8].any()
    assert not x[:, :, 12:].any()
    assert not x[:, :, 0].any()
    assert np.all(x[:, :, 8] == 1)
    assert np.all(x[:, 5, 5] == 1) and not x[:, 6:, 5].any()
    np.testing.assert_allclose(x[:, 11, 1], history[:, 5, 1], rtol=1e-6)
    assert np.all(x[:, 11, 9] == 0.5) and np.all(x[:, -1, 9] == 1)
    np.testing.assert_allclose(x[:, 12, 10], 1 / 12)
    with pytest.raises(ValueError):
        m.encode(d.normalize(data.state), data.logs, keep)
    y = m.encode(
        history, data.logs, m.visibility(len(data), glucose=True, gap=False, diary=True)
    )
    np.testing.assert_equal(y[:, :, 12:], data.logs)
    np.testing.assert_equal(x[:, 12:, 1], np.repeat(x[:, 5, 1, None], 12, axis=1))


def test_fixed_splits_training_control_and_physical_scaling():
    data = synthetic(n=15)
    held = [~m.training_pool(data.person, k) for k in range(5)]
    assert (np.sum(held, axis=0) == 1).all()
    for v in held:
        assert not set(data.person[v]) & set(data.person[~v])
    assert m.training_pool(data.person, 5).all()
    standard, control = [
        m.sampled_policy(600, np.random.default_rng(35), v) for v in (False, True)
    ]
    assert not control[:, :, 2:4].any()
    assert standard[:, :, 2:4].any()
    np.testing.assert_equal(standard[:, :, [0, 1, 4]], control[:, :, [0, 1, 4]])
    np.testing.assert_allclose(d.decode(d.normalize(data.state)), data.state, rtol=1e-6)
    np.testing.assert_allclose(
        d.decode(np.array([-100, 100, -200, -400])), [40, 220, 15, 0]
    )


def test_torch_agrees_and_hidden_measurements_cannot_leak(tmp_path):
    torch = pytest.importorskip("torch")
    v = synthetic(n=2)
    w = m.train(v, m.SEEDS[0], False, steps=3)
    model = m.network()
    model.load_state_dict({k: torch.tensor(r) for k, r in w["weights"].items()})
    x = m.encode(d.normalize(v.state[:, :12]), v.logs, m.visibility(len(v)))
    with torch.no_grad():
        control = model(torch.from_numpy(x)).numpy()
    np.testing.assert_allclose(control, m.predict_one(x, w), atol=4e-7, rtol=1e-6)
    fit = {"control": False, "members": [w]}
    a = m.predict(v, fit)[0]
    v.state[:, 12:] = d.HI
    v.state[:, :, 0] = d.LO[0]
    v.state[:, 6:12, 1] = d.HI[1]
    v.logs[:] = 1
    np.testing.assert_array_equal(m.predict(v, fit)[0], a)
    b = m.predict(v, fit, diary=True)[0]
    v.logs[:, 14] = 0
    c = m.predict(v, fit, diary=True)[0]
    np.testing.assert_array_equal(b[:, :2], c[:, :2])
    assert np.max(np.abs(b[:, 2:] - c[:, 2:])) > 1e-5
    d.save(tmp_path, "inputs", v)
    np.testing.assert_equal(d.load(tmp_path, "inputs").state, v.state)


def test_person_session_weighting_and_intervals():
    from tools.evidence import wrist_score as s

    x = np.array([1, 1, 1, 1, 2])
    j = np.array([1, 1, 1, 2, 3])
    y = np.array([1.0, 0.0, 2.0, 9.0, 0.0])
    np.testing.assert_allclose(s.average(x, j, y), [5, 0])
    assert "fixed_95" not in s.paired(np.zeros(4))
    assert s.paired(np.array([-1.0, 0.0, -1.0, 0.0, -1.0]))["better"] == 3
    assert s.paired(np.full(10, 2.0))["omit_one"] == [2.0, 2.0]


def test_synthetic_folds_meal_masks_and_held_eligibility(tmp_path):
    pytest.importorskip("torch")
    from tools.evidence import wrist_score as s

    data = synthetic(n=7)
    meta = {}
    # Shared synthetic weights make the control equal to masking.
    w = m.train(data, 1221, False, steps=2)
    for fold in range(6):
        for control in (True, False):
            fit = {
                "control": control,
                "members": [w],
                "protocol": d.PROTOCOL,
                "fold": fold,
            }
            m.save_fit(tmp_path, fold, control, fit)
            meta[m.label(fold, control)] = {"digest": m.digest(fit)}
    for cohort in ("duke", "exam"):
        v, b = s.predictions(data, tmp_path, meta, cohort, s.POLICIES)
        np.testing.assert_equal(v["masked"], v["refit"])
        r = s.one(data, data.score_mask(3), 3, v, b)
        assert r["origins"] == len(data)
        assert r["signals"][0] == "pulse" and r["sessions"] == 7
        assert r["contrasts"]["refit-masked"]["difference"] == 0
        assert np.isclose(r["observed"][0], data.state[:, 14, 1].mean(), rtol=1e-6)
        if cohort == "duke":
            v, b = s.predictions(data, tmp_path, meta, cohort, s.ACTIVE)
            r = s.one(data, data.score_mask(3, True), 3, v, b, True)
            assert r["signals"] == list(d.NAMES)
            assert r["contrasts"]["both-food"]["n"] == 7
    with pytest.raises(ValueError):
        m.load_fit(tmp_path, 2, True, {"no-skin-2": {"digest": "corrupt"}})


def test_resumable_download_preserves_complete_blocks_and_handles_short_reads(
    monkeypatch,
):
    from io import BytesIO

    record = []

    class Span(BytesIO):
        status = 206

    def source(req, timeout):
        record.append(req.get_header("Range"))
        n = len(record)
        result = Span([b"abcd", b"ef", b"efgh", b"i"][n - 1])
        result.headers = {
            "Content-Range": "bytes " + ["0-3", "4-7", "4-7", "8-8"][n - 1] + "/9"
        }
        return result

    monkeypatch.setattr(files, "urlopen", source)
    monkeypatch.setattr(files.time, "sleep", lambda n: None)
    assert files._download("https://example.invalid/a", chunk=4) == b"abcdefghi"
    assert record == ["bytes=0-3", "bytes=4-7", "bytes=4-7", "bytes=8-11"]


def test_rejects_duplicate_or_misreported_segment_and_stops_on_access_limits(
    monkeypatch,
):
    from io import BytesIO
    from urllib.error import HTTPError

    class Span(BytesIO):
        status = 206

        @property
        def headers(self):
            return {"Content-Range": "bytes 0-3/8"}

    url = "https://example.invalid/a"
    monkeypatch.setattr(files, "urlopen", lambda *args, **kw: Span(b"abcd"))
    with pytest.raises(ValueError, match="Unexpected byte range"):
        files._download(url, chunk=4)

    def refused(req, timeout):
        raise HTTPError(url, 429, "Back off", {}, None)

    monkeypatch.setattr(files, "urlopen", refused)
    monkeypatch.setattr(files.time, "sleep", lambda n: pytest.fail("must not retry"))
    with pytest.raises(HTTPError):
        files._download(url, chunk=4)
