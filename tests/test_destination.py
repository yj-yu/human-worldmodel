"""History available at prediction, training score and conditional risk checks."""

import json
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import destination_model as model
from tools.evidence import destination_study as study
from tools.evidence import time_use_data as data
from tools.evidence import time_use_model as base


def test_predecessor_is_a_distinct_observed_class_even_between_grid_points():
    v = np.zeros((3, 1440), dtype=np.uint8)
    v[:, 12:13] = 2
    v[:, 13:30] = 1
    v[:, 30:61] = 4
    v[1, 61:] = 5
    v[2, 12:13] = 3
    d = data.Diaries(v, np.array([False, False, True]), np.array([1.0, 1.25, 0.75]))
    g, p = data.with_history(d)
    assert p[0, :6].tolist() == [data.N, 2, 1, 1, 1, 4]
    assert p[2, :3].tolist() == [data.N, 3, 1]
    assert g.future[0, 4] != g.future[1, 4]
    for x in (p, g.current, g.age, g.clock):
        np.testing.assert_array_equal(x[0, :5], x[1, :5])
    seen = data.with_history(d, 7)[1]
    assert seen[0, 4] == 4
    stats = model.changed_counts(g, p)
    assert stats[1, 1, 0, 2, 4] == 2.25
    assert stats[1, 96, 0, 3, 4] == 0.75
    assert stats.sum() == pytest.approx(
        np.sum(d.weight[:, None] * ((g.current != g.future) & (p < data.N)))
    )
    with pytest.raises(ValueError, match="onset"):
        model.changed_counts(g, g.current)


def test_regularised_conditional_fit_and_binary_switch_invariance():
    rng = np.random.default_rng(72)
    joint = base.fit(rng.gamma(2.0, size=base.SHAPE))
    table = np.zeros(model.SHAPE)
    # A is eight times as common just after A was interrupted.
    i = 2
    for j in [1, 4]:
        table[i, :, 0, j, 1] = 1
        table[i, :, 0, j, 4] = 1
        table[i, :, 0, j, j] = 8
    x = study.probabilities(joint)
    adjusted = model.estimate(joint, table, True)
    hist = study.probabilities(joint, adjusted)
    age = study.probabilities(joint, model.estimate(joint, table, False))
    for t in [x, hist, age]:
        np.testing.assert_allclose(t.full.sum(-1), 1, atol=1e-14)
        np.testing.assert_allclose(t.destination.sum(-1), 1, atol=1e-14)
        np.testing.assert_array_equal(t.switch, x.switch)
        np.testing.assert_array_equal(
            t.full[:, :, model.A, data.N], x.full[:, :, model.A, data.N]
        )
        idx = np.arange(model.N)
        np.testing.assert_allclose(
            t.full[idx, :, :, :, idx],
            np.broadcast_to((1 - t.switch)[..., None], t.full.shape[:-1]),
        )
        assert (t.full > 0).all()
    np.testing.assert_allclose(x.full[:, :, :, 0], joint.probabilities())
    np.testing.assert_array_equal(
        age.destination[:, :, :, 1], age.destination[:, :, :, 4]
    )
    assert np.all(hist.destination[i, :, 0, 1, 1] > hist.destination[i, :, 0, 4, 1])
    assert np.all(hist.destination[i, :, 0, 4, 4] > hist.destination[i, :, 0, 1, 4])
    # Gradient of the objective at the solution, independent of the
    # Newton implementation. The residual on each offset equals -ridge * offset.
    fitted = (
        table[i].sum(-1)[..., None] * hist.destination[i, :, : model.A, : model.N, :]
    )
    err = fitted - table[i]
    for derivative, coef in [
        (err.sum((0, 2)), adjusted.age[i]),
        (err.sum((0, 1)), adjusted.prior[i]),
        (np.trace(err, axis1=2, axis2=3).sum(0), adjusted.back[i]),
    ]:
        np.testing.assert_allclose(derivative + base.RIDGE * coef, 0, atol=1e-7)


