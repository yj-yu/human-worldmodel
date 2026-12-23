"""Sensor timing, subject holdout, weighted training and paired comparisons."""

import json

import numpy as np
import pytest

from tools.evidence import optical_data as data
from tools.evidence import optical_fit as study
from tools.evidence import optical_model as model


def test_reference_is_half_open_and_respects_offset_edges():
    r = data.RATE
    beats = np.array([0, 1, 2, 3, 5, 7, 8, 9, 10, 12, 13]) * r
    y, ok = data.references(12 * r, beats)
    np.testing.assert_allclose(y, [60 * 5 / 7, 60 * 5 / 7, 60 * 4 / 5])
    assert ok.all()
    earlier, ok = data.references(12 * r, beats, -1)
    assert ok.tolist() == [False, True, True]
    assert np.isnan(earlier[0])
    later, ok = data.references(12 * r, beats, 1)
    assert ok.tolist() == [True, True, False]
    np.testing.assert_allclose(earlier[1:], later[:-1])
    few, _ = data.references(8 * r, beats[:2])
    assert np.isnan(few[0])


def test_mask_padding_missing_reference_and_window_local_block_means():
    x = np.arange(14 * 64 + 1, dtype=float)
    a = data.windows(x, 64)
    assert a.shape == (4, 256, 1)
    assert a[0, 0, 0] == 0.5
    assert a[-1, -1, 0] == 894.5
    x[8 * 64 :] = np.nan
    b = data.windows(x, 64)
    np.testing.assert_array_equal(a[0], b[0])
    use, c = data.valid(b, np.array([72, 72, 72, 72]))
    assert use.tolist() == [True, False, False, False]
    assert c["missing_sensor"] == 3
    a = a.copy()
    a[1] = 6
    use, c = data.valid(a, np.array([0, 70, np.nan, 52]))
    assert c["constant_optical"] == 1 and c["missing_reference"] == 2
    assert use.tolist() == [False, False, False, True]
    with pytest.raises(ValueError):
        model.extract(b)


def test_motion_discount_ties_and_band_edges():
    p = np.zeros((3, 171))
    a = np.zeros_like(p)
    p[:, 10] = 1
    p[0, 55] = 0.5
    a[0, 10] = 1
    p[1, 0] = 1
    p[2, :] = 0
    p[2, -1] = 1
    z = model.candidates(p, a)
    assert z.optical.tolist() == [50, 40, 210]
    assert z.discount.tolist() == [95, 40, 210]
    np.testing.assert_allclose(z.features[0], [0.5, 1, 0, 45 / 170, 45 / 170, 2 / 3, 1])
    assert z.features[1, -1] == 0
    # Peak separations up to and including five do not activate the selector.
    m = model.Selector([0] * 7, [1] * 7, 1, [0] * 7, 60)
    q = model.Peaks(np.array([50, 50]), np.array([55, 56]), np.zeros((2, 7)))
    assert m.predict(q)["learned"].tolist() == [50, 56]


def test_optics_are_invariant_to_motion_rotation_and_window_order():
    t = np.arange(256) / 32
    pulse = np.sin(2 * np.pi * t * 1.25)
    motion = np.cos(2 * np.pi * t * 2.5)
    x = np.column_stack((0.85 * pulse + motion, motion, 3 * t + 2, 0.2 * motion))
    y = x.copy()
    y[:, 1:] = x[:, [2, 3, 1]]
    y[:, 0] = x[:, 0] * -2 + 3 * t + 2
    z = model.extract(np.stack([x, y]))
    assert z.optical.tolist() == [150, 150]
    assert z.discount.tolist() == [75, 75]
    np.testing.assert_allclose(z.features[0], z.features[1], atol=1e-12)
    np.testing.assert_allclose(
        z.features[:1], model.extract(x[None]).features, atol=1e-12
    )
    x[:, 1:] = 42.1
    solo = model.extract(x[None])
    assert solo.features[0, -1] == 0 and solo.optical[0] == solo.discount[0]


def toy():
    counts = [4, 7, 11, 3]
    record = np.repeat(np.arange(len(counts)), counts)
    person = np.array([1, 1, 2, 3])[record]
    n = len(record)
    peaks = model.Peaks(
        np.full(n, 120), np.full(n, 80), np.random.default_rng(22).normal(size=(n, 7))
    )
    return model.Series(np.where(person == 1, 120, 80), person, record, record, peaks)


def test_equal_person_weights_and_no_label_leakage_across_subject_folds():
    s = toy()
    w = model.weights(s.subject, s.record)
    np.testing.assert_allclose(
        np.bincount(s.record, weights=w), [1 / 6, 1 / 6, 1 / 3, 1 / 3]
    )
    a = model.holdout(s)
    means = study.person_means(s, np.abs(a["optical"] - s.y))
    np.testing.assert_allclose(means, [0, 40, 40])
    # Converting every held-out reference into an outlier cannot change
    # any estimate in that person's held-out sessions.
    mask = s.subject == 1
    s.y[mask] = 260
    b = model.holdout(s)
    for method in model.METHODS:
        np.testing.assert_array_equal(a[method][mask], b[method][mask])
    assert np.all(b["learned"][mask] == 80)
    assert np.all(a["constant"][mask] == 80)


def test_paired_internal_summary_and_reconstruction():
    r = json.loads(study.OUTPUT.read_text())
    fit = json.loads(study.FIT.read_text())
    assert r["manifest_sha256"] == data.SHA
    assert fit["features"] == list(model.FEATURES)
    assert (fit["fit_windows"], r["beats"], r["ignored_notes"]) == (1872, 11388, 1)
    assert len(model.Selector(**fit["selector"]).coefficient) == 7
    assert set(r["shifts"]) == {"0", "-1", "1"}
    for d in r["shifts"].values():
        assert (d["people"], d["records"]) == (8, 19)
        assert sum(z["windows"] for z in d["activities"].values()) == d["windows"]
        a = d["methods"]
        for name, contrast in d["contrasts"].items():
            i, j = name.split("_minus_")
            assert contrast["difference"] == pytest.approx(
                a[i]["mae"] - a[j]["mae"], abs=2e-10
            )
            assert (
                contrast["interval"][0]
                < contrast["difference"]
                < contrast["interval"][1]
            )
    m = r["shifts"]["0"]
    assert m["windows"] == 3320
    assert m["methods"]["learned"]["changed_n"] == 667
    assert m["methods"]["constant"]["mae"] < m["methods"]["optical"]["mae"]
    assert m["contrasts"]["learned_minus_optical"]["interval"][1] > 0
