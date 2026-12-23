"""Safety of diary splits, availability of the features and model arithmetic."""

import json
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import time_use_data as data
from tools.evidence import time_use_model as model


def test_time_use_place_and_midnight():
    assert data.category("010101", "-1") == 0
    assert data.category("010102", "-1") == 6
    assert data.category("010201", "-1") == 6
    for i, code in enumerate(["110101", "020203", "050101", "120303", "130101"], 1):
        assert data.category(code, "1") == i
        assert data.category(code, "3") == 6
        assert data.category(code, "-1") == 6
    assert data.category("060101", "1") == 3

    def pair(end):
        return iter(
            [
                {
                    "TUCUMDUR24": "300",
                    "TUACTDUR24": "300",
                    "TUACTIVITY_N": "1",
                    "TRCODE": "010101",
                    "TEWHERE": "-1",
                },
                {
                    "TUCUMDUR24": str(end),
                    "TUACTDUR24": "1140",
                    "TUACTIVITY_N": "2",
                    "TRCODE": "050101",
                    "TEWHERE": "1",
                },
            ]
        )

    v = data.minutes(pair(1440))
    assert v.shape == (1440,) and (v[299], v[300], v[-1]) == (0, 3, 3)
    assert data.minutes(pair(1439)) is None


def test_elapsed_uses_only_changes_already_observed():
    rows = np.zeros((2, 1440), np.uint8)
    rows[:, 15:] = 4
    rows[1, 137:] = 3
    d = data.Diaries(rows, np.array([False, True]), np.array([1.25, 0.75]))
    g = data.grid(d)
    assert np.array_equal(g.age[0, :10], [5, 0, 1, 2, 2, 3, 3, 3, 3, 4])
    assert np.array_equal(g.age[0, :10], g.age[1, :10])
    assert g.future[0, 9] != g.future[1, 9]
    assert g.clock[1, -1] == 189 and g.clock[1, 80] == 175
    assert data.grid(d, 7).age[1, 9] == 0
    with pytest.raises(ValueError):
        data.grid(d, 15)
    t = model.counts(g)
    assert t.sum() == 190 and t[0, 0, 5, 4] == 1.25 and t[0, 95, 5, 4] == 0.75


def test_duration_only_redistributes_switch_mass():
    rng = np.random.default_rng(117)
    t = rng.exponential(size=model.SHAPE)
    t[0, 0] = 0
    t[1, :, 0, 1] += 30
    t[2] = 0
    m = model.fit(t)
    p = m.probabilities()
    assert np.all(p > 0)
    np.testing.assert_allclose(p.sum(axis=-1), 1)
    assert np.all(p[1, :, 0, 1] > p[1, :, 1, 1])
    for i in range(data.N):
        stay = p[i, :, :, i]
        arrivals = t[i].sum(axis=-1)
        residual = arrivals * (1 - stay) - (arrivals - t[i, :, :, i])
        np.testing.assert_allclose(
            residual.sum(axis=0) + model.RIDGE * m.effects[i], 0, atol=1e-6
        )
        shrink = model.SHRINK * (model.sigmoid(m.intercept[i]) - (1 - m.current[i, i]))
        np.testing.assert_allclose(residual.sum(axis=1) + shrink, 0, atol=1e-6)
        j, k = (i + 1) % data.N, (i + 2) % data.N
        np.testing.assert_allclose(
            p[i, :, :, j] / p[i, :, :, k],
            np.broadcast_to((m.joint[i, :, j] / m.joint[i, :, k])[:, None], stay.shape),
        )


def test_evaluation_and_decision_follow_frozen_plan():
    root = Path(__file__).resolve().parents[1]
    r = json.loads((root / "tools/evidence/time_use_results.json").read_text())
    assert [s["year"] for s in r["train"]] == list(data.TRAIN)
    assert r["test"]["year"] == data.TEST
    assert sum(y["diaries"] for y in r["train"]) == 23861
    assert r["test"]["diaries"] == 6028
    for release in [*r["train"], r["test"]]:
        assert (
            release["respondents"]
            == release["diaries"] + release["incomplete"] + release["ineligible"]
        )
        assert release["origins"] == release["diaries"] * data.SLOTS
    main = r["primary"]
    lo, hi = main["diary_interval"]
    assert lo < main["delta"] < hi
    for section in [main, r["plus_7"]]:
        categories = list(section["by_class"].values())
        assert sum(x["n"] for x in categories) == r["test"]["origins"]
        assert sum(x["share"] for x in categories) == pytest.approx(1)
        for k in ["elapsed", "joint"]:
            score = section[k]
            assert section["observed_change"] == pytest.approx(
                sum(x["share"] * x["change"] for x in categories)
            )
            assert score["nll"] == pytest.approx(
                sum(x["share"] * x[k] for x in categories)
            )
            change = section["observed_change"]
            assert score["nll"] == pytest.approx(
                score["nll_at_change"] * change + score["nll_unchanged"] * (1 - change)
            )
        assert section["delta"] == pytest.approx(
            section["elapsed"]["nll"] - section["joint"]["nll"]
        )
        awake = [section["by_class"][c] for c in data.CLASSES[1:-1]]
        assert section["awake_home_delta"] == pytest.approx(
            sum(x["share"] * x["delta"] for x in awake) / sum(x["share"] for x in awake)
        )
        assert section["elapsed"]["accuracy_at_change"] < 0.02
    assert r["elapsed_enabled"] == (
        hi < 0 and main["awake_home_delta"] < 0 and r["plus_7"]["delta"] < 0
    )


@pytest.mark.parametrize("year, sep", [(2016, "_"), (2017, "_"), (2022, "-")])
def test_time_use_archive_layout(tmp_path, year, sep, monkeypatch):
    import hashlib
    from zipfile import ZipFile

    stem = f"atusact_{year}"
    member = (stem + "/" if year == 2016 else "") + stem + ".dat"
    name = f"atusact{sep}{year}.zip"
    path = tmp_path / name
    with ZipFile(path, "w") as archive:
        archive.writestr(member, b"TUCASEID,TRCODE\nexample,010101\n")
    files = {name: hashlib.sha256(path.read_bytes()).hexdigest()}
    for table in ("rost", "resp"):
        k = f"atus{table}{sep}{year}.zip"
        (tmp_path / k).write_bytes(b"empty")
        files[k] = hashlib.sha256(b"empty").hexdigest()
    monkeypatch.setattr(data, "SHA256", files)
    data.files(tmp_path, False, (year,))
    assert next(data.rows(tmp_path, year, "act"))["TRCODE"] == "010101"
    path.write_bytes(b"wrong release")
    with pytest.raises(ValueError, match="changed"):
        data.files(tmp_path, False, (year,))
