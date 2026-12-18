"""Live TwinUpdater: ingests any new clinical/MRI/sensor file and updates the entire Human World Model."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
from pathlib import Path
from typing import Any

from human_worldmodel.core.state import Intervention, WorldState
from human_worldmodel.plugins.base import NormalizedObservation
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.twin.normalizer import UniversalDataNormalizer
from human_worldmodel.twin.store import TwinStore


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


class TwinUpdater:
    """End-to-end auto-assimilation pipeline: Ingest -> Calibrate -> VVUQ -> Re-simulate -> Persist."""

    def __init__(
        self,
        store: TwinStore,
        registry: BioPluginRegistry | None = None,
        normalizer: UniversalDataNormalizer | None = None,
    ) -> None:
        self.store = store
        self.registry = registry or BioPluginRegistry.with_builtin_pack()
        self.store.hydrate_registry(self.registry)
        self.normalizer = normalizer or UniversalDataNormalizer()

    def ingest_file(self, path: Path) -> TwinUpdateReport:
        sha256 = hashlib.sha256(path.read_bytes()).hexdigest()
        observations = self.normalizer.normalize_file(
            path, subject_pseudonym=self.store.subject_pseudonym
        )
        return self.assimilate_observations(
            observations, source_name=path.name, source_sha256=sha256
        )

    def ingest_dict(self, payload: dict[str, Any], *, source_name: str = "inline_payload") -> TwinUpdateReport:
        sha256 = hashlib.sha256(str(sorted(payload.items())).encode("utf-8")).hexdigest()
        observations = self.normalizer.normalize_json_payload(
            payload, subject_pseudonym=self.store.subject_pseudonym, source=source_name
        )
        return self.assimilate_observations(
            observations, source_name=source_name, source_sha256=sha256
        )

    def assimilate_observations(
        self,
        observations: list[NormalizedObservation],
        *,
        source_name: str,
        source_sha256: str,
    ) -> TwinUpdateReport:
        # 1. Compute VVUQ forecast-vs-actual residuals against prior WorldState if available
        residuals_added = 0
        prior_state = self.store.data.get("latest_world_state")
        if prior_state and isinstance(prior_state, dict):
            prior_scales = prior_state.get("scales", {})
            for obs in observations:
                for scale_name, metrics in prior_scales.items():
                    if obs.metric in metrics:
                        predicted = float(metrics[obs.metric])
                        self.store.data.setdefault("vvuq_residuals", []).append(
                            {
                                "observed_at": obs.observed_at,
                                "metric": f"{scale_name}.{obs.metric}",
                                "predicted": predicted,
                                "actual": obs.value,
                                "abs_error": round(abs(obs.value - predicted), 4),
                            }
                        )
                        residuals_added += 1
                        break

        # 2. Route observations to all registered bio-plugins for Bayesian posterior calibration
        plugins_updated: dict[str, dict[str, Any]] = {}
        for plugin in self.registry.ordered_plugins():
            result = plugin.assimilate(observations)
            if result.get("updated_parameters"):
                plugins_updated[plugin.metadata.plugin_id] = result

        # 3. Re-run one baseline coupled step so latest_world_state reflects the newly assimilated twin
        orchestrator = self.registry.build_orchestrator()
        seed_state = WorldState(
            subject_pseudonym=self.store.subject_pseudonym,
            timestamp=datetime.now(timezone.utc),
        )
        updated_state, _ = orchestrator.step(seed_state, Intervention())

        # 4. Persist provenance, posteriors, fidelities, and updated state
        self.store.data["observations_count"] = int(self.store.data.get("observations_count", 0)) + len(observations)
        self.store.data.setdefault("ingested_sources", []).append(
            {
                "source": source_name,
                "sha256": source_sha256,
                "observations": len(observations),
                "ingested_at": datetime.now(timezone.utc).isoformat(),
            }
        )
        self.store.snapshot_registry(self.registry, latest_state=updated_state)
        self.store.save()

        return TwinUpdateReport(
            source_name=source_name,
            source_sha256=source_sha256,
            observations_ingested=len(observations),
            plugins_updated=plugins_updated,
            system_fidelities=dict(self.store.data["system_fidelities"]),
            vvuq_residuals_logged=residuals_added,
            latest_world_state=updated_state,
        )
