"""24-hour Suprachiasmatic Nucleus (SCN) master clock & peripheral organ chronobiology engine."""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Any


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(value)))


def _wrap_hour_diff(hour: float, ref_hour: float) -> float:
    """Signed circular distance in hours within [-12, +12]."""
    diff = (hour - ref_hour) % 24.0
    if diff > 12.0:
        diff -= 24.0
    return diff


@dataclass(frozen=True)
class CircadianHourPoint:
    """Physiological circadian state at a specific clock hour (0..23)."""

    hour: int
    cortisol_ug_dl: float
    melatonin_pg_ml: float
    core_temp_c: float
    insulin_sensitivity_multiplier: float
    cognitive_alertness: float

    def to_dict(self) -> dict[str, Any]:
        return {
            "hour": self.hour,
            "cortisol_ug_dl": round(self.cortisol_ug_dl, 2),
            "melatonin_pg_ml": round(self.melatonin_pg_ml, 2),
            "core_temp_c": round(self.core_temp_c, 3),
            "insulin_sensitivity_multiplier": round(self.insulin_sensitivity_multiplier, 3),
            "cognitive_alertness": round(self.cognitive_alertness, 3),
        }


@dataclass(frozen=True)
class CircadianProfile:
    """Full 24-hour SCN & peripheral clock summary including misalignment penalties."""

    wake_hour: float
    dlmo_hour: float
    social_jetlag_hours: float
    last_meal_hour: float
    circadian_alignment_score: float  # 0..1 (1.0 = optimal phase alignment)
    peripheral_desynchrony_index: float  # 0..1 (0.0 = synchronized)
    daily_mean_cortisol_ug_dl: float
    peak_car_cortisol_ug_dl: float
    peak_melatonin_pg_ml: float
    meal_timing_glucose_penalty_mg_dl: float
    hourly_curve: tuple[CircadianHourPoint, ...]

    def to_dict(self) -> dict[str, Any]:
        return {
            "wake_hour": round(self.wake_hour, 2),
            "dlmo_hour": round(self.dlmo_hour, 2),
            "social_jetlag_hours": round(self.social_jetlag_hours, 2),
            "last_meal_hour": round(self.last_meal_hour, 2),
            "circadian_alignment_score": round(self.circadian_alignment_score, 4),
            "peripheral_desynchrony_index": round(self.peripheral_desynchrony_index, 4),
            "daily_mean_cortisol_ug_dl": round(self.daily_mean_cortisol_ug_dl, 2),
            "peak_car_cortisol_ug_dl": round(self.peak_car_cortisol_ug_dl, 2),
            "peak_melatonin_pg_ml": round(self.peak_melatonin_pg_ml, 2),
            "meal_timing_glucose_penalty_mg_dl": round(self.meal_timing_glucose_penalty_mg_dl, 2),
            "hourly_curve": [pt.to_dict() for pt in self.hourly_curve],
        }


