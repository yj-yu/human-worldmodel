"""Small constructed books and locked results. No network operations."""

import io
import json
import zipfile
from collections import Counter
from datetime import datetime

import numpy as np
import pytest

from tools.evidence import outdoor_calendar as report
from tools.evidence import outdoor_calendar_data as data
from tools.evidence import room_air_data as air


def book():
    strings = [
        *data.HEADER.values(),
        "서울 종로구",
        "도시대기",
        "도로변대기",
        "부산 남구",
    ]
    ns = data.NS[1:-1]
    names = "".join(f"<si><t>{s}</t></si>" for s in strings)
    cells = "".join(
        f'<c r="{col}1" t="s"><v>{i}</v></c>' for i, col in enumerate(data.HEADER)
    )
    rows = f'<row r="1">{cells}</row>'
    for i, (region, network) in enumerate(((6, 7), (6, 8), (9, 7)), 2):
        rows += (
            f'<row r="{i}"><c r="A{i}" t="s"><v>{region}</v></c>'
            f'<c r="B{i}" t="s"><v>{network}</v></c>'
            f'<c r="C{i}"><v>111123</v></c>'
            f'<c r="E{i}"><v>2024022924</v></c>'
            f'<c r="K{i}"><v>12</v></c></row>'
        )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("xl/sharedStrings.xml", f'<sst xmlns="{ns}">{names}</sst>')
        z.writestr(
            "xl/worksheets/sheet1.xml",
            f'<worksheet xmlns="{ns}"><sheetData>{rows}</sheetData></worksheet>',
        )
    return buf.getvalue()


def test_urban_only_blank_column_and_leap_day():
    counts = Counter()
    assert list(data.rows(book(), 2, counts)) == [
        (datetime(2024, 2, 29, 23), "종로구", "111123", "12", "")
    ]
    assert counts == {"national_rows": 3, "seoul_rows": 2}
    assert data.slot("2024020101", 2) == data.CUT
    for label in ("2024013124", "2024023003", "2024020200", "2024020225", "20240212"):
        with pytest.raises(ValueError):
            data.slot(label, 2)


def test_count_districts_once_and_skip_ineligible_hours():
    t = data.CUT
    rows = [(t, str(i), str(i), "1", "2") for i in range(20)]
    rows += [(t + air.HOUR, *a[1:]) for a in rows[:19]]
    rows.extend(
        [
            (t, "0", "other", "5", "5"),
            (t, "20", "a", "", "5"),
            (t, "21", "b", "6", "5"),
            (t, "22", "c", "-999", "1"),
            (t, "23", "d", "nan", "2"),
            (t, "24", "e", "1", "inf"),
        ]
    )
    table, c = data.aggregate(reversed(rows), Counter())
    assert table == {t: air.summarize([3.0] + [1.0] * 19)}
    assert c["district_hours_multiple"] == 1
    assert c["missing"] == c["pm25_above_pm10_excluded"] == 1
    assert c["invalid"] == 3
    with pytest.raises(ValueError, match="duplicate"):
        data.aggregate([*rows, rows[-1]], Counter())


def test_clock_boundary_precedes_construction_and_test_outcomes_cannot_fit_width():
    t = data.CUT
    table = {t + i * air.HOUR: air.StationHour(20 + i, 23, 8) for i in range(-8, 8)}
    # A second month with a gap before the three cross-month slots.
    table.update(
        {
            datetime(2024, 3, 1) + i * air.HOUR: air.StationHour(11, 24, 3)
            for i in (-2, -1, 0)
        }
    )
    jan, later = report.partition(table)
    np.testing.assert_array_equal(jan.target, np.arange(14, 20))
    np.testing.assert_array_equal(later.target, [22, 23, 24, 25, 26, 27, 11])
    np.testing.assert_array_equal(report.months(later), [2] * 6 + [3])
    a = report.build(table, {})
    table[t + 7 * air.HOUR] = air.StationHour(300, 25, 100)
    b = report.build(table, {})
    assert a["calibration"] == b["calibration"]
    assert a["evaluation"]["mae"] < b["evaluation"]["mae"]
    assert a["full_year_original"]["n"] == len(later.day) + len(jan.day) + 2
    assert a["january_spread_minus"]["original_spread"]["all_sites_difference"] is None
    with pytest.raises(ValueError, match="2024"):
        report.partition({**table, data.END: air.StationHour(99, 25, 0)})


def test_frozen_inputs_require_exact_hash(tmp_path):
    path = tmp_path / "changed"
    path.write_bytes(report.first.OUTPUT.read_bytes() + b" ")
    with pytest.raises(ValueError, match="model"):
        report.read_models(path)
    with pytest.raises(ValueError, match="SHA"):
        data.read(path)
    with pytest.raises(ValueError, match="outside"):
        data.download(air.ROOT)
    models = report.read_models()
    assert models[0].multiplier == 1.95
    assert [len(m.beta) for m in models] == [0, 5, 6]


def test_calendar_reconciles_months_methods_and_contrasts():
    r = json.loads(report.OUTPUT.read_text())
    assert r["source"]["archive_sha256"] == data.SHA
    assert r["frozen_sha256"] == report.FROZEN_SHA
    assert r["source"]["seoul_urban_rows"] == 8784 * 25
    assert r["source"]["hours_with_at_least_20_districts"] == 8770
    assert r["calibration"]["n"] == 742
    assert r["full_year_original"]["n"] == 8744
    months = list(r["monthly"].values())
    test = r["evaluation"]
    assert len(months) == 11
    assert test["n"] == sum(m["n"] for m in months) == 8000
    assert sum(m["target_days"] for m in months) == test["target_days"] == 335
    for version in ("original", "january"):
        for key in report.first.METHODS:
            z = test[version][key]
            for tail in ("above", "below"):
                assert z[tail] == sum(m[version][key][tail] for m in months)
            for field in ("score", "width", "coverage"):
                weighted = sum(m["n"] * m[version][key][field] for m in months)
                assert z[field] == pytest.approx(weighted / test["n"], abs=2e-10)
            assert z["coverage"] == pytest.approx(
                1 - (z["below"] + z["above"]) / test["n"]
            )
    contrasts = r["january_spread_minus"]
    for key, result in contrasts.items():
        version, method = key.split("_")
        assert result["difference"] == pytest.approx(
            test["january"]["spread"]["score"] - test[version][method]["score"]
        )
        assert result["all_sites_n"] == 3269
        assert result["weekly"]["blocks"] == 49
        assert result["longer"]["blocks"] == 13
    assert contrasts["original_spread"]["weekly"]["interval"][1] > 0
    assert contrasts["january_history"]["weekly"]["interval"][1] < 0
    assert contrasts["january_history"]["longer"]["interval"][1] > 0
