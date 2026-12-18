"""Canonical multiscale state, interventions, boundary conditions, and uncertainty types."""

from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
import math
from typing import Any

_Z_50 = 0.6744897501960817
_Z_90 = 1.6448536269514722
_Z_95 = 1.959963984540054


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
    """Credible interval bounds (50%/90%/95%) and epistemic/aleatoric UQ decomposition."""

    ci90_low: float
    ci90_high: float
    ci50_low: float | None = None
    ci50_high: float | None = None
    ci95_low: float | None = None
    ci95_high: float | None = None
    epistemic_std: float | None = None
    aleatoric_std: float | None = None

    def __post_init__(self) -> None:
        for field_name in (
            "ci90_low",
            "ci90_high",
            "ci50_low",
            "ci50_high",
            "ci95_low",
            "ci95_high",
            "epistemic_std",
            "aleatoric_std",
        ):
            val = getattr(self, field_name)
            if val is not None:
                if not isinstance(val, (int, float)) or isinstance(val, bool) or not math.isfinite(val):
                    raise ValueError(f"{field_name} ({val!r}) must be a finite number")

        if self.ci90_low > self.ci90_high:
            raise ValueError(
                f"ci90_low ({self.ci90_low}) must be <= ci90_high ({self.ci90_high})"
            )
        if self.ci50_low is not None and self.ci50_high is not None and self.ci50_low > self.ci50_high:
            raise ValueError(
                f"ci50_low ({self.ci50_low}) must be <= ci50_high ({self.ci50_high})"
            )
        if self.ci95_low is not None and self.ci95_high is not None and self.ci95_low > self.ci95_high:
            raise ValueError(
                f"ci95_low ({self.ci95_low}) must be <= ci95_high ({self.ci95_high})"
            )
        if self.ci95_low is not None and self.ci95_low > self.ci90_low:
            raise ValueError(
                f"ci95_low ({self.ci95_low}) must be <= ci90_low ({self.ci90_low})"
            )
        if self.ci95_high is not None and self.ci90_high > self.ci95_high:
            raise ValueError(
                f"ci90_high ({self.ci90_high}) must be <= ci95_high ({self.ci95_high})"
            )
        if self.ci50_low is not None and self.ci90_low > self.ci50_low:
            raise ValueError(
                f"ci90_low ({self.ci90_low}) must be <= ci50_low ({self.ci50_low})"
            )
        if self.ci50_low is not None and self.ci50_low > self.ci90_high:
            raise ValueError(
                f"ci50_low ({self.ci50_low}) must be <= ci90_high ({self.ci90_high})"
            )
        if self.ci50_high is not None and self.ci50_high > self.ci90_high:
            raise ValueError(
                f"ci50_high ({self.ci50_high}) must be <= ci90_high ({self.ci90_high})"
            )
        if self.ci50_high is not None and self.ci50_high < self.ci90_low:
            raise ValueError(
                f"ci50_high ({self.ci50_high}) must be >= ci90_low ({self.ci90_low})"
            )
        if self.epistemic_std is not None and self.epistemic_std < 0.0:
            raise ValueError(f"epistemic_std ({self.epistemic_std}) must be >= 0")
        if self.aleatoric_std is not None and self.aleatoric_std < 0.0:
            raise ValueError(f"aleatoric_std ({self.aleatoric_std}) must be >= 0")

    @classmethod
    def from_mean_std(
        cls,
        mean: float,
        epistemic_std: float,
        aleatoric_std: float = 0.0,
        *,
        min_val: float | None = None,
        max_val: float | None = None,
        decimals: int = 2,
    ) -> UncertaintyBounds:
        """Build 50%/90%/95% UncertaintyBounds from mean, epistemic std, and aleatoric std."""
        mu = float(mean) if math.isfinite(mean) else 0.0
        epi = max(0.0, float(epistemic_std)) if math.isfinite(epistemic_std) else 0.0
        ale = max(0.0, float(aleatoric_std)) if math.isfinite(aleatoric_std) else 0.0
        tot = math.hypot(epi, ale)

        def _bound(val: float) -> float:
            if min_val is not None and val < min_val:
                val = float(min_val)
            if max_val is not None and val > max_val:
                val = float(max_val)
            return round(float(val), decimals)

        def _pair(z: float) -> tuple[float, float]:
            lo = _bound(mu - z * tot)
            hi = _bound(mu + z * tot)
            return (lo, hi) if lo <= hi else (hi, lo)

        c50_lo, c50_hi = _pair(_Z_50)
        c90_lo, c90_hi = _pair(_Z_90)
        c95_lo, c95_hi = _pair(_Z_95)
        std_dec = max(decimals, 3)
        return cls(
            ci90_low=c90_lo,
            ci90_high=c90_hi,
            ci50_low=c50_lo,
            ci50_high=c50_hi,
            ci95_low=c95_lo,
            ci95_high=c95_hi,
            epistemic_std=round(epi, std_dec),
            aleatoric_std=round(ale, std_dec),
        )

    def to_dict(self) -> dict[str, float]:
        out: dict[str, float] = {
            "ci90_low": float(self.ci90_low),
            "ci90_high": float(self.ci90_high),
        }
        for key in (
            "ci50_low",
            "ci50_high",
            "ci95_low",
            "ci95_high",
            "epistemic_std",
            "aleatoric_std",
        ):
            val = getattr(self, key)
            if val is not None and math.isfinite(val):
                out[key] = float(val)
        return out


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
            ScaleLevel.TISSUE_FEM.value: {},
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