class CircadianClockEngine:
    """Models 24-hour SCN & peripheral clock rhythms (CAR, DLMO, CBT, insulin timing)."""

    def __init__(self, habitual_wake_hour: float = 7.0) -> None:
        self.habitual_wake_hour = float(habitual_wake_hour) % 24.0

    def evaluate_day(
        self,
        *,
        sleep_hours: float = 7.5,
        stress_index: float = 0.3,
        social_jetlag_hours: float = 0.0,
        last_meal_hour: float = 19.5,
        evening_light_exposure: float = 0.25,
    ) -> CircadianProfile:
        """Generate a 24-hour circadian profile and quantify central/peripheral desynchrony."""
        wake = (self.habitual_wake_hour + social_jetlag_hours) % 24.0
        # Dim-Light Melatonin Onset typically ~14 hours after habitual wake
        dlmo = (self.habitual_wake_hour + 14.0 + 0.6 * evening_light_exposure) % 24.0
        cbt_nadir = (self.habitual_wake_hour - 2.0) % 24.0

        jetlag_mag = abs(social_jetlag_hours)
        # Late meals close to/after DLMO uncouple hepatic & pancreatic clocks from SCN
        hours_after_dlmo = _wrap_hour_diff(last_meal_hour, dlmo)
        late_meal_misalignment = _clamp((hours_after_dlmo + 1.5) / 4.5, 0.0, 1.0)
        sleep_debt_factor = _clamp((7.5 - sleep_hours) / 3.5, 0.0, 1.0)

        peripheral_desync = _clamp(
            0.38 * _clamp(jetlag_mag / 4.0, 0.0, 1.0)
            + 0.34 * late_meal_misalignment
            + 0.16 * _clamp(evening_light_exposure, 0.0, 1.0)
            + 0.12 * sleep_debt_factor,
            0.0,
            1.0,
        )
        alignment = _clamp(1.0 - peripheral_desync, 0.1, 1.0)

        # Chronic stress flattens diurnal cortisol slope while elevating nadir
        stress_clamped = _clamp(stress_index, 0.0, 1.0)
        cortisol_baseline = 5.0 + 5.5 * stress_clamped + 2.2 * sleep_debt_factor
        car_amplitude = max(4.0, 12.5 * alignment - 2.0 * stress_clamped)
        melatonin_peak = max(12.0, (62.0 - 24.0 * _clamp(evening_light_exposure, 0.0, 1.0)) * (0.65 + 0.35 * alignment))

        hourly: list[CircadianHourPoint] = []
        for h in range(24):
            # Cortisol Awakening Response peaks ~0.6h post-wake, nadir near midnight
            dt_car = _wrap_hour_diff(float(h), (wake + 0.6) % 24.0)
            car_pulse = car_amplitude * math.exp(-0.5 * (dt_car / 1.45) ** 2)
            diurnal_cort = 3.6 * math.cos(2.0 * math.pi * (h - (wake + 2.5)) / 24.0)
            cortisol = max(2.0, cortisol_baseline + car_pulse + diurnal_cort)

            # Melatonin pineal secretion peaks ~5 hours after DLMO
            dt_mel = _wrap_hour_diff(float(h), (dlmo + 5.0) % 24.0)
            melatonin = 2.0 + melatonin_peak * math.exp(-0.5 * (dt_mel / 2.6) ** 2)

            # Core Body Temperature (36.45 C nadir to ~37.25 C peak)
            cbt = 36.85 - 0.38 * math.cos(2.0 * math.pi * (h - cbt_nadir) / 24.0)

            # Insulin sensitivity highest in biological morning, suppressed during melatonin window
            mel_suppress = 0.24 * (melatonin / max(melatonin_peak, 1.0))
            morning_phase = 0.13 * math.cos(2.0 * math.pi * (h - (wake + 2.5)) / 24.0)
            ins_mult = _clamp((1.0 + morning_phase - mel_suppress) * (0.88 + 0.12 * alignment), 0.62, 1.20)

            # Cognitive alertness tracks CBT + homeostatic wake progression
            alertness = _clamp(
                0.55 + 0.35 * math.sin(2.0 * math.pi * (h - (cbt_nadir + 6.0)) / 24.0) - 0.18 * sleep_debt_factor - 0.12 * peripheral_desync,
                0.08,
                1.0,
            )

            hourly.append(
                CircadianHourPoint(
                    hour=h,
                    cortisol_ug_dl=cortisol,
                    melatonin_pg_ml=melatonin,
                    core_temp_c=cbt,
                    insulin_sensitivity_multiplier=ins_mult,
                    cognitive_alertness=alertness,
                )
            )

        mean_cort = sum(p.cortisol_ug_dl for p in hourly) / 24.0
        peak_cort = max(p.cortisol_ug_dl for p in hourly)
        peak_mel = max(p.melatonin_pg_ml for p in hourly)
        meal_glucose_penalty = round(late_meal_misalignment * 11.5 + peripheral_desync * 4.0, 2)

        return CircadianProfile(
            wake_hour=wake,
            dlmo_hour=dlmo,
            social_jetlag_hours=social_jetlag_hours,
            last_meal_hour=last_meal_hour,
            circadian_alignment_score=alignment,
            peripheral_desynchrony_index=peripheral_desync,
            daily_mean_cortisol_ug_dl=mean_cort,
            peak_car_cortisol_ug_dl=peak_cort,
            peak_melatonin_pg_ml=peak_mel,
            meal_timing_glucose_penalty_mg_dl=meal_glucose_penalty,
            hourly_curve=tuple(hourly),
        )
