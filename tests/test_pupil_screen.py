"""Small synthetic checks for order-sensitive forecasts across display tasks."""

import json

import numpy as np
import pytest

from tools.evidence import pupil_screen as screen


def trials(who, missing=False):
    n = 18
    pupil = np.tile(np.arange(80), (n, 1)).astype(float)
    pupil[:, 1:] += 10 * who + np.arange(n)[:, None]
    if missing:
        pupil[5] = np.nan
    factors = np.array(
        [screen.encode(((1 + i % 3) * 10000, "red", 8)) for i in range(n)]
    )
    blocks = np.repeat([1, 2, 3], 6)
    return screen.Record(factors, blocks, pupil, np.zeros(n))


def test_matching_respects_breaks_and_preserves_labels_after_an_invalid_eye_measurement():
    r = trials(1)
    normal = screen.pairs(r, False)
    assert normal.target.shape == (10, 80)
    with pytest.raises(ValueError):
        normal.design("future")
    r.pupil[9] = np.nan
    triplets = screen.pairs(r, True)
    target = np.array([7, 8, 10, 13, 14, 15, 16])
    np.testing.assert_array_equal(triplets.target, r.pupil[target])
    np.testing.assert_array_equal(triplets.current, r.factors[target])
    np.testing.assert_array_equal(triplets.previous, r.factors[target - 1])
    np.testing.assert_array_equal(triplets.following, r.factors[target + 1])
    with pytest.raises(ValueError):
        screen.encode((0, "red", 8))
    assert len(screen.SLOTS) == 80 and screen.SLOTS[20] == 2000


def test_equal_people_and_future_columns_do_not_change_causal_model():
    a, b = trials(1), trials(3)
    a.pupil[8:11] = np.nan
    pair = [screen.pairs(r, True) for r in [a, b]]
    baseline = screen.fit(pair, "mean")
    assert np.allclose(
        baseline[0], (pair[0].target.mean(axis=0) + pair[1].target.mean(axis=0)) / 2
    )
    earlier = screen.fit(pair, "history")
    pair[1].following[:] = np.nan
    assert np.allclose(screen.fit(pair, "history"), earlier)
    without = screen.predict(pair[1], earlier, "history")
    pair[1].target[:] = np.nan
    np.testing.assert_array_equal(screen.predict(pair[1], earlier, "history"), without)


def test_screen_eligibility_and_report_contract():
    report = json.loads(screen.REPORT.read_text())
    assert report["signals_sha256"] == screen.SIGNALS
    assert report["rate_hz"] == 2000
    assert report["indices"] == list(screen.SLOTS)
    assert len(report["trials"]) == 4
    for source in screen.LAYOUTS:
        for target, available in [("one", 1934), ("four", 2582)]:
            assert report["inventory"][target]["available"] == available
            key = f"{source}_to_{target}"
            paired = report["trials"][key]
            assert paired["people"] == 6 and paired["trials"] == available - 36
            assert report["controls"][key]["trials"] < paired["trials"]
            assert "future" not in paired["all"]
            for method in ("current", "history"):
                assert paired["all"][method]["mse"] == pytest.approx(
                    sum(
                        paired[period][method]["mse"] * n
                        for period, n in [("early", 10), ("middle", 20), ("late", 49)]
                    )
                    / 79,
                    abs=1e-7,
                )
