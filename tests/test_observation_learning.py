"""Only artificial records and temporary SQLite stores are used here."""

from __future__ import annotations

import json
from datetime import date, timedelta

import pytest

from human_worldmodel.cli import main
from human_worldmodel.core.state import Intervention, WorldState
from human_worldmodel.learning import (
    HybridWorldModelPredictor,
    WorldModelTrainer,
    build_dataset_from_records,
    build_dataset_from_twin_store,
)
from human_worldmodel.plugins.base import NormalizedObservation
from human_worldmodel.twin.store import TwinStore

HEART = "resting_hr_bpm"
SBP = "systolic_bp_mmhg"
DBP = "diastolic_bp_mmhg"
START = date(2024, 1, 1)


def day(offset):
    return (START + timedelta(days=offset)).isoformat()


def observation(when, value, unit="bpm"):
    return NormalizedObservation(HEART, value, unit, "wearable", when, "synthetic")


def test_previous_value_is_an_input_only_and_gaps_reset_history():
    ds = build_dataset_from_records(
        [
            {"date": day(0), HEART: 60, SBP: 112},
            {"date": day(1), HEART: 61},
            {"date": day(2), HEART: 62, SBP: 115},
            {"date": day(8), HEART: 64},
            {"date": day(9), HEART: 63},
        ]
    )
    first, second, late = ds.transitions
    assert [t.day_index for t in ds.transitions] == [0, 1, 8]
    assert first.next_observed == {HEART: 61}
    assert first.to_dict()["next_observed"] == {HEART: 61}
    assert second.state_metrics[SBP] == 112 and late.state_metrics[SBP] == 118
    assert second.metadata["days_since_measurement"][SBP] == 1
    assert late.metadata["days_since_measurement"][SBP] is None
    assert "sleep_hours" in first.metadata["assumed_actions"]
    with pytest.raises(ValueError, match="consecutive"):
        build_dataset_from_records([{"date": day(0)}, {"date": day(2)}])
    with pytest.raises(ValueError, match="increasing"):
        build_dataset_from_records([{"date": day(1)}, {"date": day(0)}])
    with pytest.raises(ValueError, match="every"):
        build_dataset_from_records([{"date": day(0)}, {}])
    for bad in [float("nan"), float("inf"), True, 180]:
        with pytest.raises(ValueError, match=HEART):
            build_dataset_from_records([{HEART: 59}, {HEART: bad}])


def test_storage_utc_day_latest_observation_and_units(tmp_path):
    with TwinStore(tmp_path) as store:
        # UTC day one ends at 23:00, despite a next-day local timestamp.
        store.append_observations(
            [
                observation(day(1) + "T04:00:00Z", 64),
                observation(day(1) + "T08:00:00+09:00", 61),
                observation(day(0) + "T17:00:00Z", 50),
            ],
            source_name="synthetic",
            source_sha256="a" * 64,
        )
        (tr,) = build_dataset_from_twin_store(store).transitions
        assert tr.state_metrics[HEART] == 61 and tr.next_observed == {HEART: 64}
        store.append_observations(
            [observation(day(2) + "T00:00:00Z", 60, "Hz")], source_name="synthetic", source_sha256="b" * 64
        )
        with pytest.raises(ValueError, match="unit"):
            build_dataset_from_twin_store(store)


def sparse_records():
    return [
        {
            HEART: 60 + d % 5,
            SBP: (115 + d % 6 if d % 2 == 0 else None),
            DBP: (73 if d < 30 else None),
            "sleep_hours": 6 + (d % 3),
        }
        for d in range(101)
    ]


