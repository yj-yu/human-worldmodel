"""Guard the first-interval forecast, before scoring repeated urinary outcomes."""

import json
from copy import deepcopy

import numpy as np
import pytest

from tools.evidence import exposure_interval as x


class Guard:
    """Allow only explicitly named input cells, including in shared rows."""

    def __init__(self, k):
        self.k = k
        self.calls = []
        self.descriptors = {
            x.WHOLE[k],
            x.u.AUC[k][1],
            x.past.URINE[k][0],
            x.u.AUC[k][0],
        }

    def __getitem__(self, ix):
        desc = [d for d in self.descriptors if d[0] == ix]
        assert desc
        self.calls.append(ix)
        k = self.k
        unit = x.past.UNIT[k] if ix == x.past.URINE[k][0][0] else "nmol*h/L"
        classes = [
            {
                "title": name,
                "categories": [
                    {
                        "measurements": [
                            {"groupId": m, "value": str(float(m) + 1)}
                            for m in x.STUDIES[k]
                        ]
                    }
                ],
            }
            for _, _, name in desc
        ]

        class Locked(dict):
            def __getitem__(self, key):
                if key == "categories":
                    raise AssertionError("Read a future urine field")
                return super().__getitem__(key)

        if k != x.JAPAN:
            classes.append(Locked(title="hidden"))
        return {
            "title": desc[0][1],
            "paramType": "GEOMETRIC_MEAN",
            "unitOfMeasure": unit,
            "groups": [
                {"title": x.u.LABEL[k].format(m), "id": m} for m in x.STUDIES[k]
            ],
            "classes": classes,
        }


def data():
    return json.loads(x.OUT.read_bytes())


def test_original_reader_does_not_access_other_fields(monkeypatch):
    guards = {k: Guard(k) for k in x.STUDIES}
    monkeypatch.setattr(x.u, "record", lambda _, k: guards[k])
    series = x.inputs(None)
    for k, g in guards.items():
        assert set(g.calls) == {d[0] for d in g.descriptors}
        for m, r in series[k].items():
            assert r["first"] == float(m) + 1
            assert ("interval" in r) == (k != x.FOUR)
    row = guards[x.TWO][5]
    first = next(c for c in row["classes"] if c.get("title") == x.WHOLE[x.TWO][2])
    first["categories"][0]["measurements"][0]["value"] = "nan"
    with pytest.raises(ValueError, match="Nonpositive"):
        x.field({5: row}, x.TWO, x.WHOLE[x.TWO], "nmol*h/L")


def compare(actual, expected):
    if isinstance(expected, dict):
        assert set(actual) == set(expected)
        for key, value in expected.items():
            compare(actual[key], value)
    elif isinstance(expected, (tuple, list)):
        for a, b in zip(actual, expected, strict=True):
            compare(a, b)
    elif isinstance(expected, float):
        assert actual == pytest.approx(expected, abs=3e-8, rel=1e-9)
    else:
        assert actual == expected


def test_replay_all_first_event_and_conditional_forecasts():
    frozen = data()
    actual = x.predict(frozen["inputs"])
    compare(actual, frozen)
    known = 0
    for k, arms in actual["forecasts"].items():
        for m, trial in arms.items():
            known += int(trial["known"])
            assert set(trial["predicted"]) == set(x.FIELDS)
            first = frozen["inputs"][k][m]["first"]
            for label in ("fixed", "fitted"):
                r = trial[label]
                assert r["realizable"]
                assert r["mass"][1] > r["mass"][0] == 1
                first12, first24, steady12, steady24 = r["corrected"]
                assert first12 < first24 < steady24 and first12 < steady12 < steady24
                assert first24 == pytest.approx(first)
            if k != x.FOUR:
                assert trial["shape"]["mode"] == "matched"
                assert abs(trial["shape"]["gap"]) < 1.0e-8
            else:
                assert trial["predicted"]["H"] == trial["predicted"]["S"]
    assert known == 6


def test_no_later_auc_in_any_unconditional_prediction():
    original = data()
    cells = deepcopy(original["inputs"])
    for arms in cells.values():
        for case in arms.values():
            case["steady_auc"] *= 1.1
    changed = x.predict(cells)["forecasts"]
    for k, arms in changed.items():
        for m, v in arms.items():
            expected = original["forecasts"][k][m]
            for field in ("fixed", "fitted", "shape"):
                compare(v[field], expected[field])
            for key, actual in v["predicted"].items():
                extra = 1.1 if key.startswith("conditional") else 1.0
                assert actual == pytest.approx(
                    expected["predicted"][key] * extra, rel=1.0e-8
                )
    cells[x.TWO]["25"]["steady"] = 20
    with pytest.raises(ValueError, match="Unauthorized"):
        x.predict(cells)


def test_first_area_ratio_limits_and_no_silent_clipping():
    bank = x.H.d.pinned()
    volume = bank["systems"][x.H.f.NEUTRAL]["volumes"]["vein"]
    case = dict(data()["inputs"][x.JAPAN]["5"])
    case["interval"] = case["whole"] * 0.1
    assert x.shape(bank, volume, case)["mode"] == "nearest"
    case["first"] = 100.0
    v = x.scale(x.template(bank), volume, "5", case)
    assert v["partition"] > 1 and not v["realizable"] and "mass" not in v


def test_physical_conservation_against_independent_exponential():
    pytest.importorskip("scipy")
    bank = x.H.d.pinned()
    volume = bank["systems"][x.H.f.NEUTRAL]["volumes"]["vein"]
    for c in (1 / 3.5, 1, 3.5):
        for p in (0, 0.3, 1):
            op = x.H.split(x.template(bank, c), p)
            out = x.window(op, volume, verify=True)
            assert np.all(out["early_auc"] < out["auc"])
            if p == 0:
                assert np.all(out["percent"] == 0)
            initial = x.start(op)
            assert np.all(initial[:, x.SINKS] == 0)
            np.testing.assert_allclose(out["auc"], x.area(op, volume))
