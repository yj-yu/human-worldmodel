"""Cross-check the fixed appearance comparison using direct interval sums."""

import csv
import io
import itertools
from collections import Counter

import pytest

from tools.evidence import appearance_transfer as tr


@pytest.fixture(scope="module")
def study():
    curves, paths = tr.inputs()
    return curves, paths, tr.evaluate(curves, paths)


def area(t, y):
    return sum((t[i] - t[i - 1]) * (y[i - 1] + y[i]) / 2 for i in range(1, len(t)))


def direct(t, obs, pred, rate):
    if rate:
        a, b = area(t, obs), area(t, pred)
        d = [abs(x / a - y / b) for x, y in zip(obs, pred, strict=True)]
        return area(t, d) / 2
    d = [abs(18.0182 * (x - obs[0]) - y) for x, y in zip(obs, pred, strict=True)]
    return area(t, d) / 120


def test_frozen_tables_and_group_readings(study):
    curves, paths, result = study
    for path, text in tr.artifacts(curves, paths, result):
        assert path.read_text(encoding="utf-8") == text
    assert Counter(c["study"] for c in curves.values()) == {"nichol": 2, "eelderink": 2}
    assert curves["high"]["n"] == curves["low"]["n"] == dict(glucose=45, rate=43)
    assert curves["normal"]["n"] == dict(glucose=10, rate=10)
    assert curves["obesity"]["n"] == dict(glucose=11, rate=11)
    assert curves["obesity"]["rate"]["figure"] == "A5"
    assert curves["obesity"]["rate"]["points"][1][2:4] == [285, 332]
    rows = 0
    for key, c in curves.items():
        times = (
            [0, 10, 20, 30, 40, 50, 60, 80, 100, 120]
            if c["study"] == "nichol"
            else [0, 15, 30, 45, 60, 75, 90, 120]
        )
        for measure in ("rate", "glucose"):
            s = c[measure]
            assert [p[0] for p in s["points"]] == times
            (y0, v0), (y1, v1) = s["y_axis"]
            for t, x, top, bottom, mid, lo, hi in s["points"]:
                assert top <= bottom
                center = v0 + ((top + bottom) / 2 - y0) * (v1 - v0) / (y1 - y0)
                if t == 0 and measure == "rate":
                    assert mid == 0 and abs(center) < 0.01
                else:
                    assert 0 < lo <= mid <= hi
                    assert mid == pytest.approx(center, abs=5.1e-7)
                    assert abs(mid - (lo + hi) / 2) <= 1.05e-6
                rows += 1
            assert result[measure][key]["times"] == times
    assert rows == 72


def test_direct_recurrence_and_all_extreme_readings(study):
    curves, paths, result = study
    for measure in ("rate", "glucose"):
        for group in curves:
            row = result[measure][group]
            times = row["times"]
            predicted = {k: [v[measure][t] for t in times] for k, v in paths.items() if measure in v}
            raw = [p[4] for p in curves[group][measure]["points"]]
            rate = measure == "rate"
            assert row["raw"] == raw
            assert len(predicted) == (8 if rate else 5)
            assert row["peaks"]["observed"] == times[raw.index(max(raw))]
            for model, y in predicted.items():
                assert row["peaks"][model] == times[y.index(max(y))]
                assert row["errors"][model] == pytest.approx(direct(times, raw, y, rate), abs=1e-12)
            # Check the conservative enclosure even for shared-baseline
            # effects, irregular sampling, and simultaneous movement of bins.
            left, right = row["bounds"]
            assert left - 1e-12 <= row["delta"] <= right + 1e-12
            for obs in itertools.product(*zip(row["low"], row["high"], strict=True)):
                diff = direct(times, obs, predicted["joint"], rate) - direct(
                    times, obs, predicted["glucose"], rate
                )
                assert left - 1e-12 <= diff <= right + 1e-12
                if rate:
                    mass = area(times, obs)
                    for y, w, (lo, hi) in zip(obs, row["weights"], row["intervals"], strict=True):
                        assert lo - 1e-14 <= y * w / mass <= hi + 1e-14
            if rate:
                assert sum(row["values"]) == pytest.approx(1)
                assert tr.shares([x * 1000 for x in raw], row["weights"]) == pytest.approx(row["values"])
            else:
                assert row["values"][0] == 0
                assert row["intervals"][0] == (0, 0)


def test_failure_and_rivals_are_visible(study):
    _, _, result = study
    rates, plasma = result["rate"], result["glucose"]
    assert [rates[k]["peaks"]["observed"] for k in ("normal", "obesity", "low", "high")] == [20, 30, 45, 45]
    assert rates["normal"]["bounds"][1] < 0 < rates["obesity"]["bounds"][0]
    assert rates["nichol"]["bounds"][0] < 0 < rates["nichol"]["delta"] < rates["nichol"]["bounds"][1]
    assert rates["eelderink"]["bounds"][1] < 0
    assert rates["overall"]["delta"] == pytest.approx(-0.02652, abs=5e-6)
    assert rates["overall"]["bounds"][1] < 0
    e = rates["overall"]["errors"]
    assert min(e, key=e.get) == "flat"
    assert e["joint"] < e["glucose"] < e["erlang"]
    for s, arms in tr.GROUPS.items():
        assert plasma[s]["bounds"][1] < 0
        for scores in result.values():
            assert scores[s]["delta"] == pytest.approx(sum(scores[k]["delta"] for k in arms) / 2)
    e = plasma["overall"]["errors"]
    assert min(e, key=e.get) == "pooled_joint"
    assert plasma["overall"]["delta"] == pytest.approx(-3.95008, abs=5e-6)


def test_reject_incomplete_or_incompatible_curves():
    for times in (
        [0, 10, 30, 60, 120],
        [0, 35, 40, 45, 60, 120],
        [1, 10, 20, 30, 60, 120],
        [0, 10, 20, 30, 60, 119],
        [0, 10, 20, 20, 60, 120],
    ):
        with pytest.raises(ValueError):
            tr.weights(times)
    for rates in ([0, 0], [1, -0.1], [0, float("inf")]):
        with pytest.raises(ValueError):
            tr.shares(rates, [1, 1])
    with pytest.raises(ValueError):
        tr.share_bounds([0, 2], [0, 1], [1, 1])


def test_public_downloads_preserve_units_and_missing_predictions(study):
    files = tr.tables(*study)
    rows = list(csv.DictReader(io.StringIO(files["appearance-samples.csv"])))
    scores = list(csv.DictReader(io.StringIO(files["appearance-scores.csv"])))
    assert len(rows) == 36 * 13 and len(scores) == 7 * 13
    assert len({(s["group"], s["outcome"], s["model"], s["minute"]) for s in rows}) == len(rows)
    for row in rows:
        assert None not in row and all(row.values())
        rate = row["outcome"] == "rate"
        source = "µmol/min" if row["study"] == "nichol" else "mg/kg/min"
        assert row["observed_unit"] == (source if rate else "mmol/L")
        assert row["scored_unit"] == ("share" if rate else "delta_mg/dL")
        assert row["model_unit"] == ("g/min" if rate else "delta_mg/dL")
        if not rate:
            assert row["model"] not in ("erlang", "empirical", "fixed")
        assert float(row["observed_lo"]) <= float(row["observed"]) <= float(row["observed_hi"])
    for row in scores:
        assert bool(row["joint_minus_glucose"]) == (row["model"] == "joint")
        assert bool(row["observed_peak_min"]) == bool(row["group_n"])
