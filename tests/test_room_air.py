"""Generated city means, hour alignment and a date and dwelling holdout."""

import io
import json
import math
import zipfile
from datetime import datetime

import numpy as np
import pytest

from tools.evidence import room_air_data as data
from tools.evidence import room_air_study as study


def stations(hours=48, districts=20):
    start = datetime(2022, 1, 1)
    header = "datetime,hour,region,PM25,PM10,Fine_PM,PM25_mean\n"
    rows = [
        f"{start + i * data.HOUR},{i % 24},{d},3,10,7,3"
        for i in range(hours)
        for d in range(districts)
    ]
    return (header + "\n".join(rows) + "\n").encode()


def test_city_columns_means_and_continuity():
    raw = stations()
    series, report = data.build_outdoor(raw)
    assert report["verified_city_means"] == 48
    assert report["derived_column_differs_from_pm25"] == 960
    assert series == {"2022-01-01": {"levels": [3.0] * 48, "stations": [20] * 48}}
    assert data.build_outdoor(stations(47))[0] == {}
    assert data.build_outdoor(stations(48, 19))[0] == {}
    assert not data.build_outdoor(raw.replace(b"3,10,7,3", b"3,2,-1,3", 1))[0]
    with pytest.raises(ValueError, match="district-hour"):
        data.build_outdoor(raw + raw.splitlines()[2])
    with pytest.raises(ValueError, match="city mean"):
        data.build_outdoor(raw.replace(b",7,3\n", b",7,2\n", 1))
    with pytest.raises(ValueError, match="reproduce"):
        data.build_outdoor(raw.replace(b",7,3\n", b",7,2\n"))


def test_digest_guards_the_source_and_archive_stays_outside_project():
    with pytest.raises(ValueError, match="outside"):
        data.download(data.ROOT, data.SEOUL)
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w") as z:
        z.writestr("example/final_data.csv", stations())
    with pytest.raises(ValueError, match="SHA-256"):
        data.verified(archive, data.SEOUL)


def test_packaged_means_and_coverage():
    report = json.loads(data.REPORT.read_text())
    assert report["pairs"] == 33
    assert report["source_rows"] == 128707
    assert report["source_timestamps"] == report["verified_city_means"] == 5878
    assert report["pm25_above_pm10_excluded"] == 522
    raw = data.ASSET.read_text()
    series = json.loads(raw.split("HomeOutdoor = ")[1].split(";")[0])
    assert list(series) == report["starts"]
    assert data.render(series) == raw
    for start, row in series.items():
        assert len(row["levels"]) == len(row["stations"]) == 48
        assert all(20 <= n <= 25 for n in row["stations"])
        assert all(math.isfinite(x) and x >= 0 for x in row["levels"])
        t = (datetime.fromisoformat(start) + data.DAY).date().isoformat()
        if t in series:
            assert series[t]["levels"][:24] == row["levels"][24:]
            assert series[t]["stations"][:24] == row["stations"][24:]


def test_hourly_means_join_on_their_own_clocks_without_next_outdoor():
    name = "Barkjohn_Corrected PM2.5"
    fixture = (
        "1-hour Average_Indoor ,,,,,,1-hour Average_Outdoor ,,,,\n"
        f"Date/Time,T,RH,Raw_PM2.5,{name},,Date/Time,T,RH,Raw_PM2.5,{name}\n"
        "6/30/2024 23:00,,,,2,,7/1/2024 1:00,,,,\n"
        "7/1/2024 0:00,,,,7,,7/1/2024 0:00,,,,5\n"
        "7/1/2024 1:00,,,,4,,6/30/2024 23:00,,,,9\n"
        "7/1/2024 2:00,,,,1,,7/1/2024 2:00,,,,8\n"
        "7/1/2024 4:00,,,,1,,7/1/2024 4:00,,,,9\n"
    )
    home = data.home_hours(fixture.encode())
    paired = study.pairs(home, study.TEST)
    assert paired.indoor.tolist() == [7]
    assert paired.outdoor.tolist() == [5]
    assert paired.future.tolist() == [4]
    with pytest.raises(ValueError, match="No complete"):
        study.pairs(home, study.FIT)
    with pytest.raises(ValueError, match="timestamp"):
        data.home_hours(fixture.replace("4:00", "2:00").encode())


def test_predictions_never_read_the_target_and_resampling_counts_hours():
    x = study.Pairs(np.array([1.0, 5]), np.array([8.0, 11]), None, np.array([0, 1]))
    model = {"drift": -2, "indoor": [0, -0.1], "both": [1, -0.5, 0.1]}
    p = study.predict(x, model)
    np.testing.assert_allclose(p["drift"], [0, 3])
    np.testing.assert_allclose(p["both"], [2.3, 4.6])
    assert study.closed(0, 0) == 0
    days = np.repeat(np.arange(15), np.arange(1, 16))
    report = study.contrast(-np.ones(len(days)), days)
    assert report["days_lower"] == 15 and report["interval"] == [-1.0, -1.0]
    assert study.contrast(days, days)["delta_mae"] == days.mean()


def test_holdout_registry_and_aggregate_record():
    assert study.FIT + 15 * data.DAY == study.TEST
    report = json.loads(study.OUTPUT.read_text())
    assert report["fit"]["n"] == 353 and report["fit"]["omitted"] == 6
    for k in ("transfer", "temporal"):
        result = report[k]
        assert result["n"] == 359 and result["omitted"] == 0
        delta = result["both_minus_indoor"]["delta_mae"]
        errors = result["errors"]
        assert abs(delta - (errors["both"]["mae"] - errors["indoor"]["mae"])) < 2e-8
    assert report["transfer"]["both_minus_indoor"]["delta_mae"] > 0
    assert report["temporal"]["both_minus_indoor"]["delta_mae"] < 0


def test_lad_solution_recovers_a_known_independent_outdoor_term():
    pytest.importorskip("scipy")
    a = np.arange(8, dtype=float)
    b = np.arange(8, dtype=float) ** 2
    y = 2 + 0.82 * a + 0.11 * b
    x = study.Pairs(a, b, y, np.arange(8))
    np.testing.assert_allclose(study.fit(x, True), [2, -0.18, 0.11], atol=1e-9)