def test_bootstrap_keeps_years_paired_and_counts_only_switches(monkeypatch):
    monkeypatch.setattr(study, "REPLICATES", 201)
    difference = np.array([[0.5, 0], [0.1, -0.1]])
    changed = np.array([[True, False], [True, True]])
    weights = np.array([1.0, 2.0])
    # One diary per year forces the draws to be exactly the original pair.
    assert study.interval(difference, changed, weights, [1, 1]) == pytest.approx(
        [0.1, 0.1]
    )
    difference[0, 1] = 0.9
    with pytest.raises(ValueError, match="switched"):
        study.interval(difference, changed, weights, [1, 1])


def test_unknown_survey_archive_is_rejected_before_read(tmp_path):
    with pytest.raises(ValueError, match="Unpinned"):
        data.files(tmp_path, False, (2000,))


def test_transfer_release_matches_protocol_and_loss_decompositions():
    root = Path(study.__file__).parent
    summary = json.loads((root / "destination_results.json").read_text())
    exploratory = json.loads((root / "destination_returns.json").read_text())
    assert exploratory["exploratory"] is True
    for field, years in (("train", data.TRAIN), ("test", (*model.TRANSFER, data.TEST))):
        assert [s["year"] for s in summary[field]] == list(years)
        for item in summary[field]:
            assert (
                item["respondents"]
                == item["diaries"] + item["ineligible"] + item["incomplete"]
            )
            assert item["origins"] == item["diaries"] * data.SLOTS
    assert summary["replicates"] == 10_000 and summary["seed"] == study.SEED
    transfer = summary["transfer"]
    interval = transfer["history_minus_elapsed_interval"]
    assert interval[0] < transfer["conditional"]["history_minus_elapsed"] < interval[1]
    assert transfer["diaries"] == sum(v["diaries"] for v in summary["test"][:2])
    assert transfer["conditional"]["changes"] == sum(
        v["conditional"]["changes"] for v in summary["by_year"].values()
    )
    for scores in (
        transfer,
        *summary["by_year"].values(),
        summary["forward"],
        summary["plus_7"],
    ):
        main = scores["conditional"]
        assert (
            sum(v["changes"] for v in scores["by_origin"].values()) == main["changes"]
        )
        assert (
            sum(scores[k]["changes"] for k in ("return", "different"))
            == scores["known"]["changes"]
        )
        assert scores["left_censored"]["history_minus_clock"] == 0
        for label in ("clock", "elapsed", "history"):
            switch = scores["switch"]
            cond = main["nll"][label]
            assert scores["full"][label]["nll"] == pytest.approx(
                switch["nll"] + switch["frequency"] * cond
            )
            pieces = [scores[k] for k in ("return", "different", "left_censored")]
            assert cond == pytest.approx(
                sum(s["weight_share_of_changes"] * s["nll"][label] for s in pieces)
            )
            assert scores["full"][label]["accuracy"] <= 1
        assert main["history_minus_elapsed"] == pytest.approx(
            main["nll"]["history"] - main["nll"]["elapsed"]
        )
    for period in ["transfer", "forward"]:
        split = exploratory[period]
        assert split["changes"] == summary[period]["known"]["changes"]
        for label in ("elapsed", "history"):
            s = split[label]
            assert s["destination_nll"] == pytest.approx(
                summary[period]["known"]["nll"][label]
            )
            assert s["destination_nll"] == pytest.approx(
                s["return_binary_nll"]
                + (1 - split["observed"]) * s["nonreturn_choice_nll"]
            )
            assert split["changes"] == sum(row["n"] for row in s["bins"])
            assert split["observed"] == pytest.approx(
                sum(row["observed"] * row["share"] for row in s["bins"])
            )
            assert s["return_mean"] == pytest.approx(
                sum(row["predicted"] * row["share"] for row in s["bins"])
            )
    checks = study.gates(
        transfer, summary["by_year"], summary["plus_7"], summary["forward"]
    )
    assert checks == summary["checks"]
    assert summary["enable_option"] == all(checks.values())
    transfer["history_minus_elapsed_interval"][1] = 0
    assert not all(
        study.gates(
            transfer, summary["by_year"], summary["plus_7"], summary["forward"]
        ).values()
    )
