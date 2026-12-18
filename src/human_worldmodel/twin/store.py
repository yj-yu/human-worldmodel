"""Persistent Local-First TwinStore maintaining subject state, parameters, and VVUQ history."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any

from human_worldmodel.core.state import FidelityLevel, WorldState
from human_worldmodel.plugins.registry import BioPluginRegistry


class TwinStore:
    """Local JSON-backed longitudinal store for one de-identified subject's digital twin."""

    def __init__(self, store_dir: Path, subject_pseudonym: str = "SUBJ-LOCAL000001") -> None:
        self.store_dir = store_dir
        self.state_file = store_dir / "twin_state.json"
        self.subject_pseudonym = subject_pseudonym
        self.data: dict[str, Any] = self._load_or_init()

    def _load_or_init(self) -> dict[str, Any]:
        if self.state_file.exists():
            return json.loads(self.state_file.read_text(encoding="utf-8"))
        return {
            "schema_version": "1.0.0",
            "subject_pseudonym": self.subject_pseudonym,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "plugin_states": {},
            "system_fidelities": {},
            "observations_count": 0,
            "ingested_sources": [],
            "vvuq_residuals": [],
            "latest_world_state": None,
        }

    def hydrate_registry(self, registry: BioPluginRegistry) -> None:
        """Restore calibrated plugin parameters and fidelity levels into a live BioPluginRegistry."""
        saved_plugins = self.data.get("plugin_states", {})
        for plugin in registry.ordered_plugins():
            pid = plugin.metadata.plugin_id
            if pid in saved_plugins:
                plugin.load_state(saved_plugins[pid])

    def snapshot_registry(self, registry: BioPluginRegistry, latest_state: WorldState | None = None) -> None:
        """Persist current calibrated parameters, per-system fidelity levels, and latest WorldState."""
        plugin_states: dict[str, Any] = {}
        system_fidelities: dict[str, str] = dict(self.data.get("system_fidelities", {}))

        for plugin in registry.ordered_plugins():
            pid = plugin.metadata.plugin_id
            plugin_states[pid] = plugin.export_state()
            for sys_id in plugin.metadata.body_system_ids:
                prev = FidelityLevel(system_fidelities.get(sys_id, "L0"))
                if plugin.fidelity.rank > prev.rank:
                    system_fidelities[sys_id] = plugin.fidelity.value

        self.data["plugin_states"] = plugin_states
        self.data["system_fidelities"] = system_fidelities
        self.data["updated_at"] = datetime.now(timezone.utc).isoformat()
        if latest_state is not None:
            self.data["latest_world_state"] = latest_state.to_dict()

    def save(self) -> Path:
        self.store_dir.mkdir(parents=True, exist_ok=True)
        self.state_file.write_text(json.dumps(self.data, indent=2, ensure_ascii=False), encoding="utf-8")
        return self.state_file
