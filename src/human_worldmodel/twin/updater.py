"""Live TwinUpdater: ingests any new clinical/MRI/sensor file and updates the entire Human World Model."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
from typing import Any

from human_worldmodel.core.state import Intervention, UncertaintyBounds, WorldState
from human_worldmodel.coupling.assimilation import (
    DriftDetector,
    KalmanBayesianAssimilator,
    check_clinical_outliers,
)
from human_worldmodel.coupling.numerics import Z90, Z95
from human_worldmodel.plugins.base import NormalizedObservation
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.twin.normalizer import UniversalDataNormalizer
from human_worldmodel.twin.store import TwinStore

_Z95_OVER_Z90 = Z95 / Z90


@dataclass(frozen=True)
class TwinUpdateReport:
    """Summary of what changed in the digital twin after assimilating new data."""

    source_name: str
    source_sha256: str
    observations_ingested: int
    plugins_updated: dict[str, dict[str, Any]]
    system_fidelities: dict[str, str]
    vvuq_residuals_logged: int
    latest_world_state: WorldState
    duplicate_source_skipped: bool = False
    drift_alerts: tuple[dict[str, Any], ...] = ()
    clinical_escalations: tuple[dict[str, Any], ...] = ()


def _infer_adapter_tag(observations: list[NormalizedObservation], default_tag: str) -> str:
    for obs in observations:
        adapter = obs.metadata.get("adapter")
        if isinstance(adapter, str) and adapter.strip():
            return adapter.strip()
        panel = obs.metadata.get("panel")
        if isinstance(panel, str) and panel.strip():
            return "vcf_genomics"
    return default_tag


def _parse_utc_iso(ts: str | None) -> datetime | None:
    if not ts or not isinstance(ts, str):
        return None
    raw = ts.strip()
    if not raw:
        return None
    if raw.endswith(("Z", "z")):
        raw = raw[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(raw)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class TwinUpdater:
    """End-to-end auto-assimilation pipeline: Dedup -> Ingest -> Kalman/Bayesian -> VVUQ -> Drift -> Persist."""

    def __init__(
        self,
        store: TwinStore,
        registry: BioPluginRegistry | None = None,
        normalizer: UniversalDataNormalizer | None = None,
        assimilator: KalmanBayesianAssimilator | None = None,
        drift_detector: DriftDetector | None = None,
    ) -> None:
        self.store = store
        self.registry = registry or BioPluginRegistry.with_builtin_pack()
        self.store.hydrate_registry(self.registry)
        self.normalizer = normalizer or UniversalDataNormalizer()
        if assimilator is not None:
            self.assimilator = assimilator
        else:
            self.assimilator = KalmanBayesianAssimilator.from_registry(self.registry)
            saved_kalman = self.store.data.get("kalman_state")
            if isinstance(saved_kalman, dict):
                self.assimilator.load_state(saved_kalman)
        self.drift_detector = drift_detector or DriftDetector()

    def _load_saved_world_state(self) -> WorldState | None:
        saved = self.store.data.get("latest_world_state")
        if not isinstance(saved, dict):
            return None
        ts = _parse_utc_iso(str(saved.get("timestamp") or "")) or datetime.now(timezone.utc)
        scales: dict[str, dict[str, float]] = {}
        for sk, metrics in saved.get("scales", {}).items():
            if isinstance(metrics, dict):
                scales[str(sk)] = {str(mk): float(mv) for mk, mv in metrics.items()}
        uncertainty: dict[str, UncertaintyBounds] = {}
        for uk, bounds in saved.get("uncertainty", {}).items():
            if isinstance(bounds, dict) and "ci90_low" in bounds and "ci90_high" in bounds:
                uncertainty[str(uk)] = UncertaintyBounds(
                    ci90_low=float(bounds["ci90_low"]),
                    ci90_high=float(bounds["ci90_high"]),
                    ci50_low=float(bounds["ci50_low"]) if bounds.get("ci50_low") is not None else None,
                    ci50_high=float(bounds["ci50_high"]) if bounds.get("ci50_high") is not None else None,
                    ci95_low=float(bounds["ci95_low"]) if bounds.get("ci95_low") is not None else None,
                    ci95_high=float(bounds["ci95_high"]) if bounds.get("ci95_high") is not None else None,
                    epistemic_std=float(bounds["epistemic_std"]) if bounds.get("epistemic_std") is not None else None,
                    aleatoric_std=float(bounds["aleatoric_std"]) if bounds.get("aleatoric_std") is not None else None,
                )
        return WorldState(
            subject_pseudonym=str(saved.get("subject_pseudonym", self.store.subject_pseudonym)),
            timestamp=ts,
            scales=scales,
            uncertainty=uncertainty,
            provenance=list(saved.get("provenance", [])),
        )

    def _current_or_baseline_state(self) -> WorldState:
        saved_ws = self._load_saved_world_state()
        if saved_ws is not None:
            return saved_ws

        orchestrator = self.registry.build_orchestrator()
        seed_state = WorldState(
            subject_pseudonym=self.store.subject_pseudonym,
            timestamp=datetime.now(timezone.utc),
        )
        baseline_state, _ = orchestrator.step(seed_state, Intervention())
        return baseline_state

    def ingest_file(self, path: Path, *, force: bool = False) -> TwinUpdateReport:
        file_path = Path(path)
        sha256 = hashlib.sha256(file_path.read_bytes()).hexdigest()
        if not force and self.store.has_ingested_sha256(sha256):
            return TwinUpdateReport(
                source_name=file_path.name,
                source_sha256=sha256,
                observations_ingested=0,
                plugins_updated={},
                system_fidelities=dict(self.store.data.get("system_fidelities", {})),
                vvuq_residuals_logged=0,
                latest_world_state=self._current_or_baseline_state(),
                duplicate_source_skipped=True,
            )

        observations = self.normalizer.normalize_file(
            file_path, subject_pseudonym=self.store.subject_pseudonym
        )
        adapter_tag = _infer_adapter_tag(observations, file_path.suffix.lstrip(".").lower() or "file")
        return self.assimilate_observations(
            observations,
            source_name=file_path.name,
            source_sha256=sha256,
            force=force,
            adapter=adapter_tag,
        )

    def ingest_dict(
        self,
        payload: dict[str, Any],
        *,
        source_name: str = "inline_payload",
        force: bool = False,
    ) -> TwinUpdateReport:
        canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)
        sha256 = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
        if not force and self.store.has_ingested_sha256(sha256):
            return TwinUpdateReport(
                source_name=source_name,
                source_sha256=sha256,
                observations_ingested=0,
                plugins_updated={},
                system_fidelities=dict(self.store.data.get("system_fidelities", {})),
                vvuq_residuals_logged=0,
                latest_world_state=self._current_or_baseline_state(),
                duplicate_source_skipped=True,
            )

        observations = self.normalizer.normalize_json_payload(
            payload, subject_pseudonym=self.store.subject_pseudonym, source=source_name
        )
        adapter_tag = _infer_adapter_tag(observations, "dict")
        return self.assimilate_observations(
            observations,
            source_name=source_name,
            source_sha256=sha256,
            force=force,
            adapter=adapter_tag,
        )

    def assimilate_observations(
        self,
        observations: list[NormalizedObservation],
        *,
        source_name: str,
        source_sha256: str,
        force: bool = False,
        adapter: str = "generic",
    ) -> TwinUpdateReport:
        # 0. Source-level SHA-256 deduplication
        if not force and self.store.has_ingested_sha256(source_sha256):
            return TwinUpdateReport(
                source_name=source_name,
                source_sha256=source_sha256,
                observations_ingested=0,
                plugins_updated={},
                system_fidelities=dict(self.store.data.get("system_fidelities", {})),
                vvuq_residuals_logged=0,
                latest_world_state=self._current_or_baseline_state(),
                duplicate_source_skipped=True,
            )

        # 0.5 Atomic upfront observation validation BEFORE any SQLite write
        for idx, obs in enumerate(observations):
            if (
                isinstance(obs.value, bool)
                or not isinstance(obs.value, (int, float))
                or not math.isfinite(float(obs.value))
            ):
                raise ValueError(
                    f"Observation[{idx}] ({obs.metric!r}) has non-finite value={obs.value!r}"
                )
            if obs.measurement_std is not None:
                if (
                    isinstance(obs.measurement_std, bool)
                    or not isinstance(obs.measurement_std, (int, float))
                    or not math.isfinite(float(obs.measurement_std))
                    or float(obs.measurement_std) <= 0.0
                    or not math.isfinite(float(obs.measurement_std) * float(obs.measurement_std))
                ):
                    raise ValueError(
                        f"Observation[{idx}] ({obs.metric!r}) has invalid measurement_std="
                        f"{obs.measurement_std!r}; must be finite, > 0, and have finite variance"
                    )

        # 1. Observation-level dedup & SQLite persistence
        newly_inserted = self.store._append_observations(
            observations,
            source_name=source_name,
            source_sha256=source_sha256,
            adapter=adapter,
            status="force_reingested" if force else "ingested",
        )
        effective_obs = list(observations) if force else newly_inserted

        # Stably sort effective_obs chronologically by UTC timestamp before Kalman predict/update
        def _obs_sort_key(item: tuple[int, NormalizedObservation]) -> tuple[int, float, int]:
            orig_idx, obs_item = item
            dt = _parse_utc_iso(obs_item.observed_at)
            if dt is None:
                return (1, 0.0, orig_idx)
            return (0, dt.timestamp(), orig_idx)

        effective_obs = [
            obs_item for _, obs_item in sorted(enumerate(effective_obs), key=_obs_sort_key)
        ]

        # 1.5 Clinical acute outlier escalation check (non-diagnostic SNUH physician referral)
        clinical_escalations = tuple(check_clinical_outliers(effective_obs))

        # 2. Prospective Kalman predict + VVUQ residual logging + Joseph-form Kalman update
        residuals_added = 0
        prior_state = self.store.data.get("latest_world_state")
        prior_scales = prior_state.get("scales", {}) if isinstance(prior_state, dict) else {}
        prior_uncertainty = prior_state.get("uncertainty", {}) if isinstance(prior_state, dict) else {}

        for obs in effective_obs:
            ub = None
            if self.assimilator.has_metric(obs.metric):
                last_dt = _parse_utc_iso(self.assimilator.last_observed_at)
                obs_dt = _parse_utc_iso(obs.observed_at)
                if last_dt is not None and obs_dt is not None and obs_dt > last_dt:
                    dt_days = (obs_dt - last_dt).total_seconds() / 86400.0
                    self.assimilator.predict(dt_days)
                ub = self.assimilator.uncertainty_breakdown(obs.metric)

            if isinstance(prior_scales, dict):
                for scale_name, metrics in prior_scales.items():
                    if isinstance(metrics, dict) and obs.metric in metrics:
                        predicted = float(metrics[obs.metric])
                        fq_metric = f"{scale_name}.{obs.metric}"
                        ci90_low: float | None = None
                        ci90_high: float | None = None
                        ci95_low: float | None = None
                        ci95_high: float | None = None
                        epistemic_std: float | None = None
                        aleatoric_std: float | None = None

                        if ub is not None:
                            epistemic_std = round(ub.epistemic_std, 4)
                            aleatoric_std = round(ub.aleatoric_std, 4)
                            ci90_low = round(predicted - Z90 * ub.total_std, 4)
                            ci90_high = round(predicted + Z90 * ub.total_std, 4)
                            ci95_low = round(predicted - Z95 * ub.total_std, 4)
                            ci95_high = round(predicted + Z95 * ub.total_std, 4)
                        else:
                            unc = prior_uncertainty.get(fq_metric) if isinstance(prior_uncertainty, dict) else None
                            if isinstance(unc, dict) and "ci90_low" in unc and "ci90_high" in unc:
                                ci90_low = float(unc["ci90_low"])
                                ci90_high = float(unc["ci90_high"])
                                mid = 0.5 * (ci90_low + ci90_high)
                                half95 = 0.5 * (ci90_high - ci90_low) * _Z95_OVER_Z90
                                ci95_low = round(mid - half95, 4)
                                ci95_high = round(mid + half95, 4)

                        self.store.record_vvuq_residual(
                            obs.observed_at,
                            fq_metric,
                            predicted,
                            obs.value,
                            ci90_low=ci90_low,
                            ci90_high=ci90_high,
                            ci95_low=ci95_low,
                            ci95_high=ci95_high,
                            epistemic_std=epistemic_std,
                            aleatoric_std=aleatoric_std,
                            source_sha256=source_sha256,
                        )
                        residuals_added += 1
                        break

            if ub is not None:
                self.assimilator.update(
                    obs.metric,
                    obs.value,
                    obs.measurement_std,
                    observed_at=obs.observed_at,
                )

        # 3. Route effective observations to all registered bio-plugins for Bayesian posterior calibration
        plugins_updated: dict[str, dict[str, Any]] = {}
        if effective_obs:
            for plugin in self.registry.ordered_plugins():
                result = plugin.assimilate(effective_obs)
                if result.get("updated_parameters"):
                    plugins_updated[plugin.metadata.plugin_id] = result

        # 4. Re-run one baseline coupled step preserving latent WorldState trajectory continuity
        orchestrator = self.registry.build_orchestrator()
        saved_ws = self._load_saved_world_state()
        if saved_ws is not None:
            seed_state = saved_ws.clone()
            seed_state.subject_pseudonym = self.store.subject_pseudonym
            seed_state.timestamp = datetime.now(timezone.utc)
            seed_state.provenance = []
        else:
            seed_state = WorldState(
                subject_pseudonym=self.store.subject_pseudonym,
                timestamp=datetime.now(timezone.utc),
            )
        updated_state, _ = orchestrator.step(seed_state, Intervention())

        # Enrich tracked WorldState metrics with Kalman epistemic/aleatoric 50/90/95% UQ bounds
        for metric in self.assimilator.metrics:
            spec = self.assimilator.spec_for(metric)
            scale_metrics = updated_state.scales.get(spec.scale, {})
            if metric in scale_metrics:
                val = float(scale_metrics[metric])
                ub = self.assimilator.uncertainty_breakdown(metric)
                updated_state.uncertainty[f"{spec.scale}.{metric}"] = UncertaintyBounds.from_mean_std(
                    val,
                    epistemic_std=ub.epistemic_std,
                    aleatoric_std=ub.aleatoric_std,
                    min_val=spec.min_val,
                    max_val=spec.max_val,
                    decimals=4,
                )

        # 5. Evaluate longitudinal VVUQ drift detection (RECALIBRATION_REQUIRED on >= 3 consecutive 95% CI escapes)
        all_residuals = self.store.query_vvuq_residuals()
        drift_alerts = tuple(alert.to_dict() for alert in self.drift_detector.evaluate(all_residuals))

        # 6. Persist longitudinal WorldState snapshot, posteriors, Kalman state, drift & safety advisories
        self.store.append_world_state(updated_state, source_sha256=source_sha256)
        self.store.snapshot_registry(self.registry, latest_state=updated_state)
        self.store.data["kalman_state"] = self.assimilator.export_state()
        self.store.data["drift_alerts"] = list(drift_alerts)
        self.store.data["clinical_escalations"] = list(clinical_escalations)
        self.store.data["next_measurement_recommendations"] = [
            rec.to_dict() for rec in self.assimilator.recommend_next_measurements(top_k=5)
        ]
        self.store.save()

        return TwinUpdateReport(
            source_name=source_name,
            source_sha256=source_sha256,
            observations_ingested=len(effective_obs),
            plugins_updated=plugins_updated,
            system_fidelities=dict(self.store.data["system_fidelities"]),
            vvuq_residuals_logged=residuals_added,
            latest_world_state=updated_state,
            duplicate_source_skipped=False,
            drift_alerts=drift_alerts,
            clinical_escalations=clinical_escalations,
        )
