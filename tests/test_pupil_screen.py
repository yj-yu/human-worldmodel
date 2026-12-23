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


def test_single_trial_predictors_use_only_their_declared_observations():
    from tools.evidence import pupil_forecast as fc

    a, b, held = [screen.pairs(trials(i), False) for i in [1, 2, 3]]
    baseline = screen.fit([a, b], "current")
    beta = {k: fc.fit([a, b], k) for k in fc.METHODS}
    predicted = {k: fc.predict(held, v, k) for k, v in beta.items()}
    mean = screen.predict(held, baseline, "current")
    np.testing.assert_allclose(predicted["current"], mean[:, 20:])
    np.testing.assert_allclose(
        predicted["offset"], mean[:, 20:] + held.target[:, 10:11] - mean[:, 10:11]
    )
    np.testing.assert_allclose(
        predicted["hold"], np.repeat(held.target[:, 10:11], 60, axis=1)
    )
    held.target[:, 11:] = np.nan
    for kind in fc.METHODS:
        np.testing.assert_array_equal(
            fc.predict(held, beta[kind], kind), predicted[kind]
        )
    held.target[:, 4:10] = np.nan
    assert np.isnan(fc.predict(held, beta["four"], "four")).all()
    for kind in ("last", "alone", "hold", "offset", "current"):
        np.testing.assert_array_equal(
            fc.predict(held, beta[kind], kind), predicted[kind]
        )


def test_held_participant_never_used_even_across_display_tasks(monkeypatch):
    from tools.evidence import pupil_forecast as fc

    sources, targets = [
        [screen.pairs(trials(i + shift), False) for i in range(3)] for shift in (0, 1)
    ]
    fit = fc.fit
    included = []

    def audit(rows, kind):
        included.append({id(v) for v in rows})
        return fit(rows, kind)

    monkeypatch.setattr(fc, "fit", audit)
    outcome = fc.evaluate(sources, targets)
    assert outcome["people"] == 3
    assert included == [
        {id(v) for j, v in enumerate(sources) if j != test}
        for test in range(3)
        for _ in fc.METHODS
    ]
    with pytest.raises(ValueError):
        fc.evaluate(sources, targets[:2])


def test_pupil_browser_trajectories_reference_the_proper_holdout():
    from tools.evidence import pupil_export as e

    source = e.OUTPUT.read_text()
    assert source.startswith(e.HEADER) and source.endswith(e.END)
    models = json.loads(source.removeprefix(e.HEADER).removesuffix(e.END))
    forecasts = json.loads(e.fc.REPORT.read_text())
    assert forecasts["signals"] == screen.SIGNALS
    assert models["levels"] == screen.LEVELS
    assert models["rate"] == 20
    for name in screen.LAYOUTS:
        panel = forecasts["all"][f"{name}_to_{name}"]
        table = models[name]
        assert table["trials"] == panel["trials"] and table["people"] == 6
        assert np.shape(table["current"]) == (11, 80)
        assert np.shape(table["last"]) == (12, 60)
        for k, v in table["mae"].items():
            assert v == pytest.approx(panel["all"][k]["mae"], abs=0.000051)
        assert panel["all"]["last_minus_current"]["mae"] < 0
        assert panel["all"]["last_minus_offset"]["mae"] > 0
