"""Generated border lists and visits only. External annotations stay local."""

import numpy as np
import pytest

from tools.evidence import ejection_clock_fit as f
from tools.evidence import ejection_clock_model as m
from tools.evidence import ejection_clock_source as s


def sample(tag, delta, *, n=14, gap=0, artifact=False):
    out = [",".join(s.HEADER)]
    for i in range(n):
        t = i * 410 + gap
        for channel, label, v in [
            ("heartbeat", "start", t),
            ("heartbeat", "end", t + 410),
            (tag, delta[0], t + delta[1]),
        ]:
            out.append(f"{i},{channel},{label},{v + 300},{v}")
        if artifact and i == 7:
            out.append(f"{i},Artefact,Artefact,{t + 390},{t + 90}")
    return "\n".join(out).encode()


def test_align_by_window_and_keep_the_clocks_separate():
    a = s.beats(sample("ECG", ("Q-wave_onset", 130)), "ecg", 500)
    b = s.beats(sample("ICG", ("B-point", 178), gap=1, artifact=True), "icg", 500)
    x = s.annotate(a, b)
    assert (x.ecg, x.icg, x.paired, len(x.qb)) == (14, 14, 14, 13)
    assert x.hr == pytest.approx(60000 / 820)
    assert x.median() == 98
    assert x.median("qr") == pytest.approx(27)
    assert x.median("rb") == pytest.approx(71)
    assert x.median("rb", skip=12) is None
    far = s.beats(sample("ICG", ("B-point", 178), gap=51), "icg", 500)
    assert s.annotate(a, far).median() is None
    assert s.windows({("test", "x", "Task"): {1: x}}) == {}
    with pytest.raises(ValueError, match="landmark"):
        s.beats(sample("ECG", ("Unknown", 93)), "ecg", 500)


def test_r_recursion_uses_the_previous_interval():
    r = np.cumsum(
        [640, 640, 566, 660, 814, 770, 723, 1010, 590, 980, 735, 891, 870]
    ).astype(float)
    start = r - 0.35 * np.diff(r, prepend=0)
    beats = s.Beats(start, np.r_[start[1:], start[-1] + 878], r - 35)
    assert np.max(abs(s.estimate_r(beats) - r)) < 1e-8
    assert np.max(abs(s.estimate_r(beats, direct=True) - r)) > 50
    np.testing.assert_allclose(
        s.estimate_r(beats, 100) - r,
        100 * (-0.35 / 0.65) ** np.arange(len(r)),
        atol=1e-9,
    )


def synthetic():
    rng = np.random.default_rng(4471)
    early = rng.uniform(60, 135, (16, 2, 1))
    hr = rng.uniform(60, 110, (16, 2, 1))
    live = rng.uniform(60, 125, (16, 2, 2))
    y = 70 + 0.68 * early - 0.35 * live + rng.normal(0, 1, live.shape)
    return m.Challenge(hr.repeat(2, axis=2), early.repeat(2, axis=2), live, y)


def test_hold_out_both_days_and_all_targets():
    d = synthetic()
    p, coef = m.heldout(d)
    d.y[3] += 100
    alt, w = m.heldout(d)
    assert coef[3] == w[3]
    for k in p:
        np.testing.assert_array_equal(p[k][3], alt[k][3])
    assert abs(coef[4] - w[4]) > 1e-4
    d.early_ms[3] += 30
    recent, _ = m.heldout(d)
    for k in ("typical", "rate", "known", "stage"):
        np.testing.assert_array_equal(p[k][3], recent[k][3])
    np.testing.assert_allclose(recent["early"][3] - p["early"][3], 30 * coef[3])


def test_standardized_penalty_matches_augmented_least_squares():
    d = synthetic()
    x = d.predictors()
    a = np.stack([x[k] for k in m.FEATURES["early"]], axis=1)
    a[:, 0] = 1
    y = d.y.ravel()
    mean = a.mean(0)
    sd = a.std(0)
    sd[0] = 1
    z = (a - mean) / sd
    aug = np.vstack((z, np.sqrt(len(a) * m.LAMBDA) * np.eye(a.shape[1])))
    beta = np.linalg.lstsq(aug, np.r_[y - y.mean(), np.zeros(a.shape[1])], rcond=None)[
        0
    ]
    b, v = m.ridge(a, y)
    assert v[0] == 0
    np.testing.assert_allclose(b + a @ v, y.mean() + z @ beta)
    assert f.serial(m.compare(d, True)) == f.serial(m.compare(d, True))


def test_frozen_timing_model_contains_aggregates_only():
    r = f.frozen()
    assert f.serial(r) == f.FIT.read_text()
    assert r["training"] != s.GUA.doi
    for v in r["clocks"].values():
        assert v["people"] == 15 and v["targets"] == 60
        for name, coeff in v["models"].items():
            assert all(isinstance(x, float) and np.isfinite(x) for x in coeff.values())
            if name in m.FEATURES:
                assert set(coeff) == set(m.FEATURES[name]) | {"constant"}


def test_transfer_is_conditioned_only_on_early_time_and_two_rates():
    from tools.evidence.ejection_clock_study import transfer

    lab = {
        ("a", "tilt", "pause"): s.Window(60, 125),
        ("a", "tilt", "tiltup"): s.Window(82, 141),
        ("b", "tilt", "tiltup"): s.Window(74, 170),
        ("c", "tilt", "pause"): s.Window(90, 100),
        ("c", "tilt", "tiltlevel"): s.Window(89, 102),
    }
    y = transfer(lab, -0.2)
    assert y["tiltup"]["n"] == 1
    assert y["tiltup"]["meanEstimate"] == pytest.approx(-4.4)
    assert y["tiltup"]["transferred"] == pytest.approx(20.4)
    lab["a", "tilt", "tiltup"] = s.Window(82, 241)
    second = transfer(lab, -0.2)
    assert second["tiltup"]["meanEstimate"] == y["tiltup"]["meanEstimate"]
    assert second["tiltlevel"]["transferred"] == y["tiltlevel"]["transferred"]


def test_primary_intervals_cross_zero_and_the_tilt_sign_does_not_transfer():
    import hashlib
    import json

    from tools.evidence.ejection_clock_study import RESULT

    y = json.loads(RESULT.read_bytes())
    assert y["modelHash"] == hashlib.sha256(f.FIT.read_bytes()).hexdigest()
    for clock, v in y["clocks"].items():
        e = v["pooled"]["empkins"]
        assert e["n"] == 15
        assert not e["promising"]
        for other in ("carry", "known"):
            ci = e["versus"][other]["ci"]
            assert ci[0] < 0 < ci[1]
            assert e["scores"]["early"]["mae"] < e["scores"][other]["mae"]
        for split in v.values():
            g = split["guardian"]["tiltup"]
            assert g["meanEstimate"] < 0 < g["meanChange"]
            assert g["difference"]["better"] == 1
        assert clock in ("qb", "rb")
