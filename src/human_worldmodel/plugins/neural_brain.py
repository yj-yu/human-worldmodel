"""Neural Network (TVB Macro-Brain Kuramoto/Wilson-Cowan), Borbely Sleep & sEMG Plugin."""

from __future__ import annotations

import math
from typing import Any

from human_worldmodel.core.state import (
    BoundaryCondition,
    FidelityLevel,
    Intervention,
    ScaleLevel,
    WorldState,
)
from human_worldmodel.coupling.numerics import clamp, rk4_step
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata, NormalizedObservation

BRAIN_NETWORKS: tuple[str, ...] = (
    "DMN",
    "FPN",
    "Salience",
    "Sensorimotor",
    "Visual",
    "Limbic",
)

# Natural oscillator frequencies (normalized envelope band, rad/s)
_NATURAL_OMEGA: tuple[float, ...] = (0.98, 1.04, 1.02, 1.00, 0.96, 1.06)

# Symmetric 6x6 macro-connectome structural coupling matrix W_ij
_CONNECTOME_W: tuple[tuple[float, ...], ...] = (
    (0.00, 0.72, 0.68, 0.35, 0.30, 0.55),  # DMN
    (0.72, 0.00, 0.80, 0.52, 0.42, 0.40),  # FPN
    (0.68, 0.80, 0.00, 0.48, 0.35, 0.75),  # Salience
    (0.35, 0.52, 0.48, 0.00, 0.65, 0.30),  # Sensorimotor
    (0.30, 0.42, 0.35, 0.65, 0.00, 0.28),  # Visual
    (0.55, 0.40, 0.75, 0.30, 0.28, 0.00),  # Limbic
)


def _hour_sleep_fraction(hour: int, wake_hour: float, sleep_hours: float) -> float:
    """Return exact overlap in [0, 1] of [hour, hour + 1] with the circular sleep interval."""
    dur = clamp(sleep_hours, 0.0, 24.0)
    if dur <= 0.0:
        return 0.0
    if dur >= 24.0:
        return 1.0
    w = wake_hour % 24.0
    end = w + 24.0
    start = end - dur
    overlap = 0.0
    for shift in (0.0, 24.0):
        a = float(hour) + shift
        b = a + 1.0
        lo = max(a, start)
        hi = min(b, end)
        if hi > lo:
            overlap += hi - lo
    return clamp(overlap, 0.0, 1.0)


