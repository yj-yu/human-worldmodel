"""Canonical multiscale state, interventions, boundary conditions, and uncertainty types."""

from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any


class FidelityLevel(str, Enum):
    """Maturity ladder from population prior (L0) to validated world model (L5)."""

    L0 = "L0"
    L1 = "L1"
    L2 = "L2"
    L3 = "L3"
    L4 = "L4"
    L5 = "L5"

    @property
    def rank(self) -> int:
        return int(self.value[1])


class ScaleLevel(str, Enum):
    """Biological and physical modeling scale identifiers."""

    MUSCULOSKELETAL = "musculoskeletal"
    TISSUE_FEM = "tissue_fem"
    PHYSIOLOGY = "physiology"
    NEURAL = "neural"
    CELLULAR = "cellular"


@dataclass(frozen=True)
class UncertaintyBounds:
    """90% credible interval bounds attached to predicted state variables."""

    ci90_low: float
    ci90_high: float

    def __post_init__(self) -> None:
        if self.ci90_low > self.ci90_high:
            raise ValueError(
                f"ci90_low ({self.ci90_low}) must be <= ci90_high ({self.ci90_high})"
            )

    def to_dict(self) -> dict[str, float]:
        return {"ci90_low": self.ci90_low, "ci90_high": self.ci90_high}


@dataclass(frozen=True)
class BoundaryCondition:
    """Loose-coupling message passed between simulation engines across scales."""

    source_engine: str
    target_scale: ScaleLevel
    name: str
    values: dict[str, float]
    units: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class Intervention:
    """Action vector a_t applied to the subject during a simulation step."""

    exercise_minutes: float = 0.0
    exercise_intensity: float = 0.0  # 0.0 (rest) to 1.0 (maximal)
    resistance_load_bw: float = 0.0  # External resistance expressed as bodyweight multiple
    sleep_hours: float = 7.5
    carbohydrate_grams: float = 200.0
    protein_grams: float = 110.0
    stress_index: float = 0.3  # 0.0 (calm) to 1.0 (high stress)
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class WorldState:
    """Canonical multiscale state snapshot s_t for a de-identified subject."""

    subject_pseudonym: str
    timestamp: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    scales: dict[str, dict[str, float]] = field(
        default_factory=lambda: {
            ScaleLevel.MUSCULOSKELETAL.value: {},
            ScaleLevel.PHYSIOLOGY.value: {},
            ScaleLevel.NEURAL.value: {},
            ScaleLevel.CELLULAR.value: {},
        }
    )
    uncertainty: dict[str, UncertaintyBounds] = field(default_factory=dict)
    provenance: list[str] = field(default_factory=list)

    def clone(self) -> WorldState:
        return deepcopy(self)

    def get_metric(self, scale: ScaleLevel | str, key: str, default: float = 0.0) -> float:
        scale_key = scale.value if isinstance(scale, ScaleLevel) else scale
        return self.scales.get(scale_key, {}).get(key, default)

    def set_metric(
        self,
        scale: ScaleLevel | str,
        key: str,
        value: float,
        uncertainty: UncertaintyBounds | None = None,
    ) -> None:
        scale_key = scale.value if isinstance(scale, ScaleLevel) else scale
        self.scales.setdefault(scale_key, {})[key] = float(value)
        if uncertainty is not None:
            self.uncertainty[f"{scale_key}.{key}"] = uncertainty

    def to_dict(self) -> dict[str, Any]:
        return {
            "timestamp": self.timestamp.isoformat(),
            "subject_pseudonym": self.subject_pseudonym,
            "scales": deepcopy(self.scales),
            "uncertainty": {k: v.to_dict() for k, v in self.uncertainty.items()},
            "provenance": list(self.provenance),
        }
