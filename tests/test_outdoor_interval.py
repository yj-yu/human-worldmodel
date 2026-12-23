"""Checks for hour inclusion, sealed targets and paired interval losses."""

import csv
import io
import json
import math
import zipfile
from datetime import datetime
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import outdoor_interval as result
from tools.evidence import room_air_data as air


def synthetic_beijing(values):
    file = io.BytesIO()
    with zipfile.ZipFile(file, "w") as z:
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["year", "month", "day", "hour", "station", "PM2.5", "PM10"])
        for n, (fine, coarse) in enumerate(values):
            w.writerow([2016, 2, 29, 12, n, fine, coarse])
        z.writestr("stations/test.csv", buf.getvalue())
    return file.getvalue()


def test_station_aggregation_and_rejections():
    raw = synthetic_beijing(
        [(1, 1)] * 5 + [(5, 9)] * 5 + [("NA", 1), (4, ""), (-1, 4), ("inf", 1), (3, 2)]
    )
    table, counts = result.beijing_hours(raw)
    assert counts["source_rows"] == 15
    assert counts["pm25_above_pm10_excluded"] == 1
    assert counts["missing"] == counts["invalid"] == 2
    assert table[datetime(2016, 2, 29, 12)] == air.StationHour(3, 10, 2)
    assert not result.beijing_hours(synthetic_beijing([(1, 1)] * 9))[0]
    # A real rounding tie. Preserve the same mean as the archived simulator.
    assert air.summarize(
        [58, 26.9, 25, 96, 54, 29, 16, 100, 25, 132, 27, 87]
    ) == air.StationHour(56.33, 12, 36.76)
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        z.writestr(result.MEMBER, raw)
    with pytest.raises(ValueError, match="SHA-256"):
        result.verified_beijing(out)
    with pytest.raises(ValueError, match="outside"):
        result.download(Path.cwd())


def example(start, n):
    return {
        start + i * air.HOUR: air.StationHour(10 + i, 25 if i % 7 else 21, 3 + i % 2)
        for i in range(n)
    }


def test_lags_cross_midnight_but_not_years_or_gaps():
    start = datetime(2018, 12, 31, 20)
    hours = example(start, 10)
    del hours[datetime(2019, 1, 1, 1)]
    rows = result.triples(hours, 25)
    np.testing.assert_array_equal(rows.year, [2018, 2018, 2019, 2019])
    np.testing.assert_array_equal(rows.mean, [11, 12, 17, 18])
    np.testing.assert_array_equal(rows.delta, [1] * 4)
    np.testing.assert_array_equal(rows.target, [12, 13, 18, 19])
    np.testing.assert_array_equal(rows.complete, [False, True, False, False])
    train, cal, test = result.split(rows)
    assert train.day.size == cal.day.size == 2 and not test.day.size
    midnight = result.triples(example(datetime(2019, 1, 6, 22), 4), 25)
    assert midnight.day[0] % 7 == 0
    np.testing.assert_array_equal(midnight.day, [midnight.day[0]] * 2)
    with pytest.raises(ValueError, match="consecutive"):
        result.triples(example(start, 2), 25)


def test_prediction_never_reads_next_mean_or_next_site_set():
    start = datetime(2020, 5, 5)
    original = example(start, 3)
    changed = {**original, start + 2 * air.HOUR: air.StationHour(300, 20, 200)}
    x, y = (result.triples(t, 25) for t in (original, changed))
    assert x.target[0] != y.target[0]
    for method in result.METHODS:
        np.testing.assert_array_equal(x.features(method), y.features(method))
        model = result.Model(method, np.ones(x.features(method).shape[1]) * 0.15, 2)
        np.testing.assert_array_equal(model.interval(x), model.interval(y))
    similar = {**original, start + air.HOUR: air.StationHour(11, 25, 8)}
    z = result.triples(similar, 25)
    np.testing.assert_array_equal(z.features("history"), x.features("history"))
    assert not np.array_equal(z.features("spread"), x.features("spread"))


def test_calibration_uses_ceiling_order_statistic_and_truncates_lower_bound():
    sample = result.triples(example(datetime(2019, 1, 1), 10), 25)
    sample.target[:] = sample.mean + [1, 4, 3, 7, 5, 6, 9, 8]
    # The eighth smallest of eight. The interpolated 80th percentile differs.
    fixed = result.fit(sample, sample, "fixed")
    assert fixed.multiplier == 9
    sample.mean[:] = 1
    lo, hi = fixed.interval(sample)
    assert np.all(lo == 0) and np.all(hi == 10)
    np.testing.assert_allclose(
        result.score(np.full(4, 2.0), np.full(4, 5.0), np.array([1.0, 2.0, 5.0, 7.0])),
        [13, 3, 3, 23],
    )
    tiny = sample.select(slice(0, 3))
    with pytest.raises(ValueError, match="Too few"):
        result.fit(tiny, tiny, "fixed")


def test_paired_bootstrap_preserves_target_hours_and_block_alignment():
    sample = result.triples(example(datetime(2019, 1, 1), 6), 25)
    sample.day[:] = [5, 6, 6, 7]
    delta = np.array([-3.0, 2.0, 4.0, 9.0])
    report = result.paired(sample, delta, 7, 92, 300)
    assert report["blocks"] == 2
    assert report["interval"] == [1.0, 9.0]
    assert result.paired(sample, delta, 28, 92, 300)["interval"] == [3.0, 3.0]
    assert report == result.paired(sample, delta, 7, 92, 300)


def test_report_reconciles_with_predeclared_splits_and_miss_counts():
    r = json.loads(result.OUTPUT.read_text())
    assert r["training"]["n"] == 2311 and r["calibration"]["n"] == 957
    for name, total in (("seoul", 1237), ("beijing", 30579)):
        study = r[name]
        assert study["n"] == sum(y["n"] for y in study["years"].values()) == total
        assert study["weekly"]["draws"] == study["longer"]["draws"] == 10000
        for item in [study, *study["years"].values(), study["all_sites"]]:
            a, b = (item["methods"][k] for k in ("history", "spread"))
            assert math.isclose(
                b["score"] - a["score"], item["difference"], abs_tol=2e-10
            )
            for info in item["methods"].values():
                exact = 1 - (info["below"] + info["above"]) / item["n"]
                assert math.isclose(info["coverage"], exact, abs_tol=1e-10)
                assert info["score"] >= info["width"] > 0
        assert (
            study["weekly"]["interval"][0]
            < study["difference"]
            < study["weekly"]["interval"][1]
        )
    assert r["seoul"]["weekly"]["interval"][1] > 0
    assert r["beijing"]["weekly"]["interval"][1] < 0
    assert r["beijing"]["methods"]["spread"]["coverage"] < 0.5