@pytest.mark.parametrize("backend", ["bayesian_rls", "mlp_ensemble"])
def test_training_calibration_and_test_respect_per_target_masks(backend, tmp_path):
    data = sparse_records()
    ds = build_dataset_from_records(data)
    model, report = WorldModelTrainer().train(ds, backend=backend, epochs=4)
    assert report.observation_counts[HEART] == {"train": 65, "calibration": 20, "test": 15}
    assert report.observation_counts[SBP] == {"train": 32, "calibration": 10, "test": 8}
    assert report.observation_counts[DBP] == {"train": 29, "calibration": 0, "test": 0}
    assert set(report.metrics) == {HEART, SBP}
    assert len(model.conformal.states[SBP].calibration_scores) == 10
    # Held-out observations cannot influence the learned parameters.
    altered = [dict(row) for row in data]
    for row in altered[86:]:
        row[HEART] = 80
        row[SBP] = None
    other, missing = WorldModelTrainer().train(build_dataset_from_records(altered), backend=backend, epochs=4)
    assert set(missing.metrics) == {HEART}
    assert model.learner.to_dict() == other.learner.to_dict()
    assert model.conformal.to_dict() == other.conformal.to_dict()
    initial = WorldState(subject_pseudonym="SUBJ-SYNTH-TEST")
    event = Intervention()
    a = model.predict_next_step(initial, event)
    assert set(a.predictions) == {HEART, SBP}
    reloaded = HybridWorldModelPredictor.load(model.save(tmp_path / "artificial.json"))
    b = reloaded.predict_next_step(initial, event)
    for key in (HEART, SBP):
        assert a.predictions[key].hybrid_mean == pytest.approx(b.predictions[key].hybrid_mean, abs=1e-3)
        assert a.predictions[key].ci90_high == pytest.approx(b.predictions[key].ci90_high, abs=1e-3)
    unchanged = reloaded.learner.to_dict()
    result = reloaded.adapt_online(initial, event, {DBP: 79})
    assert reloaded.learner.to_dict() == unchanged
    assert result["covered_90"] == {} and result["mean_covered_90"] is None
    with pytest.raises(ValueError, match=HEART):
        reloaded.adapt_online(initial, event, {HEART: float("nan")})
    result = reloaded.adapt_online(initial, event, {HEART: 70})
    assert set(result["covered_90"]) == {HEART}
    assert result["online_updates"] == 1
    assert len(reloaded.conformal.states[SBP].calibration_scores) == 10
    after = reloaded.learner.to_dict()
    if backend == "bayesian_rls":
        assert after["weights"][SBP] == unchanged["weights"][SBP]
        assert after["metric_covariances"][SBP] == unchanged["metric_covariances"][SBP]
    else:
        for before_member, after_member in zip(unchanged["members"], after["members"]):
            j = unchanged["metrics"].index(SBP)
            assert before_member["w2"][j] == after_member["w2"][j]
            assert before_member["b2"][j] == after_member["b2"][j]


def test_sparse_no_outcomes_never_reports_a_zero_error():
    data = sparse_records()
    data[86:] = [{} for _ in range(15)]
    _, report = WorldModelTrainer().train(build_dataset_from_records(data))
    assert report.metrics == {}
    assert report.to_dict()["mean_mae_improvement_pct"] is None
    assert report.to_dict()["mean_empirical_coverage_90"] is None
    with pytest.raises(ValueError, match="training and calibration"):
        WorldModelTrainer().train(build_dataset_from_records(data[:66] + [{} for _ in range(35)]))


def test_cli_train_predict_an_actual_single_metric_sqlite_store(tmp_path, capsys):
    directory = tmp_path / "twin"
    ckpt = tmp_path / "checkpoint.json"
    args = ["bio", "train", "--store", str(directory)]
    assert main(args) == 2
    assert "Traceback" not in capsys.readouterr().err
    assert not directory.exists()
    with TwinStore(directory, subject_pseudonym="SUBJ-SYNTH-TEST") as store:
        store.append_observations(
            [observation(day(i) + "T06:00:00Z", 60 + (i % 7)) for i in range(51)],
            source_name="synthetic",
            source_sha256="c" * 64,
        )
    assert main([*args, "--json", "--out", str(ckpt)]) == 0
    summary = json.loads(capsys.readouterr().out)
    assert set(summary["metrics"]) == {HEART}
    assert summary["observation_counts"][HEART]["calibration"] == 10
    assert main(["bio", "predict", "--checkpoint", str(ckpt), "--horizon", "3", "--json"]) == 0
    steps = json.loads(capsys.readouterr().out)["steps"]
    assert len(steps) == 3 and all(set(s["predictions"]) == {HEART} for s in steps)
    assert main(args) == 0
    assert HEART in capsys.readouterr().out
    assert main(["bio", "predict", "--checkpoint", str(ckpt)]) == 0
    assert HEART in capsys.readouterr().out


def test_limited_calibration_and_assumptions_are_visible():
    ds = build_dataset_from_records(
        [{"date": day(i), HEART: 60 + i % 4} for i in [*range(7), *range(10, 20)]]
    )
    predictor, report = WorldModelTrainer().train(ds)
    assert report.fit_diagnostics["limited_calibration"] == [HEART]
    assert report.fit_diagnostics["assumed_action_days"]["sleep_hours"] == 15
    assert report.fit_diagnostics["skipped_calendar_steps"] == 4
    assert predictor.training_summary["limited_calibration"] == [HEART]
