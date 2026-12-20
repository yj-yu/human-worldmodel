"""Longitudinal state-action transition dataset builder for personal World Model training.

Supports three local data sources. Keep fitted individual parameters private.
  1. Local TwinStore longitudinal observations (`from_twin_store`)
  2. Structured daily telemetry/lab records (`from_records`)
  3. Mechanistically realistic personalized subject cohorts (`generate_synthetic_subject_episodes`)
     representing latent N-of-1 physiological phenotypes (e.g., insulin-resistant, salt-sensitive,
     slow-recovery endurance, circadian-sensitive) for walk-forward VVUQ benchmarking.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from itertools import pairwise
from typing import Any

from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState

PREDICTION_TARGET_METRICS: tuple[tuple[str, ScaleLevel, float, float, float], ...] = (
    # (metric_key, scale, default_value, phys_min, phys_max)
    ("fasting_glucose_mg_dl", ScaleLevel.PHYSIOLOGY, 90.0, 55.0, 320.0),
    ("postprandial_peak_glucose_mg_dl", ScaleLevel.PHYSIOLOGY, 128.0, 75.0, 380.0),
    ("resting_hr_bpm", ScaleLevel.PHYSIOLOGY, 62.0, 36.0, 140.0),
    ("hrv_rmssd_ms", ScaleLevel.PHYSIOLOGY, 58.0, 8.0, 180.0),
    ("systolic_bp_mmhg", ScaleLevel.PHYSIOLOGY, 118.0, 80.0, 210.0),
    ("diastolic_bp_mmhg", ScaleLevel.PHYSIOLOGY, 75.0, 45.0, 130.0),
    ("vo2max_ml_kg_min", ScaleLevel.PHYSIOLOGY, 44.0, 16.0, 85.0),
    ("muscle_fatigue_index", ScaleLevel.MUSCULOSKELETAL, 0.25, 0.0, 1.0),
    ("body_mass_kg", ScaleLevel.MUSCULOSKELETAL, 72.0, 35.0, 200.0),
    ("systemic_inflammation_index", ScaleLevel.CELLULAR, 0.22, 0.02, 1.0),
)

TARGET_METRIC_NAMES: tuple[str, ...] = tuple(item[0] for item in PREDICTION_TARGET_METRICS)
TARGET_METRIC_SPEC: dict[str, tuple[ScaleLevel, float, float, float]] = {
    name: (scale, default, lo, hi) for name, scale, default, lo, hi in PREDICTION_TARGET_METRICS
}


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(value)))


def extract_target_vector(state: WorldState) -> dict[str, float]:
    """Extract canonical prediction target values from a WorldState."""
    out: dict[str, float] = {}
    for name, scale, default, lo, hi in PREDICTION_TARGET_METRICS:
        out[name] = _clamp(state.get_metric(scale, name, default), lo, hi)
    return out


def apply_target_vector(state: WorldState, metrics: dict[str, float]) -> WorldState:
    """Return a cloned WorldState updated with predicted canonical target metrics."""
    nxt = state.clone()
    for name, value in metrics.items():
        if name not in TARGET_METRIC_SPEC:
            continue
        scale, _, lo, hi = TARGET_METRIC_SPEC[name]
        nxt.set_metric(scale, name, _clamp(value, lo, hi))
    return nxt


@dataclass(frozen=True)
class StateTransition:
    """Single chronological transition (s_t, a_t) -> s_{t+1}^{obs}."""

    day_index: int
    state_metrics: dict[str, float]
    intervention: Intervention
    next_observed: dict[str, float]
    metadata: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "day_index": self.day_index,
            "state_metrics": {k: round(v, 4) for k, v in self.state_metrics.items()},
            "intervention": {
                "exercise_minutes": round(self.intervention.exercise_minutes, 2),
                "exercise_intensity": round(self.intervention.exercise_intensity, 3),
                "resistance_load_bw": round(self.intervention.resistance_load_bw, 3),
                "sleep_hours": round(self.intervention.sleep_hours, 2),
                "carbohydrate_grams": round(self.intervention.carbohydrate_grams, 1),
                "protein_grams": round(self.intervention.protein_grams, 1),
                "stress_index": round(self.intervention.stress_index, 3),
            },
            "next_observed": {k: round(v, 4) for k, v in self.next_observed.items()},
        }


@dataclass(frozen=True)
class DatasetSplit:
    """Leakage-free chronological split for training, conformal calibration, and testing."""

    train: tuple[StateTransition, ...]
    calibration: tuple[StateTransition, ...]
    test: tuple[StateTransition, ...]


@dataclass(frozen=True)
class LongitudinalDataset:
    """Chronological sequence of state-action-next_state transitions for one subject."""

    subject_pseudonym: str
    transitions: tuple[StateTransition, ...]
    phenotype_label: str = "observed_subject"
    skipped_calendar_steps: int = 0

    def split_chronological(
        self,
        *,
        train_frac: float = 0.65,
        cal_frac: float = 0.20,
    ) -> DatasetSplit:
        """Strictly chronological split (never shuffled) to prevent temporal leakage."""
        n = len(self.transitions)
        if n < 6:
            raise ValueError(f"At least 6 transitions are required for chronological split, got {n}.")
        n_train = max(3, round(n * train_frac))
        n_cal = max(2, round(n * cal_frac))
        if n_train + n_cal >= n:
            n_cal = max(1, (n - n_train) // 2)
            n_train = max(3, n - n_cal - 1)
        return DatasetSplit(
            train=self.transitions[:n_train],
            calibration=self.transitions[n_train : n_train + n_cal],
            test=self.transitions[n_train + n_cal :],
        )


# These are model input units. Unit conversion belongs to the ingestion adapters.
OBSERVATION_UNITS = {
    "fasting_glucose_mg_dl": {"mg/dl"},
    "postprandial_peak_glucose_mg_dl": {"mg/dl"},
    "resting_hr_bpm": {"bpm", "/min", "beats/min"},
    "hrv_rmssd_ms": {"ms"},
    "systolic_bp_mmhg": {"mmhg", "mm[hg]"},
    "diastolic_bp_mmhg": {"mmhg", "mm[hg]"},
    "vo2max_ml_kg_min": {"ml/kg/min", "ml/(kg*min)"},
    "muscle_fatigue_index": {"index", "1", "ratio"},
    "body_mass_kg": {"kg"},
    "systemic_inflammation_index": {"index", "1", "ratio"},
}

ACTION_DEFAULTS = {
    "exercise_minutes": 35.0,
    "exercise_intensity": 0.55,
    "resistance_load_bw": 0.35,
    "sleep_hours": 7.3,
    "carbohydrate_grams": 215.0,
    "protein_grams": 110.0,
    "stress_index": 0.32,
}


def observed_value(name: str, raw: Any) -> float:
    """Check an observation without silently moving it into the model domain."""
    _, _, lo, hi = TARGET_METRIC_SPEC[name]
    value = float(raw)
    if isinstance(raw, bool) or not math.isfinite(value) or not lo <= value <= hi:
        raise ValueError(f"Observation outside supported range for {name}")
    return value


def _day_numbers(records: list[dict[str, Any]]) -> list[int]:
    if all("date" not in row for row in records):
        return list(range(len(records)))
    if any("date" not in row for row in records):
        raise ValueError("Provide date for every daily record or none")
    days = [date.fromisoformat(str(row["date"])).toordinal() for row in records]
    if any(a >= b for a, b in pairwise(days)):
        raise ValueError("Daily records must have distinct dates in increasing order")
    return [d - days[0] for d in days]


def build_dataset_from_records(
    records: list[dict[str, Any]],
    *,
    subject_pseudonym: str = "SUBJ-LOCAL000001",
    phenotype_label: str = "observed_records",
) -> LongitudinalDataset:
    """Form one-day transitions. Undated rows are assumed to be consecutive.

    Optional ISO dates identify gaps. Carry-forward and model defaults are
    allowed on the input side only. Each target is an actual next-day value.
    """
    if len(records) < 2:
        raise ValueError("At least 2 chronological records are required to form state transitions.")
    days = _day_numbers(records)
    observed = [
        {key: observed_value(key, rec[key]) for key in TARGET_METRIC_NAMES if rec.get(key) is not None}
        for rec in records
    ]
    defaults = {name: default for name, _, default, _, _ in PREDICTION_TARGET_METRICS}
    running = dict(defaults)
    last: dict[str, int] = {}
    transitions: list[StateTransition] = []
    for idx, rec in enumerate(records[:-1]):
        day = days[idx]
        if days[idx + 1] != day + 1:
            # Never bridge a time gap or carry a stale input across it.
            running = dict(defaults)
            last.clear()
            continue
        running.update(observed[idx])
        last.update({key: day for key in observed[idx]})
        actions = {
            key: default if rec.get(key) is None else float(rec[key])
            for key, default in ACTION_DEFAULTS.items()
        }
        if any(not math.isfinite(value) for value in actions.values()):
            raise ValueError("Intervention values must be finite")
        transitions.append(
            StateTransition(
                day_index=day,
                state_metrics=dict(running),
                intervention=Intervention(**actions),
                next_observed=observed[idx + 1],
                metadata={
                    "days_since_measurement": {k: day - last[k] if k in last else None for k in defaults},
                    "assumed_actions": [k for k in actions if rec.get(k) is None],
                },
            )
        )
    if not transitions:
        raise ValueError("No consecutive days in the supplied records")
    return LongitudinalDataset(
        subject_pseudonym=subject_pseudonym,
        transitions=tuple(transitions),
        phenotype_label=phenotype_label,
        skipped_calendar_steps=days[-1] - len(transitions),
    )


def build_dataset_from_twin_store(store: Any) -> LongitudinalDataset:
    """Use the latest normalized value per metric and UTC day in a TwinStore."""
    # query_observations returns NormalizedObservation objects in increasing
    # UTC time, then insertion order. A limit would drop the newest records.
    by_day: dict[str, dict[str, Any]] = {}
    for row in store.query_observations():
        if row.metric not in OBSERVATION_UNITS:
            continue
        if row.unit.strip().casefold() not in OBSERVATION_UNITS[row.metric]:
            raise ValueError(f"Unexpected unit for {row.metric}")
        when = datetime.fromisoformat(row.observed_at)
        if when.tzinfo is None:
            when = when.replace(tzinfo=UTC)
        day = when.astimezone(UTC).date().isoformat()
        by_day.setdefault(day, {"date": day})[row.metric] = observed_value(row.metric, row.value)
    if len(by_day) < 2:
        raise ValueError("TwinStore needs supported observations across at least 2 distinct dates")
    return build_dataset_from_records(
        [by_day[d] for d in sorted(by_day)],
        subject_pseudonym=store.subject_pseudonym,
        phenotype_label="twin_store_observed",
    )


# Latent N-of-1 physiological bias profiles representing real individual differences
# not captured by population-average mechanistic parameters.
PHENOTYPE_PROFILES: dict[str, dict[str, float]] = {
    "insulin_sensitive_responder": {
        "glucose_carb_sensitivity": -0.055,
        "glucose_sleep_penalty": 2.5,
        "bp_stress_gain": 3.5,
        "hrv_sleep_gain": 5.2,
        "hr_fitness_offset": -3.2,
        "fatigue_load_gain": -0.06,
        "inflam_stress_gain": 0.04,
    },
    "carb_sensitive_metabolic": {
        "glucose_carb_sensitivity": 0.145,
        "glucose_sleep_penalty": 8.5,
        "bp_stress_gain": 9.5,
        "hrv_sleep_gain": 3.1,
        "hr_fitness_offset": 4.5,
        "fatigue_load_gain": 0.08,
        "inflam_stress_gain": 0.14,
    },
    "salt_stress_hypertensive": {
        "glucose_carb_sensitivity": 0.045,
        "glucose_sleep_penalty": 4.2,
        "bp_stress_gain": 16.5,
        "hrv_sleep_gain": 2.4,
        "hr_fitness_offset": 3.8,
        "fatigue_load_gain": 0.05,
        "inflam_stress_gain": 0.10,
    },
    "slow_recovery_endurance": {
        "glucose_carb_sensitivity": -0.025,
        "glucose_sleep_penalty": 5.0,
        "bp_stress_gain": 4.5,
        "hrv_sleep_gain": 8.5,
        "hr_fitness_offset": -6.0,
        "fatigue_load_gain": 0.22,
        "inflam_stress_gain": 0.09,
    },
}


def generate_synthetic_subject_episodes(
    orchestrator: Any,
    *,
    days: int = 90,
    phenotype: str = "carb_sensitive_metabolic",
    seed: int = 42,
    noise_scale: float = 1.0,
    subject_pseudonym: str = "SUBJ-SYNTH-TRAIN01",
) -> LongitudinalDataset:
    """Generate realistic N-of-1 longitudinal trajectories with structured latent individual residuals.

    The underlying mechanistic orchestrator provides the population physics `f_phys(s_t, a_t)`,
    while the subject's true physiological response includes repeatable individual differences
    (e.g., heightened carbohydrate glycemic spike, stress blood-pressure reactivity, recovery lag)
    plus realistic measurement noise. A trainable World Model must learn these individual residuals
    from chronological history and generalize to unseen future days.
    """
    if phenotype not in PHENOTYPE_PROFILES:
        raise ValueError(f"Unknown phenotype '{phenotype}'. Choose from: {sorted(PHENOTYPE_PROFILES)}")
    prof = PHENOTYPE_PROFILES[phenotype]
    rng = random.Random(seed)

    state = WorldState(subject_pseudonym=subject_pseudonym, timestamp=datetime.now(UTC))
    transitions: list[StateTransition] = []

    for day in range(days):
        # Realistic weekly + stochastic variation in human behavior
        is_weekend = (day % 7) in (5, 6)
        ex_min = _clamp(rng.gauss(52.0 if not is_weekend else 68.0, 22.0), 0.0, 110.0)
        ex_int = _clamp(rng.gauss(0.58, 0.18), 0.10, 0.92)
        res_bw = _clamp(rng.gauss(0.42 if (day % 2 == 0) else 0.15, 0.22), 0.0, 1.0)
        sleep_h = _clamp(rng.gauss(7.1 if not is_weekend else 8.0, 0.95), 4.8, 9.4)
        carbs = _clamp(rng.gauss(225.0, 62.0), 95.0, 380.0)
        protein = _clamp(rng.gauss(115.0, 28.0), 55.0, 195.0)
        stress = _clamp(rng.gauss(0.45 if not is_weekend else 0.22, 0.20), 0.05, 0.95)

        iv = Intervention(
            exercise_minutes=ex_min,
            exercise_intensity=ex_int,
            resistance_load_bw=res_bw,
            sleep_hours=sleep_h,
            carbohydrate_grams=carbs,
            protein_grams=protein,
            stress_index=stress,
        )
        prev_metrics = extract_target_vector(state)
        phys_state, _ = orchestrator.step(state, iv)
        phys_metrics = extract_target_vector(phys_state)

        # True individual physiological residual (smooth function of actions + state)
        sleep_def = max(0.0, 7.5 - sleep_h)
        carb_excess = carbs - 180.0
        ex_load = (ex_min / 60.0) * ex_int
        obs: dict[str, float] = {}

        deltas = {
            "fasting_glucose_mg_dl": 0.038 * prof["glucose_carb_sensitivity"] * carb_excess * 2.4
            + prof["glucose_sleep_penalty"] * sleep_def * 0.72
            - 2.8 * ex_load
            + rng.gauss(0.0, 1.6 * noise_scale),
            "postprandial_peak_glucose_mg_dl": prof["glucose_carb_sensitivity"] * carb_excess * 1.45
            + prof["glucose_sleep_penalty"] * sleep_def * 1.35
            - 6.2 * ex_load
            + rng.gauss(0.0, 2.8 * noise_scale),
            "resting_hr_bpm": prof["hr_fitness_offset"]
            + 3.6 * stress
            + 1.8 * sleep_def
            - 1.4 * ex_load
            + rng.gauss(0.0, 0.9 * noise_scale),
            "hrv_rmssd_ms": prof["hrv_sleep_gain"] * (sleep_h - 7.0)
            - 11.5 * stress
            - 3.5 * ex_load
            + rng.gauss(0.0, 1.8 * noise_scale),
            "systolic_bp_mmhg": prof["bp_stress_gain"] * (stress - 0.25)
            + 2.4 * sleep_def
            - 2.6 * ex_load
            + rng.gauss(0.0, 1.4 * noise_scale),
            "diastolic_bp_mmhg": 0.55 * prof["bp_stress_gain"] * (stress - 0.25)
            + 1.2 * sleep_def
            - 1.3 * ex_load
            + rng.gauss(0.0, 1.0 * noise_scale),
            "vo2max_ml_kg_min": 0.35 * ex_load - 0.08 * sleep_def + rng.gauss(0.0, 0.22 * noise_scale),
            "muscle_fatigue_index": prof["fatigue_load_gain"] * (ex_load + 0.6 * res_bw)
            + 0.045 * sleep_def
            + rng.gauss(0.0, 0.018 * noise_scale),
            "body_mass_kg": 0.0012 * carb_excess - 0.045 * ex_load + rng.gauss(0.0, 0.08 * noise_scale),
            "systemic_inflammation_index": prof["inflam_stress_gain"] * stress
            + 0.028 * sleep_def
            - 0.025 * ex_load
            + rng.gauss(0.0, 0.012 * noise_scale),
        }

        for name, _, _, lo, hi in PREDICTION_TARGET_METRICS:
            obs[name] = _clamp(phys_metrics[name] + deltas[name], lo, hi)

        transitions.append(
            StateTransition(
                day_index=day,
                state_metrics=prev_metrics,
                intervention=iv,
                next_observed=obs,
                metadata={"phenotype": phenotype},
            )
        )
        # Advance closed-loop state to the observed biological state
        state = apply_target_vector(phys_state, obs)

    return LongitudinalDataset(
        subject_pseudonym=subject_pseudonym,
        transitions=tuple(transitions),
        phenotype_label=phenotype,
    )
