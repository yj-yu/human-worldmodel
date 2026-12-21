"""Arrival, input coverage and aggregation checks on an in-memory stream."""

from __future__ import annotations

import json
from dataclasses import replace
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import local_study as study

sim = study.sim


def history():
    x = np.zeros((7, 11))
    x[:, 0] = 1
    x[::2, 6] = 1
    return sim.History(
        np.arange(7) * 6 + 24,
        np.full(7, 110.0),
        np.full(7, 20.0),
        np.asarray([130.0, 100.0, np.nan, 120.0, 115.0, 111.0, 109.0]),
        20.0,
        x,
    )


def test_slower_forecast_only_learns_when_its_own_measurement_is_available():
    row = history()
    result, width, n = sim.run(row, 12)
    assert n.tolist() == [0, 0, 1, 2, 2, 3, 4]
    assert (result[:2] == 110).all() and (width[:2] == 20).all()
    assert result[2, 1] == pytest.approx(110 + 20 / 33)
    assert result[2, 3] == pytest.approx(110 + 40 / 34)
    assert width[2, 3] == pytest.approx(20 * (32 + np.log(10)) / 33)
    y = row.target.copy()
    y[2:] = 60
    after, w, _ = sim.run(replace(row, target=y), 12)
    assert np.array_equal(result[:4], after[:4])
    assert np.array_equal(width[:4], w[:4])
    assert not np.array_equal(result[4:], after[4:])
    for end in range(1, len(row.step) + 1):
        part = sim.History(
            *(v[:end] if isinstance(v, np.ndarray) else v for v in vars(row).values())
        )
        p, h, k = sim.run(part, 12)
        assert np.allclose(result[end - 1], p[-1]) and np.allclose(
            width[end - 1], h[-1]
        )
        assert n[end - 1] == k[-1]
    with pytest.raises(ValueError, match="distinct"):
        sim.run(replace(row, step=np.ones(7)), 6)


def test_delivery_exposure_includes_earlier_portions_but_no_unannounced_grams():
    logs = np.zeros((2, 8, 16))
    logs[:, :, 12:] = 1
    logs[0, 0, 3] = 1
    logs[0, 1, 4] = 1
    logs[0, 2, 3] = 1
    logs[0, 7, 5] = 1
    logs[0, 2:4, 6] = 1
    logs[0, 4:, 11] = 1
    logs[1, :, 3:12] = 1
    logs[1, :, 12] = 0
    logs[1, :, 15] = 0
    x = sim.exposure(logs)
    assert x[0] == pytest.approx([4 / 3, 2 / 3, 1 / 3, 1 / 3, 2 / 3])
    assert not x[1].any()


def test_width_loss_and_equal_people():
    e = np.array([0, 15, 25])
    w = np.array([15, 15, 15])
    losses = study.losses(e, w)
    assert np.array_equal(losses["covered"], [True, True, False])
    assert np.allclose(losses["wis"], [1.0, 6.0, 16.0])
    assert np.allclose(losses["width"], [30] * 3)
    ids = np.concatenate([np.arange(10), np.zeros(50, dtype=int)])
    y = (ids == 0) * 20 + 100
    n = len(ids)
    case = {
        "truth": y,
        "previous": ids,
        "person": ids,
        "hold": y,
        "initial": np.full(n, 10.0),
        "estimate": np.full((n, 4), 100.0),
        "updated": np.full((n, 4), 10.0),
    }
    result = study.score(case, ids >= 0, False)
    assert result["mae"]["hold"] == 0
    assert result["mae"]["context"] == 2
    assert result["bands"]["action"]["updated"]["covered"] == pytest.approx(0.9)
    assert result["point"]["action-context"]["interval"] == [0, 0]
    assert study.score(case, ids != 9, True) == {
        "issued": 59,
        "scored": 59,
        "people": 9,
    }


def test_frozen_baselines_recovered_and_adverse_leads_preserved():
    content = study.OUTPUT.read_bytes()
    assert (
        sha256(content).hexdigest()
        == "5fc15da931926084c38737468311ca1b62873bb8c17075fb1c9f23639596a279"
    )
    data = json.loads(content)
    first = json.loads(
        study.source.read(
            study.source.HERE / "arrival_results.json", study.source.REPORT
        )
    )
    assert data["plan"] == sim.PROTOCOL
    assert data["original"] == study.source.REPORT
    assert data["fit_receipt"] == first["fits_sha256"]
    for site, n in [("brno", 56), ("duke", 14)]:
        for ch in sim.SIGNALS:
            for lead, views in data[site][ch].items():
                study.check_baseline(
                    views["all"], first[site]["scores"]["rolling"][ch][lead]
                )
                for count in ("scored", "issued"):
                    assert (
                        views["later"][count]
                        == views["meal"][count] + views["other"][count]
                    )
                    assert (
                        views["all"][count]
                        == views["first"][count] + views["later"][count]
                    )
                for v in views.values():
                    if v["people"] < 10:
                        assert v.keys() == {"people", "scored", "issued"}
                        continue
                    for a, b in study.CONTRASTS:
                        assert v["mae"][a] - v["mae"][b] == pytest.approx(
                            v["point"][a + "-" + b]["mean"], abs=2e-8
                        )
        result = data[site]["glucose"]["30"]["meal"]
        assert result["people"] == n
        assert result["point"]["action-context"]["interval"][1] < 0
        assert result["wis"]["action"]["mean"] > 0
        for t in ("60", "120"):
            assert (
                data[site]["glucose"][t]["meal"]["point"]["action-context"]["interval"][
                    1
                ]
                > 0
            )
        assert data[site]["pulse"]["30"]["meal"]["point"]["action-fixed"]["mean"] > 0
