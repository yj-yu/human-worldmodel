"""Outcome and stress checks, distinct from the forecast-side tests."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_reference_score as s


def test_freeze_and_error_report(tmp_path):
    changed = tmp_path / "fit.json"
    changed.write_bytes(s.f.OUT.read_bytes() + b" ")
    with pytest.raises(ValueError, match="archive"):
        s.locked(changed)
    book = s.locked()
    targets = s.targets()
    result = s.evaluate(targets)
    assert result == json.loads(s.OUT.read_bytes())
    assert result["reading"]["learned"]["pass"] == 40
    assert result["reading"]["half"]["pass"] == 51
    assert result["jiang_reread"]["max"] < 0.056
    for j, key in enumerate(s.STARTS):
        score = result["starts"][key]
        assert score["decision"] == {"learned": j < 2, "half": j < 2}
    main = result["starts"][s.STARTS[0]]
    pool = main["pooled"]["all"]
    assert (
        pool["scaled"]["mae"]
        < pool["half"]["mae"]
        < pool["learned"]["mae"]
        < pool["fixed"]["mae"]
    )
    assert pool["half"]["factor"] < pool["learned"]["factor"] < pool["scaled"]["factor"]
    for case, n, wins in (("chen", 9, 9), ("jiang", 8, 3)):
        x = book["cases"][case]
        score = main["cases"][case]
        time, y = np.array(targets[case]).T
        assert score["hours"] == score["target_hours"] == time[time > 2].tolist()
        assert score["n"] == n
        assert not (
            score["zeros"] or score["unmatched_reference"] or score["unmatched_test"]
        )
        a, b = [np.asarray(x["predictions"][k]) - y for k in ("learned", "fixed")]
        assert sum((abs(a) < abs(b)) & (time > 2)) == wins
        np.testing.assert_allclose(
            a[time > 2], score["residual"]["learned"], atol=2.0e-10
        )
        assert np.mean(abs(a[time > 2])) / max(y) == pytest.approx(
            score["all"]["learned"]["normalized"]
        )
    with pytest.raises(ValueError, match="Study"):
        s.evaluate({"chen": targets["chen"]})
    next(q for q in targets["chen"] if q[0] == 1)[1] += 1
    with pytest.raises(AssertionError):
        s.evaluate(targets)


def test_sampling_rules_and_zero_sensitivity():
    grid = np.array([2, 3, 3.05, 10, 12, 15, 24])
    draws = np.array(
        [[2, 20], [3.04, 12], [2.96, 13], [10, 0], [12.061, 7], [15.15, 4], [24, 1]]
    )
    match, missed, extra = s.match(grid, draws)
    assert match.tolist() == [[1, 2], [2, 1], [3, 3], [5, 5], [6, 6]]
    assert missed == [12] and extra == [12.061]
    fits = {k: np.array([1, 13, 12, 4, 1, 4, 1]) for k in s.METHODS}
    out = s.measure(grid, draws, fits)
    assert out["peak"] == 20 and out["n"] == 4
    assert out["all"]["learned"]["mae"] == 0
    assert out["mae_with_zeros"]["learned"] == 0.8
    for bad in (draws[:-1], draws * -1, np.vstack([draws, draws[1]])):
        with pytest.raises(ValueError):
            s.measure(grid, bad, fits)
    for bad in ([], [1, np.inf], [1, np.nan], [1, 25], [1, 1], [2, 1], [0, 1]):
        with pytest.raises(ValueError):
            s.match(bad, draws)
    with pytest.raises(ValueError):
        s.measure(grid, draws, {"fixed": fits["fixed"]})


def test_reference_adjustment_excludes_early_inputs_and_physical_path():
    data = s.locked()
    row = data["cases"]["chen"]
    w = data["training"]["weight"]
    ratio = np.where(np.asarray(row["hours"]) > 2, 1.03, 1.0)
    p = s.predict(row, w, s.STARTS[0], 1.03)
    for k, gamma in zip(s.METHODS, [w, 0.5, 0, 1, 1, 1, 0], strict=True):
        np.testing.assert_allclose(
            p[k], row["predictions"][k] * ratio**gamma, rtol=1.0e-8
        )
    for choice, mult in [("bad", 1), (s.STARTS[0], 0)]:
        with pytest.raises(ValueError):
            s.predict(row, w, choice, mult)
