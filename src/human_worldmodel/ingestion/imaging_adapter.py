"""Imaging volumetric bridge: TotalSegmentator CLI wrapper, statistics JSON, pure-Python NIfTI-1 parser & mesh discovery.

Zero-PHI Policy: never reads or persists NIfTI `descrip` (bytes 148..228) or
`aux_file` (bytes 228..252), and never logs raw medical paths to global loggers.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
import gzip
import hashlib
import importlib.util
import math
from pathlib import Path
import re
import shutil
import struct
import subprocess
from typing import Any, Mapping, Sequence
import zlib

from human_worldmodel.plugins.base import NormalizedObservation

DEFAULT_TOTALSEGMENTATOR_BIN = "TotalSegmentator"
SUPPORTED_MESH_EXTENSIONS: frozenset[str] = frozenset({".stl", ".obj", ".glb"})

MUSCLE_DENSITY_KG_PER_ML: float = 0.00106
REGIONAL_HIP_TRUNK_FRACTION: float = 0.14
_DISC_ASPECT_K: float = 1450.0 / (15225.0 ** (2.0 / 3.0))  # ~2.36163

# NIfTI-1 datatype code -> (struct format char, bytes per voxel)
NIFTI1_DATATYPES: dict[int, tuple[str, int]] = {
    2: ("B", 1),     # uint8
    4: ("h", 2),     # int16
    8: ("i", 4),     # int32
    16: ("f", 4),    # float32
    64: ("d", 8),    # float64
    256: ("b", 1),   # int8
    512: ("H", 2),   # uint16
    768: ("I", 4),   # uint32
}

DEFAULT_TOTALSEGMENTATOR_LABEL_MAP: dict[int, str] = {
    1: "spleen",
    2: "kidney_right",
    3: "kidney_left",
    4: "gallbladder",
    5: "liver",
    6: "stomach",
    7: "pancreas",
    26: "vertebrae_L5",
    27: "vertebrae_L4",
    28: "vertebrae_L3",
    29: "vertebrae_L2",
    30: "vertebrae_L1",
    51: "heart",
    75: "femur_left",
    76: "femur_right",
    80: "gluteus_maximus_left",
    81: "gluteus_maximus_right",
    82: "gluteus_medius_left",
    83: "gluteus_medius_right",
    84: "gluteus_minimus_left",
    85: "gluteus_minimus_right",
    86: "autochthon_left",
    87: "autochthon_right",
    88: "iliopsoas_left",
    89: "iliopsoas_right",
    90: "brain",
    100: "skeletal_muscle",
    101: "disc_l4_l5",
}

_VOLUME_KEYS = frozenset({"volume", "volume_ml", "volume_mm3", "volume_cm3"})
_REGIONAL_MUSCLE_KEYS = frozenset(
    {
        "torso_muscle",
        "gluteus_maximus_left",
        "gluteus_maximus_right",
        "gluteus_medius_left",
        "gluteus_medius_right",
        "gluteus_minimus_left",
        "gluteus_minimus_right",
        "autochthon_left",
        "autochthon_right",
        "iliopsoas_left",
        "iliopsoas_right",
        "quadriceps_left",
        "quadriceps_right",
        "thigh_muscle_left",
        "thigh_muscle_right",
        "pectoralis_major_left",
        "pectoralis_major_right",
        "rectus_abdominis_left",
        "rectus_abdominis_right",
    }
)
_DISC_KEYS = frozenset({"disc_l4_l5", "intervertebral_disc_l4_l5", "lumbar_l4_l5_disc"})
_LUMBAR_BONE_KEYS = frozenset(
    {"vertebrae_l1", "vertebrae_l2", "vertebrae_l3", "vertebrae_l4", "vertebrae_l5"}
)
_ALL_BONE_KEYS = _LUMBAR_BONE_KEYS | frozenset({"femur_left", "femur_right", "sacrum"})


def _clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, val))


@dataclass(frozen=True)
class TotalSegmentatorRunResult:
    """Result returned by `run_totalsegmentator`."""

    command: tuple[str, ...]
    available: bool
    returncode: int | None
    output_dir: Path
    statistics_json: Path | None
    stdout: str = ""
    stderr: str = ""
    error: str | None = None


@dataclass(frozen=True)
class NiftiHeader:
    """Parsed 348-byte NIfTI-1 binary header (excluding PHI-bearing descrip/aux_file)."""

    sizeof_hdr: int
    endian: str
    ndim: int
    shape: tuple[int, ...]
    datatype: int
    bitpix: int
    pixdim_mm: tuple[float, float, float]
    vox_offset: int
    scl_slope: float
    scl_inter: float
    xyzt_units: int
    magic: str
    voxel_volume_mm3: float
    voxel_volume_ml: float


@dataclass(frozen=True)
class NiftiVolumeSummary:
    """Extracted label volumes from a NIfTI-1 segmentation mask."""

    header: NiftiHeader
    label_volumes_ml: dict[str, float]
    unmapped_labels_ml: dict[int, float]
    total_foreground_ml: float
    backend: str  # "stdlib_nifti1" or "nibabel"


# ------------------------------------------------------------------
# 1. TotalSegmentator CLI Wrapper
# ------------------------------------------------------------------


def is_totalsegmentator_available(binary: str = DEFAULT_TOTALSEGMENTATOR_BIN) -> bool:
    """Return True if TotalSegmentator CLI is found on PATH."""
    return shutil.which(binary) is not None


def build_totalsegmentator_command(
    input_path: Path,
    output_dir: Path,
    *,
    task: str = "total",
    fast: bool = False,
    statistics: bool = True,
    ml_output: bool = False,
    extra_args: Sequence[str] = (),
    binary: str = DEFAULT_TOTALSEGMENTATOR_BIN,
) -> list[str]:
    """Pure function building the TotalSegmentator CLI argv list."""
    cmd = [
        binary,
        "-i",
        str(input_path),
        "-o",
        str(output_dir),
        "--task",
        task,
    ]
    if fast:
        cmd.append("--fast")
    if statistics:
        cmd.append("--statistics")
    if ml_output:
        cmd.append("--ml")
    cmd.extend(str(a) for a in extra_args)
    return cmd


def run_totalsegmentator(
    input_path: Path,
    output_dir: Path,
    *,
    task: str = "total",
    fast: bool = False,
    statistics: bool = True,
    ml_output: bool = False,
    extra_args: Sequence[str] = (),
    binary: str = DEFAULT_TOTALSEGMENTATOR_BIN,
    timeout_seconds: float = 1800.0,
    dry_run: bool = False,
    raise_on_missing: bool = False,
) -> TotalSegmentatorRunResult:
    """Run TotalSegmentator CLI gracefully when installed, or return an actionable result if absent."""
    out_dir = Path(output_dir)
    cmd = build_totalsegmentator_command(
        Path(input_path),
        out_dir,
        task=task,
        fast=fast,
        statistics=statistics,
        ml_output=ml_output,
        extra_args=extra_args,
        binary=binary,
    )
    available = is_totalsegmentator_available(binary)

    if dry_run:
        return TotalSegmentatorRunResult(
            command=tuple(cmd),
            available=available,
            returncode=None,
            output_dir=out_dir,
            statistics_json=None,
        )

    if not available:
        if raise_on_missing:
            raise FileNotFoundError(
                f"TotalSegmentator CLI '{binary}' not found on PATH. "
                "Install via: pip install TotalSegmentator"
            )
        return TotalSegmentatorRunResult(
            command=tuple(cmd),
            available=False,
            returncode=None,
            output_dir=out_dir,
            statistics_json=None,
            error=f"TotalSegmentator binary '{binary}' not found on PATH.",
        )

    out_dir.mkdir(parents=True, exist_ok=True)
    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=timeout_seconds,
        check=False,
    )
    stats_candidate = out_dir / "statistics.json"
    return TotalSegmentatorRunResult(
        command=tuple(cmd),
        available=True,
        returncode=proc.returncode,
        output_dir=out_dir,
        statistics_json=stats_candidate if stats_candidate.exists() else None,
        stdout=proc.stdout,
        stderr=proc.stderr,
        error=None if proc.returncode == 0 else f"TotalSegmentator exited with code {proc.returncode}",
    )


# ------------------------------------------------------------------
# 2. TotalSegmentator statistics.json & Volumetric Structure Mapping
# ------------------------------------------------------------------


def _has_volume_dict(mapping: Mapping[str, Any]) -> bool:
    for val in mapping.values():
        if isinstance(val, Mapping) and bool(set(val.keys()) & _VOLUME_KEYS):
            return True
    return False


def is_totalsegmentator_json(payload: Any) -> bool:
    """Detect TotalSegmentator `statistics.json` / nested volumetric JSON without matching flat MRI metric JSON."""
    if not isinstance(payload, Mapping):
        return False
    if payload.get("resourceType") in ("Bundle", "Observation"):
        return False

    for wrapper_key in ("structures", "totalsegmentator"):
        sub = payload.get(wrapper_key)
        if isinstance(sub, Mapping) and _has_volume_dict(sub):
            return True

    # Protect flat scalar `mri_anatomy_sample.json` (`{"modality": "mri", "metrics": {scalar...}}`)
    metrics_sub = payload.get("metrics")
    if isinstance(metrics_sub, Mapping) and all(
        isinstance(v, (int, float)) and not isinstance(v, bool)
        for v in metrics_sub.values()
    ):
        other_dicts = {
            k: v
            for k, v in payload.items()
            if k != "metrics" and isinstance(v, Mapping)
        }
        if not other_dicts:
            return False
        return _has_volume_dict(other_dicts)

    return _has_volume_dict(payload)


def _is_finite_number(value: Any) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(float(value))
    )


def _extract_volume_ml(
    entry: Mapping[str, Any],
    *,
    default_volume_unit: str = "mm3",
) -> float | None:
    if "volume_ml" in entry and _is_finite_number(entry["volume_ml"]):
        return float(entry["volume_ml"])
    if "volume_cm3" in entry and _is_finite_number(entry["volume_cm3"]):
        return float(entry["volume_cm3"])
    if "volume_mm3" in entry and _is_finite_number(entry["volume_mm3"]):
        return float(entry["volume_mm3"]) / 1000.0
    if "volume" in entry and _is_finite_number(entry["volume"]):
        raw_v = float(entry["volume"])
        unit = str(entry.get("volume_unit") or default_volume_unit).strip().lower()
        if unit in ("ml", "cm3", "cc"):
            return raw_v
        return raw_v / 1000.0
    return None


def volumetric_structures_to_observations(
    structures: Mapping[str, Mapping[str, Any] | float],
    *,
    source: str,
    modality: str = "mri",
    observed_at: str | None = None,
    default_volume_unit: str = "mm3",
    regional_muscle_fraction: float = REGIONAL_HIP_TRUNK_FRACTION,
    extra_scalar_metrics: Mapping[str, Any] | None = None,
) -> list[NormalizedObservation]:
    """Convert anatomical structure volume dicts (or name->volume_ml floats) to canonical observations."""
    obs_ts = observed_at or datetime.now(timezone.utc).isoformat()
    norm_entries: dict[str, dict[str, Any]] = {}
    for raw_name, raw_entry in structures.items():
        key = str(raw_name).strip().lower()
        if isinstance(raw_entry, Mapping):
            entry_dict = dict(raw_entry)
            vol_ml = _extract_volume_ml(entry_dict, default_volume_unit=default_volume_unit)
            if vol_ml is not None:
                entry_dict["_volume_ml"] = vol_ml
            norm_entries[key] = entry_dict
        elif _is_finite_number(raw_entry):
            norm_entries[key] = {"_volume_ml": float(raw_entry)}

    observations: list[NormalizedObservation] = []
    emitted_metrics: set[str] = set()

    def _emit(metric: str, value: float, unit: str, meta: dict[str, Any] | None = None) -> None:
        if not _is_finite_number(value):
            return
        if metric in emitted_metrics:
            return
        emitted_metrics.add(metric)
        full_meta: dict[str, Any] = {"adapter": "imaging_volumetric"}
        if meta:
            full_meta.update(meta)
        observations.append(
            NormalizedObservation(
                metric=metric,
                value=float(value),
                unit=unit,
                modality=modality,
                observed_at=obs_ts,
                source=source,
                metadata=full_meta,
            )
        )

    # 1. Liver volume & PDFF
    liver = norm_entries.get("liver")
    if liver is not None:
        liver_vol = liver.get("_volume_ml")
        if _is_finite_number(liver_vol) and float(liver_vol) > 0.0:
            _emit("liver_volume_ml", round(float(liver_vol), 2), "mL", {"structure": "liver"})
        for pdff_key in ("pdff_pct", "fat_fraction_pct", "liver_fat_pdff_pct"):
            if _is_finite_number(liver.get(pdff_key)):
                _emit(
                    "liver_fat_pdff_pct",
                    round(_clamp(float(liver[pdff_key]), 0.5, 50.0), 2),
                    "%",
                    {"structure": "liver"},
                )
                break
        else:
            ff = liver.get("fat_fraction")
            if _is_finite_number(ff) and 0.0 < float(ff) <= 1.0:
                _emit(
                    "liver_fat_pdff_pct",
                    round(_clamp(float(ff) * 100.0, 0.5, 50.0), 2),
                    "%",
                    {"structure": "liver"},
                )

    # 2. Skeletal muscle mass
    full_muscle = norm_entries.get("skeletal_muscle") or norm_entries.get("muscle")
    if full_muscle is not None and _is_finite_number(full_muscle.get("_volume_ml")) and float(full_muscle["_volume_ml"]) > 0:
        smm_kg = round(float(full_muscle["_volume_ml"]) * MUSCLE_DENSITY_KG_PER_ML, 3)
        _emit(
            "skeletal_muscle_mass_kg",
            smm_kg,
            "kg",
            {"derivation": "full_body_volume_density_1.06"},
        )
    else:
        regional_ml = sum(
            float(entry["_volume_ml"])
            for name, entry in norm_entries.items()
            if name in _REGIONAL_MUSCLE_KEYS
            and _is_finite_number(entry.get("_volume_ml"))
            and float(entry["_volume_ml"]) > 0
        )
        if regional_ml > 0.0:
            _emit("muscle_volume_total_ml", round(regional_ml, 2), "mL")
            frac = max(0.01, float(regional_muscle_fraction))
            smm_kg = round(_clamp((regional_ml * MUSCLE_DENSITY_KG_PER_ML) / frac, 12.0, 75.0), 3)
            _emit(
                "skeletal_muscle_mass_kg",
                smm_kg,
                "kg",
                {
                    "derivation": "regional_muscle_extrapolation",
                    "regional_volume_ml": round(regional_ml, 2),
                },
            )

    # 3. Lumbar L4-L5 intervertebral disc
    disc_entry = next((norm_entries[k] for k in _DISC_KEYS if k in norm_entries), None)
    if disc_entry is not None:
        explicit_h = disc_entry.get("height_mm")
        if explicit_h is None:
            explicit_h = disc_entry.get("lumbar_l4_l5_disc_height_mm")
        explicit_a = disc_entry.get("area_mm2")
        if explicit_a is None:
            explicit_a = disc_entry.get("disc_area_mm2")
        if _is_finite_number(explicit_h):
            _emit(
                "lumbar_l4_l5_disc_height_mm",
                round(_clamp(float(explicit_h), 3.0, 18.0), 3),
                "mm",
            )
        if _is_finite_number(explicit_a):
            _emit(
                "disc_area_mm2",
                round(_clamp(float(explicit_a), 700.0, 2600.0), 2),
                "mm2",
            )
        disc_vol = disc_entry.get("_volume_ml")
        if (
            ("disc_area_mm2" not in emitted_metrics or "lumbar_l4_l5_disc_height_mm" not in emitted_metrics)
            and _is_finite_number(disc_vol)
            and float(disc_vol) > 0.0
        ):
            vol_mm3 = float(disc_vol) * 1000.0
            area_mm2 = _clamp(_DISC_ASPECT_K * (vol_mm3 ** (2.0 / 3.0)), 700.0, 2600.0)
            height_mm = _clamp(vol_mm3 / area_mm2, 3.0, 18.0)
            _emit(
                "disc_area_mm2",
                round(area_mm2, 2),
                "mm2",
                {"derivation": "disc_volume_aspect_scaling"},
            )
            _emit(
                "lumbar_l4_l5_disc_height_mm",
                round(height_mm, 3),
                "mm",
                {"derivation": "disc_volume_aspect_scaling"},
            )

    # 4. Bone mineral density (explicit T-score or opportunistic CT lumbar HU)
    explicit_t_score: float | None = None
    lumbar_hu_vals: list[float] = []
    for bone_key in _ALL_BONE_KEYS:
        bone_entry = norm_entries.get(bone_key)
        if bone_entry is None:
            continue
        for tk in ("bone_density_t_score", "t_score"):
            if _is_finite_number(bone_entry.get(tk)):
                explicit_t_score = float(bone_entry[tk])
                break
        if bone_key in _LUMBAR_BONE_KEYS:
            hu = bone_entry.get("intensity")
            if _is_finite_number(hu) and 40.0 <= float(hu) <= 400.0:
                lumbar_hu_vals.append(float(hu))

    if explicit_t_score is not None:
        _emit("bone_density_t_score", round(_clamp(explicit_t_score, -4.5, 4.0), 3), "T-score")
    elif modality == "ct_existing" and lumbar_hu_vals:
        mean_hu = sum(lumbar_hu_vals) / len(lumbar_hu_vals)
        t_score = _clamp((mean_hu - 160.0) / 20.0, -4.5, 4.0)
        _emit(
            "bone_density_t_score",
            round(t_score, 3),
            "T-score",
            {"derivation": "ct_opportunistic_lumbar_hu", "mean_lumbar_hu": round(mean_hu, 2)},
        )

    # 5. Secondary organ volumes (3D organ geometry scaling)
    spleen = norm_entries.get("spleen")
    if spleen is not None and _is_finite_number(spleen.get("_volume_ml")) and float(spleen["_volume_ml"]) > 0:
        _emit("spleen_volume_ml", round(float(spleen["_volume_ml"]), 2), "mL")

    kidney_total = 0.0
    for kkey in ("kidney_left", "kidney_right"):
        ke = norm_entries.get(kkey)
        if ke is not None and _is_finite_number(ke.get("_volume_ml")) and float(ke["_volume_ml"]) > 0:
            kidney_total += float(ke["_volume_ml"])
    if kidney_total > 0.0:
        _emit("kidney_volume_total_ml", round(kidney_total, 2), "mL")

    heart = norm_entries.get("heart")
    if heart is not None and _is_finite_number(heart.get("_volume_ml")) and float(heart["_volume_ml"]) > 0:
        _emit("heart_volume_ml", round(float(heart["_volume_ml"]), 2), "mL")

    # 6. Optional co-located scalar metrics pass-through (no duplicates)
    if isinstance(extra_scalar_metrics, Mapping):
        from human_worldmodel.twin.normalizer import resolve_metric_alias

        for raw_key, raw_val in extra_scalar_metrics.items():
            if not _is_finite_number(raw_val):
                continue
            resolved = resolve_metric_alias(str(raw_key))
            if not resolved:
                continue
            canonical, unit, _ = resolved
            _emit(canonical, float(raw_val), unit)

    return observations


def normalize_totalsegmentator_json(
    payload: Mapping[str, Any],
    *,
    source: str = "totalsegmentator_statistics.json",
    default_volume_unit: str = "mm3",
    regional_muscle_fraction: float = REGIONAL_HIP_TRUNK_FRACTION,
) -> list[NormalizedObservation]:
    """Normalize a TotalSegmentator `statistics.json` or volumetric summary payload."""
    modality = str(payload.get("modality") or "mri")
    observed_at = str(payload.get("observed_at") or datetime.now(timezone.utc).isoformat())
    vol_unit = str(payload.get("volume_unit") or default_volume_unit)

    if isinstance(payload.get("structures"), Mapping):
        structures = payload["structures"]
    elif isinstance(payload.get("totalsegmentator"), Mapping):
        structures = payload["totalsegmentator"]
    else:
        structures = {
            k: v
            for k, v in payload.items()
            if isinstance(v, Mapping) and bool(set(v.keys()) & _VOLUME_KEYS)
        }

    extra_metrics = payload.get("metrics") if isinstance(payload.get("metrics"), Mapping) else None
    return volumetric_structures_to_observations(
        structures,
        source=source,
        modality=modality,
        observed_at=observed_at,
        default_volume_unit=vol_unit,
        regional_muscle_fraction=regional_muscle_fraction,
        extra_scalar_metrics=extra_metrics,
    )


# ------------------------------------------------------------------
# 3. Pure-Python Stdlib NIfTI-1 (.nii / .nii.gz) Parser
# ------------------------------------------------------------------


def _open_nifti_stream(path: Path):
    with path.open("rb") as probe:
        magic2 = probe.read(2)
    if magic2 == b"\x1f\x8b" or path.name.lower().endswith(".nii.gz"):
        return gzip.open(path, "rb")
    return path.open("rb")


def parse_nifti1_header(header_bytes: bytes) -> NiftiHeader:
    """Parse a 348-byte NIfTI-1 binary header without touching PHI fields (`descrip`/`aux_file`)."""
    if len(header_bytes) < 348:
        raise ValueError(f"Invalid NIfTI-1 header: expected at least 348 bytes, got {len(header_bytes)}")

    le_size = struct.unpack_from("<i", header_bytes, 0)[0]
    be_size = struct.unpack_from(">i", header_bytes, 0)[0]
    if le_size == 348:
        endian = "<"
        sizeof_hdr = le_size
    elif be_size == 348:
        endian = ">"
        sizeof_hdr = be_size
    elif le_size == 540 or be_size == 540:
        raise ValueError("NIfTI-2 format (sizeof_hdr == 540) requires nibabel")
    else:
        raise ValueError(f"Invalid NIfTI-1 header: sizeof_hdr != 348 (got {le_size})")

    dim = struct.unpack_from(f"{endian}8h", header_bytes, 40)
    ndim = int(dim[0])
    if not (1 <= ndim <= 7):
        raise ValueError(f"Invalid NIfTI-1 ndim={ndim}; expected 1..7")
    shape = tuple(int(d) for d in dim[1 : 1 + ndim])
    if any(d < 1 for d in shape):
        raise ValueError(f"Invalid NIfTI-1 shape={shape}; all dimensions must be >= 1")

    datatype = int(struct.unpack_from(f"{endian}h", header_bytes, 70)[0])
    bitpix = int(struct.unpack_from(f"{endian}h", header_bytes, 72)[0])
    if datatype not in NIFTI1_DATATYPES:
        raise ValueError(f"Unsupported NIfTI-1 datatype code {datatype}")

    pixdim = struct.unpack_from(f"{endian}8f", header_bytes, 76)
    raw_vox_offset = float(struct.unpack_from(f"{endian}f", header_bytes, 108)[0])
    raw_scl_slope = float(struct.unpack_from(f"{endian}f", header_bytes, 112)[0])
    raw_scl_inter = float(struct.unpack_from(f"{endian}f", header_bytes, 116)[0])
    xyzt_units = int(struct.unpack_from("B", header_bytes, 123)[0])
    # NOTE: Strictly skip bytes 148..252 (`descrip` and `aux_file`) per Zero-PHI policy
    magic_raw = struct.unpack_from("4s", header_bytes, 344)[0]
    magic = magic_raw.decode("ascii", errors="replace").rstrip("\x00")

    spatial_code = xyzt_units & 0x07
    if spatial_code == 1:
        scale_to_mm = 1000.0
    elif spatial_code == 3:
        scale_to_mm = 0.001
    else:
        scale_to_mm = 1.0

    def _axis_mm(idx: int) -> float:
        val = float(pixdim[idx]) if idx <= ndim else 1.0
        if not math.isfinite(val) or val == 0.0:
            return 1.0
        return abs(val) * scale_to_mm

    dx_mm, dy_mm, dz_mm = _axis_mm(1), _axis_mm(2), _axis_mm(3)
    max_vox_offset = 64 * 1024 * 1024
    if not math.isfinite(raw_vox_offset) or raw_vox_offset < 0.0 or raw_vox_offset > max_vox_offset:
        raise ValueError(
            f"Invalid NIfTI-1 vox_offset={raw_vox_offset!r}; expected finite offset in [0, {max_vox_offset}]"
        )
    vox_offset = max(348, int(raw_vox_offset))

    if not math.isfinite(raw_scl_slope) or raw_scl_slope == 0.0:
        scl_slope = 1.0
        scl_inter = 0.0
    else:
        scl_slope = raw_scl_slope
        scl_inter = raw_scl_inter if math.isfinite(raw_scl_inter) else 0.0

    voxel_volume_mm3 = abs(dx_mm * dy_mm * dz_mm)
    voxel_volume_ml = voxel_volume_mm3 / 1000.0

    return NiftiHeader(
        sizeof_hdr=sizeof_hdr,
        endian=endian,
        ndim=ndim,
        shape=shape,
        datatype=datatype,
        bitpix=bitpix,
        pixdim_mm=(dx_mm, dy_mm, dz_mm),
        vox_offset=vox_offset,
        scl_slope=scl_slope,
        scl_inter=scl_inter,
        xyzt_units=xyzt_units,
        magic=magic,
        voxel_volume_mm3=voxel_volume_mm3,
        voxel_volume_ml=voxel_volume_ml,
    )


def _read_nifti_via_stdlib(
    path: Path,
    *,
    label_map: dict[int, str],
) -> NiftiVolumeSummary:
    if not path.is_file():
        raise FileNotFoundError(f"NIfTI-1 file not found: {path}")

    counts: Counter[int] = Counter()
    try:
        with _open_nifti_stream(path) as stream:
            raw_hdr = stream.read(348)
            header = parse_nifti1_header(raw_hdr)

            if header.magic == "ni1":
                raise ValueError("Dual-file NIfTI (.hdr/.img with magic 'ni1') lacks embedded voxel payload")

            skip_bytes = header.vox_offset - 348
            if skip_bytes > 0:
                remaining_skip = skip_bytes
                while remaining_skip > 0:
                    take_skip = min(remaining_skip, 65536)
                    skipped = stream.read(take_skip)
                    if len(skipped) < take_skip:
                        raise ValueError("Truncated NIfTI-1 file before vox_offset")
                    remaining_skip -= len(skipped)

            fmt_char, bpv = NIFTI1_DATATYPES[header.datatype]
            # For 4D volumes, read the first 3D volume
            vol_shape = header.shape[:3]
            n_voxels = math.prod(vol_shape)
            chunk_voxels = 65536
            is_unscaled_int = (
                header.scl_slope == 1.0
                and header.scl_inter == 0.0
                and header.datatype not in (16, 64)
            )

            remaining = n_voxels
            while remaining > 0:
                take = min(remaining, chunk_voxels)
                raw_chunk = stream.read(take * bpv)
                if len(raw_chunk) < take * bpv:
                    raise ValueError(
                        f"Truncated NIfTI-1 voxel payload: expected {n_voxels * bpv} bytes"
                    )
                vals = struct.unpack(f"{header.endian}{take}{fmt_char}", raw_chunk)
                if is_unscaled_int:
                    counts.update(vals)
                else:
                    slope = header.scl_slope
                    inter = header.scl_inter
                    for v in vals:
                        fv = float(v)
                        if not math.isfinite(fv):
                            continue
                        scaled = fv * slope + inter
                        if not math.isfinite(scaled):
                            continue
                        lbl = int(round(scaled))
                        if lbl != 0:
                            counts[lbl] += 1
                remaining -= take
    except (gzip.BadGzipFile, EOFError, zlib.error, struct.error, OSError):
        raise ValueError(f"Corrupt or truncated NIfTI-1 file: {path.name}") from None

    counts.pop(0, None)
    label_volumes_ml: dict[str, float] = {}
    unmapped_labels_ml: dict[int, float] = {}
    total_fg_ml = 0.0
    for lbl_id, vox_cnt in sorted(counts.items()):
        if lbl_id == 0 or vox_cnt <= 0:
            continue
        vol_ml = round(vox_cnt * header.voxel_volume_ml, 4)
        total_fg_ml += vol_ml
        if lbl_id in label_map:
            name = label_map[lbl_id]
            label_volumes_ml[name] = round(label_volumes_ml.get(name, 0.0) + vol_ml, 4)
        else:
            unmapped_labels_ml[int(lbl_id)] = vol_ml

    return NiftiVolumeSummary(
        header=header,
        label_volumes_ml=label_volumes_ml,
        unmapped_labels_ml=unmapped_labels_ml,
        total_foreground_ml=round(total_fg_ml, 4),
        backend="stdlib_nifti1",
    )


def _read_nifti_via_nibabel(
    path: Path,
    *,
    label_map: dict[int, str],
) -> NiftiVolumeSummary:
    import nibabel as nib  # type: ignore[import-not-found]

    img = nib.load(str(path))
    data = img.get_fdata()
    zooms = tuple(float(z) for z in img.header.get_zooms()[:3])
    while len(zooms) < 3:
        zooms = zooms + (1.0,)
    vox_mm3 = abs(zooms[0] * zooms[1] * zooms[2])
    vox_ml = vox_mm3 / 1000.0
    shape = tuple(int(s) for s in data.shape)

    hdr = NiftiHeader(
        sizeof_hdr=348,
        endian="<",
        ndim=len(shape),
        shape=shape,
        datatype=16,
        bitpix=32,
        pixdim_mm=(zooms[0], zooms[1], zooms[2]),
        vox_offset=352,
        scl_slope=1.0,
        scl_inter=0.0,
        xyzt_units=2,
        magic="n+1",
        voxel_volume_mm3=vox_mm3,
        voxel_volume_ml=vox_ml,
    )

    counts: Counter[int] = Counter()
    flat = data[..., 0].ravel() if len(shape) > 3 else data.ravel()
    for val in flat:
        fv = float(val)
        if not math.isfinite(fv):
            continue
        lbl = int(round(fv))
        if lbl != 0:
            counts[lbl] += 1

    label_volumes_ml: dict[str, float] = {}
    unmapped_labels_ml: dict[int, float] = {}
    total_fg_ml = 0.0
    for lbl_id, vox_cnt in sorted(counts.items()):
        vol_ml = round(vox_cnt * vox_ml, 4)
        total_fg_ml += vol_ml
        if lbl_id in label_map:
            name = label_map[lbl_id]
            label_volumes_ml[name] = round(label_volumes_ml.get(name, 0.0) + vol_ml, 4)
        else:
            unmapped_labels_ml[int(lbl_id)] = vol_ml

    return NiftiVolumeSummary(
        header=hdr,
        label_volumes_ml=label_volumes_ml,
        unmapped_labels_ml=unmapped_labels_ml,
        total_foreground_ml=round(total_fg_ml, 4),
        backend="nibabel",
    )


def read_nifti_label_volumes(
    path: Path,
    *,
    label_map: dict[int, str] | None = None,
    use_nibabel: bool = True,
) -> NiftiVolumeSummary:
    """Extract organ/structure label volumes (mL) from a NIfTI-1 `.nii` or `.nii.gz` file."""
    nifti_path = Path(path)
    lmap = label_map if label_map is not None else DEFAULT_TOTALSEGMENTATOR_LABEL_MAP
    if use_nibabel and importlib.util.find_spec("nibabel") is not None:
        return _read_nifti_via_nibabel(nifti_path, label_map=lmap)
    return _read_nifti_via_stdlib(nifti_path, label_map=lmap)


def normalize_nifti_file(
    path: Path,
    *,
    source: str | None = None,
    modality: str = "mri",
    observed_at: str | None = None,
    label_map: dict[int, str] | None = None,
    use_nibabel: bool = True,
) -> list[NormalizedObservation]:
    """Normalize a local NIfTI-1 segmentation volume into canonical anatomical observations."""
    nifti_path = Path(path)
    src_name = source if source is not None else nifti_path.name
    summary = read_nifti_label_volumes(
        nifti_path,
        label_map=label_map,
        use_nibabel=use_nibabel,
    )
    return volumetric_structures_to_observations(
        summary.label_volumes_ml,
        source=src_name,
        modality=modality,
        observed_at=observed_at,
    )


# ------------------------------------------------------------------
# 4. Anatomical Mesh Asset Discovery & Registration (.stl/.obj/.glb)
# ------------------------------------------------------------------


def discover_anatomical_meshes(
    mesh_dir: Path,
    *,
    modality: str = "mri",
    fidelity: str = "L2",
    volumes_ml: dict[str, float] | None = None,
    recursive: bool = False,
) -> list[dict[str, Any]]:
    """Discover de-identified `.stl`/`.obj`/`.glb` surface meshes in a local directory."""
    root = Path(mesh_dir)
    if not root.exists() or not root.is_dir():
        return []
    candidates = root.rglob("*") if recursive else root.iterdir()
    discovered: list[dict[str, Any]] = []
    vol_lookup = volumes_ml or {}
    for p in sorted(candidates, key=lambda x: x.name.lower()):
        if not p.is_file():
            continue
        if p.suffix.lower() not in SUPPORTED_MESH_EXTENSIONS:
            continue
        organ_id = re.sub(r"[^a-z0-9_]+", "_", p.stem.strip().lower()).strip("_")
        if not organ_id:
            continue
        sha = hashlib.sha256(p.read_bytes()).hexdigest()
        discovered.append(
            {
                "organ_id": organ_id,
                "mesh_path": p,
                "modality": modality,
                "fmt": p.suffix.lstrip(".").lower(),
                "volume_ml": vol_lookup.get(organ_id),
                "fidelity": fidelity,
                "sha256": sha,
                "file_size_bytes": p.stat().st_size,
            }
        )
    return discovered


def register_discovered_meshes(
    store: Any,
    mesh_dir: Path,
    *,
    modality: str = "mri",
    fidelity: str = "L2",
    volumes_ml: dict[str, float] | None = None,
    recursive: bool = False,
) -> list[dict[str, Any]]:
    """Discover surface meshes and register each in `TwinStore.register_mesh_asset`."""
    meshes = discover_anatomical_meshes(
        mesh_dir,
        modality=modality,
        fidelity=fidelity,
        volumes_ml=volumes_ml,
        recursive=recursive,
    )
    registered: list[dict[str, Any]] = []
    for m in meshes:
        rec = store.register_mesh_asset(
            organ_id=m["organ_id"],
            mesh_path=m["mesh_path"],
            modality=m["modality"],
            fmt=m["fmt"],
            volume_ml=m["volume_ml"],
            fidelity=m["fidelity"],
        )
        registered.append(rec)
    return registered
