"""First- and repeated-event predictions use only registered AUC classes."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_urinary_trial as u


class Guard:
    def __init__(self, key):
        self.key = key

    def __getitem__(self, index):
        selected = [row for row in u.AUC[self.key] if row[0] == index]
        if not selected:
            raise AssertionError("Requested a non-AUC measurement")
        return {
            "title": selected[0][1],
            "paramType": "GEOMETRIC_MEAN",
            "unitOfMeasure": "nmol*h/L",
            "groups": [
                {"id": str(m), "title": u.LABEL[self.key].format(m)} for m in u.MG
            ],
            "classes": [
                {
                    "title": cl,
                    "categories": [
                        {
                            "measurements": [
                                {"groupId": str(m), "value": str(m * 200)} for m in u.MG
                            ]
                        }
                    ],
                }
                for _, _, cl in selected
            ],
        }


def test_only_auc_keys_are_allowed(monkeypatch):
    monkeypatch.setattr(u, "record", lambda _, k: Guard(k))
    values = u.read(None)
    for k, v in values.items():
        assert v["25"] == {"first": 5000.0, "steady": 5000.0}
        with pytest.raises(ValueError):
            u.extract(Guard(k), k, u.AUC[k], "ng*h/mL")
    values["NCT00885118"]["25"]["urine"] = 1.0
    with pytest.raises(ValueError, match="Occasions"):
        u.predict(values)


def test_steady_occupancy_and_feasible_entering_fractions():
    record = json.loads(u.OUT.read_bytes())
    result = u.predict(u.included())
    assert record["plan"] == u.PLAN and record["training"] == u.TRAIN
    assert u.NM == pytest.approx(0.45091, rel=1.0e-14)
    assert result["partition"]["calibrated"] == pytest.approx(0.5623133766)
    for phase, base in result["template"].items():
        assert base["urine"] == pytest.approx(
            base["renal"] * result["partition"]["nominal"]
        )
        assert base["area"] == pytest.approx(
            85.5904609 if phase == "first" else 103.0233525
        )
    for k, row in result["studies"].items():
        for dose, v in row.items():
            for phase, z in v.items():
                assert 0 < z["entry"] < 1
                assert (z["basis"] == "whole") == (
                    phase == "steady" or k == "NCT00558571"
                )
                assert z["predicted"] == pytest.approx(
                    record["studies"][k][dose][phase]["predicted"], abs=1.0e-7
                )
    values = u.included()
    values["NCT00885118"]["10"]["first"] = 9000
    with pytest.raises(ArithmeticError, match="physical"):
        u.predict(values)


def test_independent_integration():
    pytest.importorskip("scipy")
    archive = u.h.d.pinned()
    matrix = u.h.d.rates(archive, u.h.f.NEUTRAL, np.ones(4))
    volume = archive["systems"][u.h.f.NEUTRAL]["volumes"]["vein"]
    z = u.integrated(matrix, volume, verify=True)
    for h in ("first", "steady"):
        modified = u.integrated(u.enter(matrix, 0.2), volume, verify=True)
        p = u.h.I
        old = matrix[p["lumen"], p["gut"]] / -matrix[p["lumen"], p["lumen"]]
        np.testing.assert_allclose(z[h]["area"] * 0.2 / old, modified[h]["area"])
