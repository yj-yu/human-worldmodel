# SPDX-License-Identifier: MIT
"""All transfer checks use invented visits and results."""

from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import numpy as np

import eicu
import features
import records
import transfer
import transport


def entry(t, r, v="1.0", name="Glucose", units="mg/dL", site="mg/dL"):
    return {
        "patientunitstayid": "99",
        "labresultoffset": str(t),
        "labresultrevisedoffset": str(r),
        "labname": name,
        "labresult": v,
        "labmeasurenamesystem": units,
        "labmeasurenameinterface": site,
    }


def test_times():
    a = entry(1200, 1250, "13")
    b = entry(1200, 1439, "17")
    c = entry(1200, 1440, "80")
    d = entry(1200, 1439, "19")
    known = [
        a,
        b,
        c,
        d,
        entry(-3, 0, "3"),
        entry(1400, 1400, ""),
        entry(2, 3, "9", "bedside glucose"),
    ]
    # A later measurement must be ignored before even reading its revision or assay.
    values, _ = eicu.labs([*known, {"labresultoffset": "1440"}], later=False)
    assert values[99] == {"Glucose": [(1200, 18.0)]}
    later, _ = eicu.labs(
        [*known, entry(1440, 1700), entry(2880, 3000), entry(2881, 3001)], later=True
    )
    assert later[99] == {"Glucose": [(1440, 1.0), (2880, 1.0)]}
    conflict = entry(100, 135, "12", "potassium", "mmol/L", "mEq/mL")
    retained, counts = eicu.labs([conflict], later=False)
    assert not retained and counts[4] == 1
    with np.testing.assert_raises(ValueError):
        eicu.labs([entry(130, 190, units="g/L")], later=False)


def test_participants():
    def visit(key, patient, n, duration, age):
        return {
            "patientunitstayid": str(key),
            "uniquepid": patient,
            "age": age,
            "gender": "Other",
            "unitvisitnumber": str(n),
            "unitdischargeoffset": str(duration),
        }

    rows = [
        visit(1, "a", 1, 2880, "> 89"),
        visit(2, "b", 1, 3100, "17"),
        visit(3, "a", 1, 3100, "52"),
        visit(4, "c", 2, 3200, "48"),
        visit(5, "d", 1, 2879, "48"),
        visit(6, "e", 1, 2880, "18"),
    ]
    anchors = [eicu.prefix(x) for x in rows]
    assert anchors[0][1] == 90 and np.isnan(anchors[0][2])
    ids = np.arange(1, 7)
    chosen, counts = eicu.selection(rows, ids)
    np.testing.assert_array_equal(chosen, eicu.selection(rows[::-1], ids)[0])
    assert chosen[5] and chosen[0] != chosen[2] and chosen.sum() == 2
    assert counts == {
        "stays": 6,
        "unit_visit_one": 5,
        "also_adult": 4,
        "also_48_hours": 3,
        "one_per_person": 2,
    }
    assert eicu.prefix(
        {"age": "77", "gender": "Female", "patientunitstayid": "11"}
    ) == (11, 77, 0.0)


def test_common_fields():
    a, b = features.encode(
        {
            "Age": [(0, 42)],
            "Gender": [(0, 1)],
            "Height": [(0, 172)],
            "ICUType": [(0, 3)],
            "HR": [(250, 78)],
            "Glucose": [(12, 120), (300, 92)],
        }
    )
    h = features.History(a[None, :], b[None, :, :])
    v = transfer.common(h)
    np.testing.assert_array_equal(h.labs(), v.labs())
    assert v.get("Age")[0] == 42 and np.isnan(v.get("ICUType")[0])
    assert (
        np.isnan(v.get("Height")[0])
        and v.get("HR", "count")[0] == 0
        and h.get("HR", "count")[0] == 1
    )
    np.testing.assert_array_equal(v.matrix(), transfer.common(v).matrix())
    assert (
        tuple(eicu.INDEX) == eicu.FIELDS and len(eicu.INDEX) == len(records.LABS) == 8
    )


def test_panel_scoring():
    y = np.full((127, 8), 2.0)
    y[80:, 5] = np.nan
    a = np.ones_like(y)
    q = {"masked": {"radius": np.full(8, 0.5)}, "refit": {"radius": np.ones(8)}}
    output = transport.assess(
        {"last": a, "masked": 1.5 * a, "refit": 2 * a},
        y,
        np.ones(127, dtype=bool),
        np.ones(8),
        q,
        repeats=75,
    )
    assert "all" not in output["panels"] and "HCO3" not in output["assays"]
    assert output["assays"]["K"]["masked"]["coverage"] == 1.0
    assert output["panels"]["seven"]["loss"] == {
        "last": 1.0,
        "masked": 0.5,
        "refit": 0.0,
    }
    assert output["panels"]["seven"]["contrasts"]["refit-masked"]["difference"] == -0.5
    np.testing.assert_allclose(
        output["panels"]["seven"]["contrasts"]["masked-last"]["ci95"], -0.5
    )


def test_transfer_lock():
    with (
        TemporaryDirectory() as d,
        patch("aggregate.reference", return_value=Path(d) / "report.json"),
        patch("eicu.targets") as later,
    ):
        with np.testing.assert_raises(ValueError):
            transport.score(d, d, None)
        later.assert_not_called()