class NeuralBrainPlugin(BioPlugin):
    """Simulates Two-Process Borbely sleep homeostasis, 6-network Kuramoto/Wilson-Cowan synchrony & sEMG."""

    metadata = BioPluginMetadata(
        plugin_id="bio.neural_brain",
        name="Macro Brain Network (TVB) & Neuromuscular Drive (sEMG)",
        version="0.3.0",
        body_system_ids=("nervous",),
        scale=ScaleLevel.NEURAL,
        execution_order=30,
        supported_modalities=("mri", "dti", "fmri", "eeg", "semg", "wearable"),
        native_python_packages=("tvb", "mne", "brian2"),
        native_cli_tools=(),
        description=(
            "Models Two-Process Borbely sleep homeostasis (Process S + Process C), 6-network "
            "macro-brain Kuramoto/Wilson-Cowan synchrony & E/I balance, and peripheral sEMG drive."
        ),
        temporal_tier=1,
        substep_dt_seconds=3600.0,
        fidelity_basis="abstract_surrogate",
    )

    def __init__(self) -> None:
        super().__init__()
        self._params = {
            "connectome_efficiency_index": 1.0,
            "baseline_sleep_efficiency": 0.88,
            "semg_bilateral_symmetry": 0.96,
            "cns_resilience_factor": 1.0,
        }
        self._param_stds = {
            "connectome_efficiency_index": 0.15,
            "baseline_sleep_efficiency": 0.08,
            "semg_bilateral_symmetry": 0.06,
            "cns_resilience_factor": 0.15,
        }

    def effective_fidelity_basis(self) -> str:
        """Remains abstract_surrogate until L3-L4 DTI/sEMG calibration (or active native TVB/MNE solver)."""
        if self._native_solver_active:
            return "native_solver"
        if self.fidelity.rank >= FidelityLevel.L3.rank:
            return "calibrated_biophysical"
        return self.metadata.fidelity_basis

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, Any]:
        updated: dict[str, float] = {}
        for obs in observations:
            if obs.metric == "sleep_efficiency":
                updated[obs.metric] = self._update_param(
                    "baseline_sleep_efficiency", obs.value, obs.measurement_std or 0.04, min_val=0.5, max_val=1.0
                )
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(FidelityLevel.L1)
            elif obs.metric == "semg_bilateral_symmetry":
                updated[obs.metric] = self._update_param(
                    "semg_bilateral_symmetry", obs.value, obs.measurement_std or 0.02, min_val=0.5, max_val=1.0
                )
                self._evidence_modalities.add("semg")
                self._upgrade_fidelity(FidelityLevel.L3)
            elif obs.metric == "connectome_efficiency_index":
                updated[obs.metric] = self._update_param(
                    "connectome_efficiency_index", obs.value, obs.measurement_std or 0.04, min_val=0.5, max_val=1.5
                )
                self._evidence_modalities.add("dti")
                self._upgrade_fidelity(FidelityLevel.L3)
        if "dti" in self._evidence_modalities and "semg" in self._evidence_modalities:
            self._upgrade_fidelity(FidelityLevel.L4)
        return {"updated_parameters": updated, "fidelity": self.fidelity.value}

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        next_state = state.clone()
        days = max(dt_seconds / 86400.0, 1e-6)

        prev_cns_fatigue = state.get_metric(ScaleLevel.NEURAL, "cns_fatigue_index", 0.2)
        prev_s = state.get_metric(ScaleLevel.NEURAL, "sleep_pressure_process_s", 0.48)

        # --- Step A: Two-Process Borbely Sleep Homeostasis (24 hourly sub-steps) ---
        sleep_eff = self._params["baseline_sleep_efficiency"]
        sleep_hours = clamp(intervention.sleep_hours, 0.0, 24.0)
        stress_index = clamp(intervention.stress_index, 0.0, 1.0)
        ex_int = clamp(intervention.exercise_intensity, 0.0, 2.0)
        ex_min = clamp(intervention.exercise_minutes, 0.0, 1440.0)
        raw_shift = intervention.metadata.get("circadian_shift_hours", 0.0)
        try:
            circadian_shift = clamp(
                float(raw_shift) if not isinstance(raw_shift, bool) else 0.0, -12.0, 12.0
            )
        except (TypeError, ValueError):
            circadian_shift = 0.0

        tau_r = 18.2  # Wake homeostatic rise time constant (hours)
        tau_d = 4.2 / max(0.50, sleep_eff / 0.88)  # Sleep dissipation scaled by sleep efficiency
        s_min, s_max = 0.05, 1.0
        wake_hour = (7.0 + circadian_shift) % 24.0
        acrophase_hour = 16.0 + circadian_shift

        s_val = clamp(prev_s, s_min, s_max)
        sleep_s_24h: list[float] = []
        circadian_c_24h: list[float] = []
        wake_s_samples: list[float] = []
        wake_c_samples: list[float] = []

        for h in range(24):
            sleep_frac = _hour_sleep_fraction(h, wake_hour, sleep_hours)
            wake_frac = 1.0 - sleep_frac
            if sleep_frac > 0.0:
                s_val = s_min + (s_val - s_min) * math.exp(-sleep_frac / tau_d)
            if wake_frac > 0.0:
                s_val = s_max - (s_max - s_val) * math.exp(-wake_frac / tau_r)
            c_val = 0.5 + 0.5 * math.cos(2.0 * math.pi * (float(h) - acrophase_hour) / 24.0)
            sleep_s_24h.append(round(s_val, 4))
            circadian_c_24h.append(round(c_val, 4))
            if wake_frac >= 0.5:
                wake_s_samples.append(s_val)
                wake_c_samples.append(c_val)

        mean_wake_s = sum(wake_s_samples) / len(wake_s_samples) if wake_s_samples else s_val
        mean_wake_c = sum(wake_c_samples) / len(wake_c_samples) if wake_c_samples else 0.5

        if abs(days - 1.0) > 1e-3:
            blend = min(1.0, days)
            sleep_pressure_s = clamp(prev_s + blend * (s_val - prev_s), s_min, s_max)
        else:
            sleep_pressure_s = clamp(s_val, s_min, s_max)

        circadian_alignment = clamp(
            math.exp(-abs(circadian_shift) / 4.0)
            * (min(1.0, sleep_hours / 7.0) ** 0.25)
            * (1.0 - 0.12 * stress_index),
            0.15,
            1.0,
        )
        cognitive_alertness = clamp(
            0.42
            + 0.72 * (1.0 - mean_wake_s) * circadian_alignment
            + 0.15 * (mean_wake_c - 0.5)
            - 0.22 * stress_index,
            0.05,
            1.0,
        )

        # --- Step B: CNS Fatigue Coupled to Borbely Sleep Debt & Circadian Alignment ---
        effective_sleep = sleep_hours * sleep_eff
        sleep_recovery = max(0.05, (effective_sleep / 6.6) * 0.35 * self._params["cns_resilience_factor"])
        sleep_debt_load = max(0.0, mean_wake_s - 0.42) * 0.32 + max(0.0, 1.0 - circadian_alignment) * 0.16
        cns_load = (
            0.22 * stress_index
            + 0.16 * ex_int * (ex_min / 60.0)
            + sleep_debt_load
        )
        cns_fatigue = clamp(prev_cns_fatigue + (cns_load - sleep_recovery) * min(days, 1.5), 0.0, 1.0)

        # --- Step C: 6-Network Kuramoto / Wilson-Cowan Macro-Brain Synchrony (RK4) ---
        n_net = len(BRAIN_NETWORKS)
        k_eff = (
            0.55
            * self._params["connectome_efficiency_index"]
            * (1.0 - 0.45 * cns_fatigue)
            * (0.70 + 0.30 * circadian_alignment)
        )
        disp_scale = 1.0 + 1.4 * stress_index + 0.9 * mean_wake_s + 0.8 * cns_fatigue
        omegas = [1.0 + (w - 1.0) * disp_scale for w in _NATURAL_OMEGA]

        init_spread = 0.35 + 0.90 * cns_fatigue + 0.55 * stress_index
        thetas = [init_spread * (i - 2.5) / 2.5 for i in range(n_net)]

        def _kuramoto_rhs(_t: float, th: list[float]) -> list[float]:
            dth = [0.0] * n_net
            for i in range(n_net):
                coupling_sum = 0.0
                row = _CONNECTOME_W[i]
                ti = th[i]
                for j in range(n_net):
                    if i != j:
                        coupling_sum += row[j] * math.sin(th[j] - ti)
                dth[i] = omegas[i] + (k_eff / n_net) * coupling_sum
            return dth

        dt_k = 0.25
        for step_i in range(20):
            thetas = rk4_step(_kuramoto_rhs, step_i * dt_k, thetas, dt_k)

        sum_cos = sum(math.cos(t) for t in thetas)
        sum_sin = sum(math.sin(t) for t in thetas)
        synchrony_r = clamp(math.hypot(sum_cos, sum_sin) / n_net, 0.0, 1.0)
        mean_phase = math.atan2(sum_sin, sum_cos)

        # Wilson-Cowan E/I mean-field balance proxy
        e_drive = clamp(
            0.48 + 0.24 * stress_index + 0.14 * ex_int + 0.14 * mean_wake_s,
            0.20,
            0.95,
        )
        i_tone = clamp(
            0.50 + 0.15 * (self._params["cns_resilience_factor"] - 1.0) + 0.12 * synchrony_r - 0.16 * cns_fatigue,
            0.25,
            0.95,
        )
        ei_balance_ratio = clamp(e_drive / max(i_tone, 0.25), 0.50, 2.00)

        domain_mod = {
            "DMN": 0.12 * (1.0 - stress_index),
            "FPN": 0.18 * cognitive_alertness,
            "Salience": 0.14 * (0.5 * stress_index + 0.5 * cognitive_alertness),
            "Sensorimotor": 0.22 * ex_int,
            "Visual": 0.10 * cognitive_alertness,
            "Limbic": 0.22 * stress_index,
        }
        network_activity: dict[str, float] = {}
        network_phases: dict[str, float] = {}
        for idx, net_name in enumerate(BRAIN_NETWORKS):
            coherence = 0.5 * (1.0 + math.cos(thetas[idx] - mean_phase))
            act = clamp(0.30 + 0.48 * coherence + domain_mod[net_name], 0.05, 1.0)
            network_activity[net_name] = round(act, 4)
            network_phases[net_name] = round(thetas[idx] % (2.0 * math.pi), 4)

        # --- Step D: Downstream Neuromuscular & Autonomic Coupling ---
        neural_drive_eff = clamp(
            self._params["connectome_efficiency_index"] * (1.0 - 0.28 * cns_fatigue) * (0.90 + 0.10 * synchrony_r),
            0.55,
            1.15,
        )
        autonomic_balance = clamp(
            0.85 - 0.50 * cns_fatigue - 0.22 * stress_index + 0.08 * (circadian_alignment - 0.8),
            0.0,
            1.0,
        )

        cns_epi = max(0.025, self._param_stds["cns_resilience_factor"] * 0.25)
        cns_ale = 0.035

        next_state.set_metric(
            ScaleLevel.NEURAL,
            "cns_fatigue_index",
            round(cns_fatigue, 4),
            self.make_uncertainty_bounds(
                cns_fatigue, epistemic_std=cns_epi, aleatoric_std=cns_ale, min_val=0.0, max_val=1.0, decimals=4
            ),
        )
        next_state.set_metric(ScaleLevel.NEURAL, "neural_drive_efficiency", round(neural_drive_eff, 4))
        next_state.set_metric(ScaleLevel.NEURAL, "autonomic_tone_balance", round(autonomic_balance, 4))
        next_state.set_metric(
            ScaleLevel.NEURAL, "semg_bilateral_symmetry", round(self._params["semg_bilateral_symmetry"], 3)
        )
        # Canonical Pillar 2 neural & sleep metrics
        next_state.set_metric(ScaleLevel.NEURAL, "sleep_pressure_process_s", round(sleep_pressure_s, 4))
        next_state.set_metric(ScaleLevel.NEURAL, "circadian_alignment_index", round(circadian_alignment, 4))
        next_state.set_metric(ScaleLevel.NEURAL, "cognitive_alertness_index", round(cognitive_alertness, 4))
        next_state.set_metric(ScaleLevel.NEURAL, "brain_network_synchrony_r", round(synchrony_r, 4))
        next_state.set_metric(ScaleLevel.NEURAL, "ei_balance_ratio", round(ei_balance_ratio, 4))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        self._set_step_telemetry(
            {
                "sleep_process_s_24h": sleep_s_24h,
                "circadian_process_c_24h": circadian_c_24h,
                "brain_network_activity": network_activity,
                "brain_network_phases_rad": network_phases,
                "brain_network_synchrony_r": round(synchrony_r, 4),
                "ei_balance_ratio": round(ei_balance_ratio, 4),
                "fidelity_basis": self.effective_fidelity_basis(),
                "calibration_status": self.calibration_status(),
            }
        )

        boundaries = (
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.MUSCULOSKELETAL,
                name="neural_motor_drive",
                values={
                    "neural_drive_efficiency": neural_drive_eff,
                    "semg_bilateral_symmetry": self._params["semg_bilateral_symmetry"],
                },
                units={"neural_drive_efficiency": "ratio", "semg_bilateral_symmetry": "ratio"},
            ),
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.PHYSIOLOGY,
                name="autonomic_central_tone",
                values={"autonomic_tone_balance": autonomic_balance, "cns_fatigue_index": cns_fatigue},
                units={"autonomic_tone_balance": "0-1", "cns_fatigue_index": "0-1"},
            ),
        )
        return EngineStepResult(state=next_state, emitted_boundaries=boundaries)
