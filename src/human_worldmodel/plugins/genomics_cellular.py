"""Genomics (30x WGS / PGx / PRS), Blood Multi-Omics & AI Virtual Cell Pathway Graph Plugin."""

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
from human_worldmodel.coupling.numerics import clamp, ensure_finite, rk4_integrate
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata, NormalizedObservation


class GenomicsVirtualCellPlugin(BioPlugin):
    """Provides bottom-up genomic priors, systemic inflammation & signed cellular pathway ODEs."""

    metadata = BioPluginMetadata(
        plugin_id="bio.genomics_virtual_cell",
        name="Genomics, Multi-Omics & AI Virtual Cell Foundation",
        version="0.3.0",
        body_system_ids=("cellular_genomic", "immune_hematologic"),
        scale=ScaleLevel.CELLULAR,
        execution_order=10,
        supported_modalities=("wgs", "blood_lab", "multiomics", "epigenetics"),
        native_python_packages=("torch", "anndata", "cyvcf2"),
        native_cli_tools=("bcftools",),
        description=(
            "Integrates 30x WGS variants (PGx & PRS priors), DNA methylation age, blood "
            "inflammatory/omics markers, and a signed cellular signaling pathway perturbation "
            "graph (mTOR/AMPK/NF-kB/NRF2/INSR/ATP/ROS) to emit modifiers to higher scales."
        ),
        temporal_tier=4,
        substep_dt_seconds=None,
        fidelity_basis="abstract_surrogate",
    )

    def __init__(self) -> None:
        super().__init__()
        self._params = {
            "genetic_insulin_prior": 1.0,
            "genetic_mps_prior": 1.0,  # Muscle protein synthesis responsiveness
            "baseline_hs_crp_mg_l": 0.9,
            "epigenetic_age_accel_yr": 0.0,
            "oxidative_stress_sensitivity": 1.0,
            "wbc_10e3_ul": 6.0,
            # Pillar 1 PGx & PRS genomic priors (Zero-PHI scalar summaries)
            "pgx_cyp2c19_activity_score": 2.0,
            "pgx_cyp2d6_activity_score": 2.0,
            "pgx_slco1b1_activity_score": 2.0,
            "pgx_caffeine_metabolism_prior": 1.0,
            "pgx_vkorc1_sensitivity_prior": 1.0,
            "prs_cardiometabolic_prior": 0.0,
            "prs_musculoskeletal_prior": 0.0,
            "prs_longevity_prior": 0.0,
        }
        self._param_stds = {
            "genetic_insulin_prior": 0.18,
            "genetic_mps_prior": 0.15,
            "baseline_hs_crp_mg_l": 0.6,
            "epigenetic_age_accel_yr": 2.5,
            "oxidative_stress_sensitivity": 0.2,
            "wbc_10e3_ul": 1.2,
            "pgx_cyp2c19_activity_score": 0.35,
            "pgx_cyp2d6_activity_score": 0.35,
            "pgx_slco1b1_activity_score": 0.30,
            "pgx_caffeine_metabolism_prior": 0.15,
            "pgx_vkorc1_sensitivity_prior": 0.15,
            "prs_cardiometabolic_prior": 0.80,
            "prs_musculoskeletal_prior": 0.80,
            "prs_longevity_prior": 0.80,
        }

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, Any]:
        updated: dict[str, float] = {}
        pgx_prs_specs: dict[str, tuple[float, float, float]] = {
            "pgx_cyp2c19_activity_score": (0.15, 0.0, 3.0),
            "pgx_cyp2d6_activity_score": (0.15, 0.0, 3.0),
            "pgx_slco1b1_activity_score": (0.10, 0.5, 2.0),
            "pgx_caffeine_metabolism_prior": (0.06, 0.6, 1.5),
            "pgx_vkorc1_sensitivity_prior": (0.06, 0.8, 1.8),
            "prs_cardiometabolic_prior": (0.25, -3.0, 3.0),
            "prs_musculoskeletal_prior": (0.25, -3.0, 3.0),
            "prs_longevity_prior": (0.25, -3.0, 3.0),
        }

        for obs in observations:
            m = obs.metric
            if m == "hs_crp_mg_l":
                updated[m] = self._update_param(
                    "baseline_hs_crp_mg_l", obs.value, obs.measurement_std or 0.25, min_val=0.05, max_val=30.0
                )
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(FidelityLevel.L1)
            elif m == "wbc_10e3_ul":
                updated[m] = self._update_param(
                    "wbc_10e3_ul", obs.value, obs.measurement_std or 0.4, min_val=1.5, max_val=25.0
                )
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(FidelityLevel.L1)
            elif m == "genetic_insulin_prior":
                updated[m] = self._update_param(
                    "genetic_insulin_prior", obs.value, obs.measurement_std or 0.05, min_val=0.6, max_val=1.4
                )
                self._evidence_modalities.add("wgs")
                self._upgrade_fidelity(FidelityLevel.L2)
            elif m == "genetic_mps_prior":
                updated[m] = self._update_param(
                    "genetic_mps_prior", obs.value, obs.measurement_std or 0.05, min_val=0.7, max_val=1.4
                )
                self._evidence_modalities.add("wgs")
                self._upgrade_fidelity(FidelityLevel.L2)
            elif m == "epigenetic_age_accel_yr":
                updated[m] = self._update_param(
                    "epigenetic_age_accel_yr", obs.value, obs.measurement_std or 0.6, min_val=-12.0, max_val=15.0
                )
                self._evidence_modalities.add("epigenetics")
                self._upgrade_fidelity(FidelityLevel.L3)
            elif m == "oxidative_stress_sensitivity":
                updated[m] = self._update_param(
                    "oxidative_stress_sensitivity", obs.value, obs.measurement_std or 0.08, min_val=0.5, max_val=2.0
                )
                self._evidence_modalities.add("multiomics")
                self._upgrade_fidelity(FidelityLevel.L4)
            elif m in pgx_prs_specs:
                default_std, lo, hi = pgx_prs_specs[m]
                updated[m] = self._update_param(
                    m, obs.value, obs.measurement_std or default_std, min_val=lo, max_val=hi
                )
                self._evidence_modalities.add("wgs")
                self._upgrade_fidelity(FidelityLevel.L2)

        if "wgs" in self._evidence_modalities and (
            "multiomics" in self._evidence_modalities or "epigenetics" in self._evidence_modalities
        ):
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

        # Read prior cellular pathway state (stateless on self._params for scenario isolation)
        m0 = clamp(ensure_finite(state.get_metric(ScaleLevel.CELLULAR, "pathway_mtor_activity", 0.50), 0.50), 0.02, 1.0)
        a0 = clamp(ensure_finite(state.get_metric(ScaleLevel.CELLULAR, "pathway_ampk_activity", 0.45), 0.45), 0.02, 1.0)
        n0 = clamp(ensure_finite(state.get_metric(ScaleLevel.CELLULAR, "pathway_nfkb_activity", 0.25), 0.25), 0.02, 1.0)
        rf0 = clamp(ensure_finite(state.get_metric(ScaleLevel.CELLULAR, "pathway_nrf2_activity", 0.50), 0.50), 0.02, 1.0)
        ir0 = clamp(0.70 * self._params["genetic_insulin_prior"], 0.25, 0.95)
        atp0 = clamp(
            ensure_finite(state.get_metric(ScaleLevel.CELLULAR, "mitochondrial_atp_flux_index", 0.65), 0.65),
            0.02,
            1.0,
        )
        ros0 = clamp(ensure_finite(state.get_metric(ScaleLevel.CELLULAR, "cellular_ros_index", 0.22), 0.22), 0.02, 1.0)

        # Cross-day feedback from physiology scale
        glycogen = clamp(
            ensure_finite(state.get_metric(ScaleLevel.PHYSIOLOGY, "glycogen_store_ratio", 0.80), 0.80),
            0.0,
            1.5,
        )
        liver_fat = clamp(
            ensure_finite(state.get_metric(ScaleLevel.PHYSIOLOGY, "liver_fat_pdff_pct", 4.5), 4.5),
            0.5,
            50.0,
        )

        prs_cm_mod = clamp(1.0 - 0.06 * self._params["prs_cardiometabolic_prior"], 0.80, 1.20)
        prs_msk_mod = clamp(1.0 + 0.05 * self._params["prs_musculoskeletal_prior"], 0.85, 1.15)
        prs_long_mod = clamp(1.0 + 0.05 * self._params["prs_longevity_prior"], 0.85, 1.15)
        ox_sens = self._params["oxidative_stress_sensitivity"]

        ex_min = clamp(intervention.exercise_minutes, 0.0, 1440.0)
        ex_int = clamp(intervention.exercise_intensity, 0.0, 2.0)
        res_bw = clamp(intervention.resistance_load_bw, 0.0, 10.0)
        sleep_h = clamp(intervention.sleep_hours, 0.0, 24.0)
        carbs = clamp(intervention.carbohydrate_grams, 0.0, 2000.0)
        protein = clamp(intervention.protein_grams, 0.0, 500.0)
        stress = clamp(intervention.stress_index, 0.0, 1.0)

        ex_hours = ex_min / 60.0
        u_mtor = clamp(
            (0.28 + 0.35 * min(1.3, protein / 120.0) + 0.25 * min(1.2, res_bw))
            * self._params["genetic_mps_prior"]
            * prs_msk_mod,
            0.10,
            1.0,
        )
        u_ampk = clamp(
            0.22
            + 0.42 * ex_hours * max(0.2, ex_int)
            + 0.25 * max(0.0, 0.85 - glycogen)
            + 0.15 * max(0.0, 220.0 - carbs) / 220.0,
            0.05,
            1.0,
        )
        u_nfkb = clamp(
            (
                min(0.55, self._params["baseline_hs_crp_mg_l"] / 5.0)
                + max(0.0, 7.2 - sleep_h) * 0.08
                + max(0.0, stress - 0.25) * 0.32
                + max(0.0, liver_fat - 5.0) * 0.015
            )
            * ox_sens,
            0.05,
            1.0,
        )
        u_nrf2 = clamp(
            (
                0.32
                + 0.28 * min(1.0, ex_hours * (0.4 + 0.6 * ex_int))
                + 0.15 * min(1.1, sleep_h / 7.5)
            )
            * prs_long_mod,
            0.10,
            1.0,
        )

        # Signed 7-node cross-talk ODE integrated with RK4
        rates = (1.4, 1.6, 0.9, 1.1, 1.2, 1.3, 1.5)
        gen_ins = self._params["genetic_insulin_prior"]

        def _pathway_rhs(_t: float, y: list[float]) -> list[float]:
            m, a, n, rf, ir, atp, ros = y
            m_tgt = clamp(u_mtor * (1.0 - 0.28 * a) * (1.0 - 0.28 * n) * (0.80 + 0.25 * ir), 0.08, 1.0)
            a_tgt = clamp(u_ampk + 0.18 * (1.0 - atp) - 0.10 * m, 0.08, 1.0)
            n_tgt = clamp(u_nfkb + 0.24 * ros - 0.22 * a - 0.24 * rf, 0.05, 1.0)
            rf_tgt = clamp(u_nrf2 + 0.16 * ros + 0.15 * a - 0.12 * n, 0.10, 1.0)
            ir_tgt = clamp(
                0.72 * gen_ins * prs_cm_mod * (1.0 - 0.38 * n - 0.18 * ros) + 0.18 * a,
                0.20,
                1.0,
            )
            atp_tgt = clamp(0.58 + 0.28 * a + 0.16 * rf - 0.25 * ros - 0.15 * n, 0.15, 1.0)
            ros_tgt = clamp(
                (0.18 + 0.30 * n + 0.16 * ex_int * ex_hours + 0.15 * stress)
                * ox_sens
                - 0.30 * rf
                - 0.10 * a,
                0.04,
                1.0,
            )
            targets = (m_tgt, a_tgt, n_tgt, rf_tgt, ir_tgt, atp_tgt, ros_tgt)
            return [rates[i] * (targets[i] - y[i]) for i in range(7)]

        n_sub = min(1024, max(4, int(math.ceil(days * 8.0))))
        dt_sub = days / n_sub
        _, ys = rk4_integrate(
            _pathway_rhs,
            0.0,
            [m0, a0, n0, rf0, ir0, atp0, ros0],
            dt_sub,
            n_sub,
            bounds=[(0.02, 1.0)] * 7,
        )
        mtor, ampk, nfkb, nrf2, insr, atp_flux, ros = ys[-1]

        inflammation = clamp(
            0.60 * nfkb + 0.25 * ros + 0.15 * min(1.0, self._params["baseline_hs_crp_mg_l"] / 4.0),
            0.05,
            1.0,
        )
        insulin_mod = clamp(
            gen_ins * prs_cm_mod * (0.68 + 0.48 * insr) * (1.0 - 0.15 * inflammation),
            0.60,
            1.35,
        )
        mps_mod = clamp(
            self._params["genetic_mps_prior"] * prs_msk_mod * (0.72 + 0.45 * mtor) * (1.0 - 0.12 * inflammation),
            0.65,
            1.35,
        )

        infl_epi = max(0.015, self._param_stds["baseline_hs_crp_mg_l"] * 0.09)
        infl_ale = 0.035

        next_state.set_metric(
            ScaleLevel.CELLULAR,
            "systemic_inflammation_index",
            round(inflammation, 4),
            self.make_uncertainty_bounds(
                inflammation, epistemic_std=infl_epi, aleatoric_std=infl_ale, min_val=0.0, max_val=1.0, decimals=4
            ),
        )
        next_state.set_metric(ScaleLevel.CELLULAR, "insulin_sensitivity_modifier", round(insulin_mod, 4))
        next_state.set_metric(ScaleLevel.CELLULAR, "mps_rate_modifier", round(mps_mod, 4))
        next_state.set_metric(
            ScaleLevel.CELLULAR, "epigenetic_age_accel_yr", round(self._params["epigenetic_age_accel_yr"], 2)
        )
        # Canonical Pillar 2 cellular pathway metrics
        next_state.set_metric(ScaleLevel.CELLULAR, "pathway_mtor_activity", round(mtor, 4))
        next_state.set_metric(ScaleLevel.CELLULAR, "pathway_ampk_activity", round(ampk, 4))
        next_state.set_metric(ScaleLevel.CELLULAR, "pathway_nfkb_activity", round(nfkb, 4))
        next_state.set_metric(ScaleLevel.CELLULAR, "pathway_nrf2_activity", round(nrf2, 4))
        next_state.set_metric(ScaleLevel.CELLULAR, "mitochondrial_atp_flux_index", round(atp_flux, 4))
        next_state.set_metric(ScaleLevel.CELLULAR, "cellular_ros_index", round(ros, 4))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        # 24-point intra-day mitochondrial ATP flux waveform & pathway graph telemetry
        raw_ex_hr = intervention.metadata.get("exercise_hour", 17.0)
        try:
            exercise_hour = clamp(
                float(raw_ex_hr) if not isinstance(raw_ex_hr, bool) else 17.0, 0.0, 23.99
            )
        except (TypeError, ValueError):
            exercise_hour = 17.0
        sigma_h = max(0.75, ex_min / 60.0)
        atp_24h: list[float] = []
        for h in range(24):
            diurnal = 0.92 + 0.08 * math.cos(2.0 * math.pi * (float(h) - 15.0) / 24.0)
            burst = 0.0
            if ex_min > 0:
                dh = min(abs(h - exercise_hour), 24.0 - abs(h - exercise_hour))
                burst = 0.18 * ex_int * math.exp(-0.5 * (dh / sigma_h) ** 2)
            atp_24h.append(round(clamp(atp_flux * diurnal + burst, 0.10, 1.0), 4))

        basis = self.effective_fidelity_basis()
        self._set_step_telemetry(
            {
                "atp_flux_24h": atp_24h,
                "pathway_graph": {
                    "mtor": round(mtor, 4),
                    "ampk": round(ampk, 4),
                    "nfkb": round(nfkb, 4),
                    "nrf2": round(nrf2, 4),
                    "insulin_receptor": round(insr, 4),
                    "mitochondrial_atp_flux": round(atp_flux, 4),
                    "cellular_ros": round(ros, 4),
                },
                "fidelity_basis": basis,
                "calibration_status": self.calibration_status(),
            }
        )

        boundaries = (
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.PHYSIOLOGY,
                name="cellular_metabolic_modifiers",
                values={
                    "insulin_sensitivity_modifier": insulin_mod,
                    "systemic_inflammation_index": inflammation,
                    "pathway_ampk_activity": ampk,
                    "mitochondrial_atp_flux_index": atp_flux,
                },
                units={
                    "insulin_sensitivity_modifier": "ratio",
                    "systemic_inflammation_index": "0-1",
                    "pathway_ampk_activity": "0-1",
                    "mitochondrial_atp_flux_index": "0-1",
                },
            ),
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.MUSCULOSKELETAL,
                name="cellular_anabolic_modifiers",
                values={
                    "mps_rate_modifier": mps_mod,
                    "systemic_inflammation_index": inflammation,
                    "pathway_mtor_activity": mtor,
                },
                units={
                    "mps_rate_modifier": "ratio",
                    "systemic_inflammation_index": "0-1",
                    "pathway_mtor_activity": "0-1",
                },
            ),
        )
        return EngineStepResult(state=next_state, emitted_boundaries=boundaries)
