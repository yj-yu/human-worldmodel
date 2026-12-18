"""Extensible Bio-Plugin interface with Bayesian assimilation and native backend detection."""

from __future__ import annotations

from dataclasses import dataclass, field
import importlib.util
import math
import shutil
from typing import Any

from human_worldmodel.core.state import FidelityLevel, ScaleLevel, UncertaintyBounds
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
    temporal_tier: int = 3
    substep_dt_seconds: float | None = None
    fidelity_basis: str = "abstract_surrogate"


def bayesian_scalar_update(
    prior_mean: float,
    prior_std: float,
    obs_value: float,
    obs_std: float,
) -> tuple[float, float]:
    """Conjugate Normal-Normal Bayesian update shrinking epistemic uncertainty."""
    p_var = max(prior_std * prior_std, 1e-8)
    o_var = max(obs_std * obs_std, 1e-8)
    if not math.isfinite(o_var):
        return prior_mean, prior_std
    if not math.isfinite(p_var):
        return obs_value, obs_std
    denom = (1.0 / p_var) + (1.0 / o_var)
    if denom <= 0.0 or not math.isfinite(denom):
        return prior_mean, prior_std
    post_var = 1.0 / denom
    post_mean = post_var * ((prior_mean / p_var) + (obs_value / o_var))
    post_std = post_var**0.5
    if not math.isfinite(post_mean) or not math.isfinite(post_std):
        return prior_mean, prior_std
    return post_mean, post_std


class BioPlugin(ScaleEngine):
    """Base class for all biological, anatomical, physiological, neural, and AI cell plugins."""

    metadata: BioPluginMetadata

    def __init__(self) -> None:
        self.name = self.metadata.plugin_id
        self.scale = self.metadata.scale
        self.fidelity = FidelityLevel.L0
        self.nominal_dt_seconds = 86400.0
        self.temporal_tier: int = self.metadata.temporal_tier
        self.substep_dt_seconds: float | None = self.metadata.substep_dt_seconds
        self._params: dict[str, float] = {}
        self._param_stds: dict[str, float] = {}
        self._evidence_modalities: set[str] = set()
        self._last_step_telemetry: dict[str, Any] = {}
        self._native_solver_active: bool = False

    @property
    def last_step_telemetry(self) -> dict[str, Any]:
        """Structured non-scalar telemetry (waveforms, regional maps, fidelity tags) from the last step."""
        return dict(self._last_step_telemetry)

    def _set_step_telemetry(self, telemetry: dict[str, Any]) -> None:
        """Store ephemeral read-only telemetry produced during the latest step()."""
        self._last_step_telemetry = dict(telemetry)

    def make_uncertainty_bounds(
        self,
        mean: float,
        *,
        epistemic_std: float,
        aleatoric_std: float = 0.0,
        min_val: float | None = None,
        max_val: float | None = None,
        decimals: int = 2,
    ) -> UncertaintyBounds:
        """Build 50%/90%/95% UncertaintyBounds with epistemic/aleatoric decomposition."""
        return UncertaintyBounds.from_mean_std(
            mean,
            epistemic_std,
            aleatoric_std,
            min_val=min_val,
            max_val=max_val,
            decimals=decimals,
        )

    def effective_fidelity_basis(self) -> str:
        """Honest fidelity basis tag; upgrades to native_solver only when a native solver is active."""
        if self._native_solver_active:
            return "native_solver"
        if self.metadata.fidelity_basis == "abstract_surrogate" and self.fidelity.rank >= FidelityLevel.L4.rank:
            return "calibrated_biophysical"
        return self.metadata.fidelity_basis

    def calibration_status(self) -> str:
        """Honest UI/dashboard badge distinguishing Abstract/Surrogate vs Subject-Calibrated."""
        basis = self.effective_fidelity_basis()
        if basis == "abstract_surrogate":
            return "Abstract / Surrogate"
        if self.fidelity.rank >= FidelityLevel.L2.rank or bool(self._evidence_modalities):
            return "Subject-Calibrated"
        return "Abstract / Surrogate"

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
            if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(float(v))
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
        if (
            isinstance(obs_value, bool)
            or not isinstance(obs_value, (int, float))
            or not math.isfinite(float(obs_value))
        ):
            return prior_mean
        if (
            isinstance(obs_std, bool)
            or not isinstance(obs_std, (int, float))
            or not math.isfinite(float(obs_std))
            or float(obs_std) <= 0.0
        ):
            return prior_mean
        obs_val_f = float(obs_value)
        obs_std_f = float(obs_std)
        post_mean, post_std = bayesian_scalar_update(prior_mean, prior_std, obs_val_f, obs_std_f)
        if not math.isfinite(post_mean) or not math.isfinite(post_std):
            return prior_mean
        if min_val is not None:
            post_mean = max(min_val, post_mean)
        if max_val is not None:
            post_mean = min(max_val, post_mean)
        self._params[key] = post_mean
        self._param_stds[key] = min(prior_std, max(post_std, min(obs_std_f, prior_std) * 0.25))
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
        if "evidence_modalities" in saved:
            self._evidence_modalities = {str(m) for m in saved["evidence_modalities"]}
