"""Extensible Bio-Plugin interface with Bayesian assimilation and native backend detection."""

from __future__ import annotations

from dataclasses import dataclass, field
import importlib.util
import shutil
from typing import Any

from human_worldmodel.core.state import FidelityLevel, ScaleLevel
from human_worldmodel.engines.base import ScaleEngine


@dataclass(frozen=True)
class NormalizedObservation:
    """Unified observation record fed into BioPlugins by UniversalDataNormalizer."""

    metric: str
    value: float
    unit: str
    modality: str
    observed_at: str
    source: str
    loinc_code: str | None = None
    measurement_std: float | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class BioPluginMetadata:
    """Declarative metadata describing a biological simulation plugin."""

    plugin_id: str
    name: str
    version: str
    body_system_ids: tuple[str, ...]
    scale: ScaleLevel
    execution_order: int
    supported_modalities: tuple[str, ...]
    native_python_packages: tuple[str, ...] = ()
    native_cli_tools: tuple[str, ...] = ()
    description: str = ""


def bayesian_scalar_update(
    prior_mean: float,
    prior_std: float,
    obs_value: float,
    obs_std: float,
) -> tuple[float, float]:
    """Conjugate Normal-Normal Bayesian update shrinking epistemic uncertainty."""
    p_var = max(prior_std * prior_std, 1e-8)
    o_var = max(obs_std * obs_std, 1e-8)
    post_var = 1.0 / ((1.0 / p_var) + (1.0 / o_var))
    post_mean = post_var * ((prior_mean / p_var) + (obs_value / o_var))
    return post_mean, post_var**0.5


class BioPlugin(ScaleEngine):
    """Base class for all biological, anatomical, physiological, neural, and AI cell plugins."""

    metadata: BioPluginMetadata

    def __init__(self) -> None:
        self.name = self.metadata.plugin_id
        self.scale = self.metadata.scale
        self.fidelity = FidelityLevel.L0
        self.nominal_dt_seconds = 86400.0
        self._params: dict[str, float] = {}
        self._param_stds: dict[str, float] = {}
        self._evidence_modalities: set[str] = set()

    def detect_native_backends(self) -> dict[str, bool]:
        """Inspect whether external scientific Python packages or CLI binaries are installed."""
        status: dict[str, bool] = {}
        for pkg in self.metadata.native_python_packages:
            status[f"py:{pkg}"] = importlib.util.find_spec(pkg) is not None
        for cli in self.metadata.native_cli_tools:
            status[f"cli:{cli}"] = shutil.which(cli) is not None
        return status

    def active_backend_mode(self) -> str:
        backends = self.detect_native_backends()
        if any(backends.values()):
            active = [k for k, ok in backends.items() if ok]
            return f"native+surrogate ({', '.join(active)})"
        return "calibrated_biophysical_surrogate"

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, Any]:
        """Assimilate normalized observations, update posterior parameters, and upgrade fidelity."""
        return {"updated_parameters": {}, "fidelity": self.fidelity.value}

    def calibrate(self, observations: dict[str, Any]) -> None:
        """Legacy dictionary calibration shim compatible with ScaleEngine."""
        norm_obs = [
            NormalizedObservation(
                metric=str(k),
                value=float(v),
                unit="",
                modality="manual_calibration",
                observed_at="2026-01-01T00:00:00+00:00",
                source="calibration",
            )
            for k, v in observations.items()
            if isinstance(v, (int, float)) and not isinstance(v, bool)
        ]
        self.assimilate(norm_obs)

    def _update_param(
        self,
        key: str,
        obs_value: float,
        obs_std: float,
        *,
        min_val: float | None = None,
        max_val: float | None = None,
    ) -> float:
        prior_mean = self._params[key]
        prior_std = self._param_stds.get(key, abs(prior_mean) * 0.15 + 1e-3)
        post_mean, post_std = bayesian_scalar_update(prior_mean, prior_std, obs_value, obs_std)
        if min_val is not None:
            post_mean = max(min_val, post_mean)
        if max_val is not None:
            post_mean = min(max_val, post_mean)
        self._params[key] = post_mean
        self._param_stds[key] = max(post_std, obs_std * 0.25)
        return post_mean

    def _upgrade_fidelity(self, target: FidelityLevel) -> None:
        if target.rank > self.fidelity.rank:
            self.fidelity = target

    def export_state(self) -> dict[str, Any]:
        return {
            "plugin_id": self.metadata.plugin_id,
            "version": self.metadata.version,
            "fidelity": self.fidelity.value,
            "params": dict(self._params),
            "param_stds": dict(self._param_stds),
            "evidence_modalities": sorted(self._evidence_modalities),
        }

    def load_state(self, saved: dict[str, Any]) -> None:
        if "fidelity" in saved:
            self.fidelity = FidelityLevel(saved["fidelity"])
        for k, v in saved.get("params", {}).items():
            if k in self._params:
                self._params[k] = float(v)
        for k, v in saved.get("param_stds", {}).items():
            self._param_stds[k] = float(v)
        self._evidence_modalities.update(saved.get("evidence_modalities", []))
