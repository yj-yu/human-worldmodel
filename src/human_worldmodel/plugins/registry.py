"""Dynamic Bio-Plugin Registry with entry-point discovery and causal ordering."""

from __future__ import annotations

from importlib import metadata as importlib_metadata
from typing import Iterable

from human_worldmodel.coupling.orchestrator import MultiscaleOrchestrator
from human_worldmodel.plugins.base import BioPlugin
from human_worldmodel.plugins.cardiovascular import CardiovascularHemodynamicsPlugin
from human_worldmodel.plugins.genomics_cellular import GenomicsVirtualCellPlugin
from human_worldmodel.plugins.imaging_anatomy import ImagingAnatomyPlugin
from human_worldmodel.plugins.metabolic_hepatic import MetabolicHepaticPlugin
from human_worldmodel.plugins.musculoskeletal_fem import (
    MusculoskeletalBiomechanicsPlugin,
    TissueFEMPlugin,
)
from human_worldmodel.plugins.neural_brain import NeuralBrainPlugin
from human_worldmodel.plugins.respiratory_renal import RespiratoryRenalPlugin
from human_worldmodel.plugins.worldmodel_surrogate import AIWorldModelSurrogatePlugin


class BioPluginRegistry:
    """Discovers, registers, hot-swaps, and orders all BioPlugins across human scales."""

    ENTRY_POINT_GROUP = "human_worldmodel.plugins"

    def __init__(self, plugins: Iterable[BioPlugin] = ()) -> None:
        self._plugins: dict[str, BioPlugin] = {}
        for plugin in plugins:
            self.register(plugin)

    @classmethod
    def with_builtin_pack(cls, discover_external: bool = True) -> BioPluginRegistry:
        """Create a registry preloaded with all 8 core bio-plugins covering all 10 body systems."""
        registry = cls(
            [
                GenomicsVirtualCellPlugin(),
                ImagingAnatomyPlugin(),
                NeuralBrainPlugin(),
                MusculoskeletalBiomechanicsPlugin(),
                TissueFEMPlugin(),
                CardiovascularHemodynamicsPlugin(),
                MetabolicHepaticPlugin(),
                RespiratoryRenalPlugin(),
                AIWorldModelSurrogatePlugin(),
            ]
        )
        if discover_external:
            registry.discover_entry_points()
        return registry

    def register(self, plugin: BioPlugin, *, replace: bool = True) -> None:
        pid = plugin.metadata.plugin_id
        if pid in self._plugins and not replace:
            raise ValueError(f"Plugin '{pid}' is already registered.")
        self._plugins[pid] = plugin

    def discover_entry_points(self) -> list[str]:
        """Load third-party or future AI bio-plugins advertised via Python entry_points."""
        loaded: list[str] = []
        eps = importlib_metadata.entry_points()
        selected = eps.select(group=self.ENTRY_POINT_GROUP) if hasattr(eps, "select") else eps.get(self.ENTRY_POINT_GROUP, [])
        for ep in selected:
            plugin_cls = ep.load()
            instance = plugin_cls() if isinstance(plugin_cls, type) else plugin_cls
            if isinstance(instance, BioPlugin):
                self.register(instance, replace=True)
                loaded.append(instance.metadata.plugin_id)
        return loaded

    def get(self, plugin_id: str) -> BioPlugin:
        return self._plugins[plugin_id]

    def ordered_plugins(self) -> list[BioPlugin]:
        """Return plugins sorted in causal multiscale execution order."""
        return sorted(self._plugins.values(), key=lambda p: (p.metadata.execution_order, p.metadata.plugin_id))

    def build_orchestrator(self) -> MultiscaleOrchestrator:
        """Assemble a fully coupled MultiscaleOrchestrator from all registered bio-plugins."""
        return MultiscaleOrchestrator(engines=list(self.ordered_plugins()))
