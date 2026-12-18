"""Biomechanics MoCap & sEMG ingestion bridge (OpenCap .mot/.trc/JSON/CSV, IEEE-754 C3D, sEMG CSV).

Pure Python 3.12 stdlib implementation including a radix-2 Cooley-Tukey FFT for sEMG
median frequency (MDF) fatigue analysis and a binary Intel IEEE-754 C3D reader.
"""

from __future__ import annotations

import cmath
import csv
from dataclasses import dataclass
from datetime import datetime, timezone
import math
from pathlib import Path
import re
import struct
from typing import Any, Mapping, Sequence

from human_worldmodel.plugins.base import NormalizedObservation

_RAD_TO_DEG = 180.0 / math.pi

_RIGHT_KNEE_COLS = frozenset({"knee_angle_r", "knee_flexion_r", "knee_flex_r", "r_knee_flexion"})
_LEFT_KNEE_COLS = frozenset({"knee_angle_l", "knee_flexion_l", "knee_flex_l", "l_knee_flexion"})
_GENERIC_KNEE_COLS = frozenset({"knee_flexion", "knee_angle", "peak_knee_flexion_deg"})
_VALGUS_COLS = frozenset(
    {
        "knee_adduction_r",
        "knee_adduction_l",
        "knee_valgus_r",
        "knee_valgus_l",
        "knee_abduction_r",
        "knee_abduction_l",
        "knee_valgus_deg",
    }
)
_LUMBAR_COLS = frozenset(
    {"lumbar_extension", "lumbar_flexion", "trunk_flexion", "lumbar_flexion_deg"}
)
_RIGHT_HIP_COLS = frozenset({"hip_flexion_r", "hip_angle_r"})
_LEFT_HIP_COLS = frozenset({"hip_flexion_l", "hip_angle_l"})

_OPENCAP_ANGLE_HEADERS = (
    _RIGHT_KNEE_COLS
    | _LEFT_KNEE_COLS
    | _VALGUS_COLS
    | _LUMBAR_COLS
    | _RIGHT_HIP_COLS
    | _LEFT_HIP_COLS
    | frozenset({"pelvis_tilt"})
)

_MARKER_ALIASES: dict[str, frozenset[str]] = {
    "r_hip": frozenset({"rhip", "rhjc", "rasi", "rasis", "righthip"}),
    "l_hip": frozenset({"lhip", "lhjc", "lasi", "lasis", "lefthip"}),
    "r_knee": frozenset({"rknee", "rkjc", "rkne", "rkneelat", "rightknee"}),
    "l_knee": frozenset({"lknee", "lkjc", "lkne", "lkneelat", "leftknee"}),
    "r_ankle": frozenset({"rankle", "rajc", "rank", "ranklelat", "rightankle"}),
    "l_ankle": frozenset({"lankle", "lajc", "lank", "lanklelat", "leftankle"}),
    "pelvis": frozenset({"pelvis", "sacrum", "midhip", "psismid"}),
    "upper_trunk": frozenset({"c7", "neck", "thorax", "midshoulder", "sternum", "t10"}),
    "r_shoulder": frozenset({"rsho", "rshoulder", "rightshoulder"}),
    "l_shoulder": frozenset({"lsho", "lshoulder", "leftshoulder"}),
}

_SEMG_SUMMARY_COLS = frozenset({"left_rms_uv", "right_rms_uv", "mdf_start_hz", "mdf_end_hz"})


def _clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, val))


def _norm_col(name: str) -> str:
    return re.sub(r"[\s\-]+", "_", name.strip().lower())


def _norm_marker(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.strip().lower())


@dataclass(frozen=True)
class C3DData:
    """Parsed Intel IEEE-754 C3D motion-capture file."""

    n_points: int
    n_frames: int
    frame_rate_hz: float
    scale_factor: float
    processor_type: int
    labels: tuple[str, ...]
    markers: dict[str, list[tuple[float, float, float] | None]]


# ------------------------------------------------------------------
# 1. Shared Kinematics & 3D Marker Extractors
# ------------------------------------------------------------------


def _summarize_joint_angle_columns(
    columns: Mapping[str, list[float]],
    *,
    source: str,
    observed_at: str,
    extra_meta: dict[str, Any] | None = None,
) -> list[NormalizedObservation]:
    norm_cols: dict[str, list[float]] = {
        _norm_col(k): [float(v) for v in vals if math.isfinite(float(v))]
        for k, vals in columns.items()
        if vals
    }

    r_knee_vals: list[float] = []
    l_knee_vals: list[float] = []
    gen_knee_vals: list[float] = []
    valgus_vals: list[float] = []
    lumbar_vals: list[float] = []
    r_hip_vals: list[float] = []
    l_hip_vals: list[float] = []

    for col_name, vals in norm_cols.items():
        if not vals:
            continue
        if col_name in _RIGHT_KNEE_COLS:
            r_knee_vals.extend(vals)
        elif col_name in _LEFT_KNEE_COLS:
            l_knee_vals.extend(vals)
        elif col_name in _GENERIC_KNEE_COLS:
            gen_knee_vals.extend(vals)
        if col_name in _VALGUS_COLS:
            valgus_vals.extend(vals)
        if col_name in _LUMBAR_COLS:
            lumbar_vals.extend(vals)
        if col_name in _RIGHT_HIP_COLS:
            r_hip_vals.extend(vals)
        if col_name in _LEFT_HIP_COLS:
            l_hip_vals.extend(vals)

    if not lumbar_vals and "pelvis_tilt" in norm_cols:
        lumbar_vals.extend(norm_cols["pelvis_tilt"])

    peak_r = max((abs(v) for v in r_knee_vals), default=None)
    peak_l = max((abs(v) for v in l_knee_vals), default=None)
    peak_gen = max((abs(v) for v in gen_knee_vals), default=None)

    knee_peaks = [p for p in (peak_r, peak_l, peak_gen) if p is not None]
    peak_knee_flexion = max(knee_peaks) if knee_peaks else None

    knee_sym: float | None = None
    if peak_r is not None and peak_l is not None:
        knee_sym = _clamp(1.0 - abs(peak_r - peak_l) / max(peak_r, peak_l, 1e-6), 0.5, 1.0)

    hip_sym: float | None = None
    if r_hip_vals and l_hip_vals:
        hr = max(abs(v) for v in r_hip_vals)
        hl = max(abs(v) for v in l_hip_vals)
        hip_sym = _clamp(1.0 - abs(hr - hl) / max(hr, hl, 1e-6), 0.5, 1.0)

    knee_valgus = max((abs(v) for v in valgus_vals), default=None)
    lumbar_flex = max((abs(v) for v in lumbar_vals), default=None)

    if "gait_efficiency" in norm_cols and norm_cols["gait_efficiency"]:
        gait_eff = _clamp(
            sum(norm_cols["gait_efficiency"]) / len(norm_cols["gait_efficiency"]),
            0.6,
            1.4,
        )
    else:
        sym_list = [s for s in (knee_sym, hip_sym) if s is not None]
        sym = (sum(sym_list) / len(sym_list)) if sym_list else 0.95
        valgus_pen = max(0.0, (knee_valgus or 0.0) - 5.0) * 0.015
        lumbar_pen = max(0.0, (lumbar_flex or 0.0) - 25.0) * 0.004
        gait_eff = _clamp(0.70 + 0.35 * sym - valgus_pen - lumbar_pen, 0.60, 1.35)

    base_meta: dict[str, Any] = {"adapter": "mocap_kinematics"}
    if extra_meta:
        base_meta.update(extra_meta)

    observations: list[NormalizedObservation] = [
        NormalizedObservation(
            metric="gait_efficiency",
            value=round(gait_eff, 4),
            unit="ratio",
            modality="mocap",
            observed_at=observed_at,
            source=source,
            metadata=dict(base_meta),
        )
    ]

    if peak_knee_flexion is not None:
        observations.append(
            NormalizedObservation(
                metric="peak_knee_flexion_deg",
                value=round(peak_knee_flexion, 2),
                unit="deg",
                modality="mocap",
                observed_at=observed_at,
                source=source,
                metadata=dict(base_meta),
            )
        )
    if knee_valgus is not None:
        observations.append(
            NormalizedObservation(
                metric="knee_valgus_deg",
                value=round(knee_valgus, 2),
                unit="deg",
                modality="mocap",
                observed_at=observed_at,
                source=source,
                metadata=dict(base_meta),
            )
        )
    if lumbar_flex is not None:
        observations.append(
            NormalizedObservation(
                metric="lumbar_flexion_deg",
                value=round(lumbar_flex, 2),
                unit="deg",
                modality="mocap",
                observed_at=observed_at,
                source=source,
                metadata=dict(base_meta),
            )
        )

    return observations


def _vec_sub(
    a: tuple[float, float, float], b: tuple[float, float, float]
) -> tuple[float, float, float]:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _vec_mid(
    a: tuple[float, float, float], b: tuple[float, float, float]
) -> tuple[float, float, float]:
    return (0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), 0.5 * (a[2] + b[2]))


def _vec_norm(v: tuple[float, float, float]) -> float:
    return math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])


def _vec_dot(
    a: tuple[float, float, float], b: tuple[float, float, float]
) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _extract_kinematics_from_markers(
    markers: Mapping[str, list[tuple[float, float, float] | None]],
    *,
    frame_rate_hz: float,
    source: str,
    observed_at: str,
    extra_meta: dict[str, Any] | None = None,
) -> list[NormalizedObservation]:
    """Compute knee flexion, lumbar flexion, and gait efficiency from 3D marker trajectories."""
    canonical_markers: dict[str, list[tuple[float, float, float] | None]] = {}
    for raw_name, pts in markers.items():
        norm_n = _norm_marker(raw_name)
        for role, aliases in _MARKER_ALIASES.items():
            if norm_n in aliases and role not in canonical_markers:
                canonical_markers[role] = pts
                break

    n_frames = max((len(v) for v in markers.values()), default=0)

    def _knee_flexion_series(
        hip_key: str, knee_key: str, ankle_key: str
    ) -> list[float]:
        if not (hip_key in canonical_markers and knee_key in canonical_markers and ankle_key in canonical_markers):
            return []
        hips = canonical_markers[hip_key]
        knees = canonical_markers[knee_key]
        ankles = canonical_markers[ankle_key]
        angles: list[float] = []
        for i in range(min(len(hips), len(knees), len(ankles))):
            h, k, a = hips[i], knees[i], ankles[i]
            if h is None or k is None or a is None:
                continue
            u = _vec_sub(h, k)
            v = _vec_sub(a, k)
            nu, nv = _vec_norm(u), _vec_norm(v)
            if nu < 1e-6 or nv < 1e-6:
                continue
            cos_t = _clamp(_vec_dot(u, v) / (nu * nv), -1.0, 1.0)
            theta_internal = math.acos(cos_t) * _RAD_TO_DEG
            angles.append(180.0 - theta_internal)
        return angles

    r_knee_angles = _knee_flexion_series("r_hip", "r_knee", "r_ankle")
    l_knee_angles = _knee_flexion_series("l_hip", "l_knee", "l_ankle")

    # Resolve pelvis and upper-trunk series before vertical-axis detection
    pelvis_series = canonical_markers.get("pelvis")
    if pelvis_series is None and "r_hip" in canonical_markers and "l_hip" in canonical_markers:
        pelvis_series = [
            _vec_mid(rh, lh) if (rh is not None and lh is not None) else None
            for rh, lh in zip(canonical_markers["r_hip"], canonical_markers["l_hip"])
        ]
    trunk_series = canonical_markers.get("upper_trunk")
    if trunk_series is None and "r_shoulder" in canonical_markers and "l_shoulder" in canonical_markers:
        trunk_series = [
            _vec_mid(rs, ls) if (rs is not None and ls is not None) else None
            for rs, ls in zip(canonical_markers["r_shoulder"], canonical_markers["l_shoulder"])
        ]

    # Auto-detect vertical axis (Y-up for OpenCap/OpenSim vs Z-up for Vicon/Qualisys)
    # Accumulate vertical spans across lower-limb and trunk segments so trunk-only
    # or 90-degree flexed-knee poses detect Z-up vs Y-up accurately.
    dy_sum = 0.0
    dz_sum = 0.0
    vertical_pairs: list[
        tuple[
            list[tuple[float, float, float] | None],
            list[tuple[float, float, float] | None],
        ]
    ] = []
    for k1, k2 in (
        ("r_hip", "r_ankle"),
        ("l_hip", "l_ankle"),
        ("r_hip", "r_knee"),
        ("l_hip", "l_knee"),
    ):
        if k1 in canonical_markers and k2 in canonical_markers:
            vertical_pairs.append((canonical_markers[k1], canonical_markers[k2]))
    if pelvis_series is not None and trunk_series is not None:
        vertical_pairs.append((pelvis_series, trunk_series))

    for series_a, series_b in vertical_pairs:
        for p1, p2 in zip(series_a, series_b):
            if p1 is not None and p2 is not None:
                dy_sum += abs(p1[1] - p2[1])
                dz_sum += abs(p1[2] - p2[2])
    up_axis = (0.0, 1.0, 0.0) if dy_sum >= dz_sum else (0.0, 0.0, 1.0)

    lumbar_angles: list[float] = []
    if pelvis_series is not None and trunk_series is not None:
        for p, t in zip(pelvis_series, trunk_series):
            if p is None or t is None:
                continue
            tv = _vec_sub(t, p)
            nt = _vec_norm(tv)
            if nt < 1e-6:
                continue
            cos_v = _clamp(_vec_dot(tv, up_axis) / nt, -1.0, 1.0)
            lumbar_angles.append(math.acos(cos_v) * _RAD_TO_DEG)

    peak_r = max(r_knee_angles) if r_knee_angles else None
    peak_l = max(l_knee_angles) if l_knee_angles else None
    peaks = [p for p in (peak_r, peak_l) if p is not None]
    peak_knee = max(peaks) if peaks else None
    lumbar_peak = max(lumbar_angles) if lumbar_angles else None

    if peak_r is not None and peak_l is not None:
        sym = _clamp(1.0 - abs(peak_r - peak_l) / max(peak_r, peak_l, 1e-6), 0.5, 1.0)
        gait_eff = _clamp(0.70 + 0.35 * sym, 0.60, 1.35)
    else:
        # Smoothness proxy from marker occlusion / trajectory stability
        valid_pts = sum(1 for pts in markers.values() for pt in pts if pt is not None)
        total_pts = max(1, sum(len(pts) for pts in markers.values()))
        completeness = valid_pts / total_pts
        gait_eff = _clamp(0.80 + 0.22 * completeness, 0.65, 1.20)

    meta: dict[str, Any] = {
        "adapter": "mocap_3d_markers",
        "frame_rate_hz": round(float(frame_rate_hz), 2),
        "n_frames": n_frames,
    }
    if extra_meta:
        meta.update(extra_meta)

    observations: list[NormalizedObservation] = [
        NormalizedObservation(
            metric="gait_efficiency",
            value=round(gait_eff, 4),
            unit="ratio",
            modality="mocap",
            observed_at=observed_at,
            source=source,
            metadata=dict(meta),
        )
    ]
    if peak_knee is not None:
        observations.append(
            NormalizedObservation(
                metric="peak_knee_flexion_deg",
                value=round(peak_knee, 2),
                unit="deg",
                modality="mocap",
                observed_at=observed_at,
                source=source,
                metadata=dict(meta),
            )
        )
    if lumbar_peak is not None:
        observations.append(
            NormalizedObservation(
                metric="lumbar_flexion_deg",
                value=round(lumbar_peak, 2),
                unit="deg",
                modality="mocap",
                observed_at=observed_at,
                source=source,
                metadata=dict(meta),
            )
        )
    return observations


# ------------------------------------------------------------------
# 2. OpenCap .mot, .trc, JSON & CSV Parsers
# ------------------------------------------------------------------


def normalize_opencap_mot(
    path: Path,
    *,
    source: str | None = None,
    observed_at: str | None = None,
) -> list[NormalizedObservation]:
    """Parse an OpenCap/OpenSim `.mot` storage file into canonical MoCap observations."""
    mot_path = Path(path)
    src_name = source if source is not None else mot_path.name
    obs_ts = observed_at or datetime.now(timezone.utc).isoformat()

    lines = mot_path.read_text(encoding="utf-8-sig").splitlines()
    endheader_idx: int | None = None
    in_degrees = True

    for idx, raw_line in enumerate(lines):
        stripped = raw_line.strip()
        if stripped.lower() == "endheader":
            endheader_idx = idx
            break
        if "=" in stripped:
            k, v = stripped.split("=", 1)
            if k.strip().lower() == "indegrees":
                in_degrees = v.strip().lower() not in ("no", "false", "0")

    if endheader_idx is None:
        raise ValueError(
            f"Invalid OpenCap/OpenSim .mot file '{mot_path.name}': missing 'endheader' marker"
        )

    post_lines = [ln for ln in lines[endheader_idx + 1 :] if ln.strip()]
    if len(post_lines) < 2:
        raise ValueError(f"OpenCap .mot file '{mot_path.name}' has no numeric data rows")

    header_line = post_lines[0]
    col_names = (
        [c.strip() for c in header_line.split("\t") if c.strip()]
        if "\t" in header_line
        else header_line.split()
    )
    columns: dict[str, list[float]] = {c: [] for c in col_names}
    scale = 1.0 if in_degrees else _RAD_TO_DEG
    non_angle_cols = {"time", "frame", "gait_efficiency"}

    n_rows = 0
    for row_line in post_lines[1:]:
        tokens = row_line.split("\t") if "\t" in row_line else row_line.split()
        if len(tokens) < len(col_names):
            continue
        parsed_vals: list[float] = []
        valid_row = True
        for tok in tokens[: len(col_names)]:
            try:
                parsed_vals.append(float(tok))
            except ValueError:
                valid_row = False
                break
        if not valid_row:
            continue
        n_rows += 1
        for col_name, val in zip(col_names, parsed_vals):
            factor = 1.0 if _norm_col(col_name) in non_angle_cols else scale
            columns[col_name].append(val * factor)

    if n_rows == 0:
        raise ValueError(f"OpenCap .mot file '{mot_path.name}' contained zero valid numeric rows")

    return _summarize_joint_angle_columns(
        columns,
        source=src_name,
        observed_at=obs_ts,
        extra_meta={"format": "opencap_mot", "in_degrees": in_degrees, "n_frames": n_rows},
    )


def normalize_opencap_trc(
    path: Path,
    *,
    source: str | None = None,
    observed_at: str | None = None,
) -> list[NormalizedObservation]:
    """Parse an OpenCap/OpenSim `.trc` 3D marker trajectory file."""
    trc_path = Path(path)
    src_name = source if source is not None else trc_path.name
    obs_ts = observed_at or datetime.now(timezone.utc).isoformat()

    lines = trc_path.read_text(encoding="utf-8-sig").splitlines()
    if len(lines) < 6 or not lines[0].strip().lower().startswith("pathfiletype"):
        raise ValueError(f"Invalid .trc file '{trc_path.name}': missing PathFileType header")

    meta_keys = [k.strip().lower() for k in lines[1].split("\t")]
    meta_vals = [v.strip() for v in lines[2].split("\t")]
    meta_map = dict(zip(meta_keys, meta_vals))
    try:
        data_rate = float(meta_map.get("datarate", "60.0"))
    except ValueError:
        data_rate = 60.0
    units = meta_map.get("units", "m").lower()
    coord_scale = 0.001 if units == "mm" else 1.0

    marker_header_tokens = lines[3].split("\t")
    marker_names: list[str] = []
    for tok in marker_header_tokens[2:]:
        cleaned = tok.strip()
        if cleaned:
            marker_names.append(cleaned)

    if not marker_names:
        raise ValueError(f"Invalid .trc file '{trc_path.name}': no marker names found")

    markers: dict[str, list[tuple[float, float, float] | None]] = {m: [] for m in marker_names}
    for raw_row in lines[5:]:
        if not raw_row.strip():
            continue
        cols = raw_row.split("\t")
        if len(cols) < 2:
            continue
        for m_idx, m_name in enumerate(marker_names):
            c0 = 2 + 3 * m_idx
            if c0 + 2 >= len(cols):
                markers[m_name].append(None)
                continue
            try:
                x = float(cols[c0]) * coord_scale
                y = float(cols[c0 + 1]) * coord_scale
                z = float(cols[c0 + 2]) * coord_scale
                if math.isfinite(x) and math.isfinite(y) and math.isfinite(z):
                    markers[m_name].append((x, y, z))
                else:
                    markers[m_name].append(None)
            except ValueError:
                markers[m_name].append(None)

    return _extract_kinematics_from_markers(
        markers,
        frame_rate_hz=data_rate,
        source=src_name,
        observed_at=obs_ts,
        extra_meta={"format": "opencap_trc", "units": units},
    )


def is_opencap_json(payload: Any) -> bool:
    """Detect OpenCap joint-angle JSON without matching `mri_anatomy_sample.json` or FHIR."""
    if not isinstance(payload, Mapping):
        return False
    if payload.get("resourceType") in ("Bundle", "Observation"):
        return False
    for key in ("joint_angles", "kinematics", "opencap"):
        val = payload.get(key)
        if isinstance(val, (Mapping, list)) and len(val) > 0:
            return True
    frames = payload.get("frames")
    if isinstance(frames, list) and frames and isinstance(frames[0], Mapping):
        frame_keys = {_norm_col(str(k)) for k in frames[0].keys()}
        if frame_keys & _OPENCAP_ANGLE_HEADERS:
            return True
    return False


def normalize_opencap_json(
    payload: Mapping[str, Any],
    *,
    source: str = "opencap.json",
    observed_at: str | None = None,
) -> list[NormalizedObservation]:
    """Parse OpenCap joint-angle JSON (`joint_angles`/`kinematics`/`opencap`/`frames`)."""
    obs_ts = str(payload.get("observed_at") or observed_at or datetime.now(timezone.utc).isoformat())
    columns: dict[str, list[float]] = {}

    container: Any = None
    for key in ("joint_angles", "kinematics", "opencap", "frames"):
        if key in payload:
            container = payload[key]
            break

    if isinstance(container, Mapping):
        for k, v in container.items():
            if isinstance(v, list):
                nums = [float(x) for x in v if isinstance(x, (int, float)) and not isinstance(x, bool)]
                if nums:
                    columns[str(k)] = nums
            elif isinstance(v, (int, float)) and not isinstance(v, bool):
                columns[str(k)] = [float(v)]
    elif isinstance(container, list):
        for frame in container:
            if not isinstance(frame, Mapping):
                continue
            for k, v in frame.items():
                if isinstance(v, (int, float)) and not isinstance(v, bool):
                    columns.setdefault(str(k), []).append(float(v))

    if not columns:
        return []
    return _summarize_joint_angle_columns(
        columns,
        source=source,
        observed_at=obs_ts,
        extra_meta={"format": "opencap_json"},
    )


def is_opencap_csv_headers(headers: Sequence[str]) -> bool:
    """Return True if CSV headers match OpenCap joint kinematics exports."""
    normed = {_norm_col(str(h)) for h in headers if h}
    matched = normed & _OPENCAP_ANGLE_HEADERS
    if len(matched) >= 2:
        return True
    if "time" in normed and bool(
        matched & (_RIGHT_KNEE_COLS | _LEFT_KNEE_COLS | _LUMBAR_COLS | _VALGUS_COLS)
    ):
        return True
    return False


def normalize_opencap_csv(
    path: Path,
    *,
    source: str | None = None,
    observed_at: str | None = None,
) -> list[NormalizedObservation]:
    """Parse an OpenCap joint kinematics CSV file."""
    csv_path = Path(path)
    src_name = source if source is not None else csv_path.name
    obs_ts = observed_at or datetime.now(timezone.utc).isoformat()
    columns: dict[str, list[float]] = {}

    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            for col, raw_v in row.items():
                if col is None or raw_v is None:
                    continue
                text = raw_v.strip()
                if not text:
                    continue
                try:
                    columns.setdefault(col, []).append(float(text))
                except ValueError:
                    continue

    if not columns:
        return []
    return _summarize_joint_angle_columns(
        columns,
        source=src_name,
        observed_at=obs_ts,
        extra_meta={"format": "opencap_csv"},
    )


# ------------------------------------------------------------------
# 3. Pure-Python Stdlib Intel IEEE-754 C3D Binary Parser (.c3d)
# ------------------------------------------------------------------


def parse_c3d_file(path: Path) -> C3DData:
    """Parse an Intel little-endian IEEE-754 C3D binary motion-capture file."""
    raw_bytes = Path(path).read_bytes()
    if len(raw_bytes) < 512:
        raise ValueError(f"Invalid C3D file: fewer than 512 bytes (got {len(raw_bytes)})")

    param_block_start, c3d_key = struct.unpack_from("<BB", raw_bytes, 0)
    if c3d_key != 0x50:
        raise ValueError(f"Not a valid C3D binary (header key byte 0x{c3d_key:02x} != 0x50)")
    if param_block_start < 2:
        raise ValueError(f"Invalid C3D parameter block start {param_block_start} (must be >= 2)")

    (
        n_points,
        analog_per_frame,
        first_frame,
        last_frame,
        _max_interp_gap,
        scale_factor,
        data_start_block,
        _analog_samples_per_frame,
        frame_rate,
    ) = struct.unpack_from("<HHHHHfHHf", raw_bytes, 2)

    if scale_factor == 0.0 or not math.isfinite(scale_factor):
        raise ValueError("Invalid C3D header: scale_factor must be non-zero finite float")

    param_offset = (param_block_start - 1) * 512
    if param_offset + 4 > len(raw_bytes):
        raise ValueError("Truncated C3D parameter section")

    n_param_blocks = raw_bytes[param_offset + 2]
    processor_type = raw_bytes[param_offset + 3]
    if processor_type != 84:
        raise ValueError(
            f"Unsupported C3D processor type {processor_type}; only Intel IEEE-754 (84) is supported."
        )

    param_end = min(len(raw_bytes), param_offset + max(1, n_param_blocks) * 512)
    groups: dict[int, str] = {}
    parsed_labels: list[str] = []
    param_frames: int | None = None
    param_data_start: int | None = None

    pos = param_offset + 4
    while pos + 2 <= param_end:
        name_len, group_id = struct.unpack_from("<bb", raw_bytes, pos)
        if name_len == 0 or group_id == 0:
            break
        abs_len = abs(name_len)
        next_offset_pos = pos + 2 + abs_len
        if next_offset_pos + 2 > param_end:
            break
        name = raw_bytes[pos + 2 : next_offset_pos].decode("ascii", errors="replace").strip().upper()
        next_offset = struct.unpack_from("<h", raw_bytes, next_offset_pos)[0]

        if group_id < 0:
            groups[abs(group_id)] = name
        else:
            p = next_offset_pos + 2
            if p + 2 <= param_end:
                data_type = struct.unpack_from("<b", raw_bytes, p)[0]
                n_dims = raw_bytes[p + 1]
                dims_end = p + 2 + n_dims
                if dims_end <= param_end:
                    dims = list(raw_bytes[p + 2 : dims_end])
                    payload_pos = dims_end
                    group_name = groups.get(group_id, "")
                    if group_name == "POINT" and name == "LABELS" and data_type == -1 and len(dims) == 2:
                        char_len, n_lbls = dims[0], dims[1]
                        if char_len > 0 and payload_pos + char_len * n_lbls <= param_end:
                            parsed_labels = [
                                raw_bytes[
                                    payload_pos + i * char_len : payload_pos + (i + 1) * char_len
                                ]
                                .decode("ascii", errors="replace")
                                .strip("\x00 ")
                                for i in range(n_lbls)
                            ]
                    elif group_name == "POINT" and name == "FRAMES" and data_type == 2:
                        if payload_pos + 2 <= param_end:
                            val = struct.unpack_from("<H", raw_bytes, payload_pos)[0]
                            if val > 0:
                                param_frames = int(val)
                    elif group_name == "POINT" and name == "DATA_START" and data_type == 2:
                        if payload_pos + 2 <= param_end:
                            val = struct.unpack_from("<H", raw_bytes, payload_pos)[0]
                            if val > 0:
                                param_data_start = int(val)

        if next_offset <= 0:
            break
        new_pos = next_offset_pos + next_offset
        if new_pos <= pos:
            break
        pos = new_pos

    effective_data_start = param_data_start if param_data_start is not None else data_start_block
    if effective_data_start < 2:
        raise ValueError(
            f"Invalid C3D data_start_block={effective_data_start} (must be >= 2)"
        )
    data_offset = (effective_data_start - 1) * 512
    n_frames = (
        param_frames
        if param_frames is not None
        else (max(0, last_frame - first_frame + 1) if last_frame >= first_frame else 0)
    )
    if n_frames > 0 and n_points > 0 and data_offset >= len(raw_bytes):
        raise ValueError(
            f"Invalid C3D data_offset={data_offset} exceeds file length {len(raw_bytes)}"
        )

    labels = list(parsed_labels[:n_points])
    while len(labels) < n_points:
        labels.append(f"POINT_{len(labels) + 1}")

    is_float = scale_factor < 0.0
    point_bytes = 16 if is_float else 8
    analog_bytes = analog_per_frame * (4 if is_float else 2)
    markers: dict[str, list[tuple[float, float, float] | None]] = {lbl: [] for lbl in labels}

    cursor = data_offset
    frames_read = 0
    for _ in range(n_frames):
        if cursor + n_points * point_bytes > len(raw_bytes):
            break
        for pt_idx in range(n_points):
            if is_float:
                x, y, z, word4 = struct.unpack_from("<4f", raw_bytes, cursor)
                cursor += 16
                if word4 < 0.0 or not (math.isfinite(x) and math.isfinite(y) and math.isfinite(z)):
                    markers[labels[pt_idx]].append(None)
                else:
                    markers[labels[pt_idx]].append((float(x), float(y), float(z)))
            else:
                ix, iy, iz, word4 = struct.unpack_from("<4h", raw_bytes, cursor)
                cursor += 8
                if word4 < 0:
                    markers[labels[pt_idx]].append(None)
                else:
                    markers[labels[pt_idx]].append(
                        (ix * scale_factor, iy * scale_factor, iz * scale_factor)
                    )
        cursor += analog_bytes
        frames_read += 1

    return C3DData(
        n_points=int(n_points),
        n_frames=frames_read,
        frame_rate_hz=float(frame_rate) if (math.isfinite(frame_rate) and frame_rate > 0) else 100.0,
        scale_factor=float(scale_factor),
        processor_type=int(processor_type),
        labels=tuple(labels),
        markers=markers,
    )


def normalize_c3d_file(
    path: Path,
    *,
    source: str | None = None,
    observed_at: str | None = None,
) -> list[NormalizedObservation]:
    """Parse a binary `.c3d` file and emit canonical MoCap kinematics observations."""
    c3d_path = Path(path)
    src_name = source if source is not None else c3d_path.name
    obs_ts = observed_at or datetime.now(timezone.utc).isoformat()
    c3d = parse_c3d_file(c3d_path)
    return _extract_kinematics_from_markers(
        c3d.markers,
        frame_rate_hz=c3d.frame_rate_hz,
        source=src_name,
        observed_at=obs_ts,
        extra_meta={
            "format": "c3d_ieee754",
            "c3d_n_frames": c3d.n_frames,
            "c3d_n_points": c3d.n_points,
        },
    )


# ------------------------------------------------------------------
# 4. sEMG CSV Parser (Bilateral Symmetry & Radix-2 FFT MDF Fatigue)
# ------------------------------------------------------------------


def _discover_bilateral_pairs(norm_headers: Sequence[str]) -> list[tuple[str, str]]:
    header_set = set(norm_headers)
    pairs: list[tuple[str, str]] = []
    used: set[str] = set()

    for h in norm_headers:
        if h in used:
            continue
        partner: str | None = None
        if h.endswith("_l"):
            cand = h[:-2] + "_r"
            if cand in header_set:
                partner = cand
        elif h.endswith("_left"):
            cand = h[:-5] + "_right"
            if cand in header_set:
                partner = cand
        elif h.startswith("left_"):
            cand = "right_" + h[5:]
            if cand in header_set:
                partner = cand
        elif h.startswith("l_"):
            cand = "r_" + h[2:]
            if cand in header_set:
                partner = cand

        if partner is not None and partner not in used:
            pairs.append((h, partner))
            used.add(h)
            used.add(partner)
    return pairs


def is_semg_csv_headers(headers: Sequence[str]) -> bool:
    """Collision-safe detection for raw waveform or summary sEMG CSV exports."""
    if not headers:
        return False
    normed = [_norm_col(str(h)) for h in headers if h]
    norm_set = set(normed)
    if norm_set & {"measurement_concept_id", "검사항목", "값"}:
        return False
    if any(("emg" in h or "semg" in h) for h in normed):
        return True
    if norm_set & _SEMG_SUMMARY_COLS:
        return True
    # Bilateral muscle/RMS pairs excluding joint angle columns
    non_angle = [h for h in normed if h not in _OPENCAP_ANGLE_HEADERS]
    pairs = _discover_bilateral_pairs(non_angle)
    if pairs and any(
        any(tok in p[0] for tok in ("rms", "vastus", "quad", "hamstring", "glute", "bicep", "muscle", "erector"))
        for p in pairs
    ):
        return True
    return False


def _fft_radix2(samples: list[float]) -> list[complex]:
    """Pure-Python iterative Cooley-Tukey radix-2 FFT (length must be a power of 2)."""
    n = len(samples)
    if n <= 1:
        return [complex(samples[0], 0.0)] if n == 1 else []

    # Bit-reversal permutation
    bits = n.bit_length() - 1
    a: list[complex] = [0j] * n
    for i in range(n):
        rev = int(f"{i:0{bits}b}"[::-1], 2)
        a[rev] = complex(samples[i], 0.0)

    size = 2
    while size <= n:
        half = size // 2
        w_step = cmath.exp(-2j * math.pi / size)
        for start in range(0, n, size):
            w = 1.0 + 0j
            for k in range(half):
                u = a[start + k]
                v = w * a[start + k + half]
                a[start + k] = u + v
                a[start + k + half] = u - v
                w *= w_step
        size *= 2
    return a


def _compute_median_frequency(signal: Sequence[float], sample_rate_hz: float) -> float:
    """Compute single-sided PSD median frequency (Hz) after DC mean removal."""
    n = len(signal)
    if n < 4 or sample_rate_hz <= 0.0:
        return 0.0

    # Choose largest power of 2 in [16, 2048] (zero-pad if 4 <= n < 16)
    if n >= 16:
        m = 1 << (min(n, 2048).bit_length() - 1)
        seg = list(signal[:m])
    else:
        m = 16
        seg = list(signal) + [0.0] * (m - n)

    mean_v = sum(seg) / len(seg)
    centered = [x - mean_v for x in seg]
    if all(abs(x) < 1e-12 for x in centered):
        return 0.0

    spectrum = _fft_radix2(centered)
    half = m // 2
    powers = [(spectrum[k].real ** 2 + spectrum[k].imag ** 2) for k in range(1, half + 1)]
    total_power = sum(powers)
    if total_power <= 1e-18:
        return 0.0

    target = 0.5 * total_power
    cum = 0.0
    df = sample_rate_hz / m
    for idx, pwr in enumerate(powers):
        prev_cum = cum
        cum += pwr
        if cum >= target:
            freq_prev = idx * df
            frac = (target - prev_cum) / max(pwr, 1e-18)
            return freq_prev + frac * df
    return half * df


def _rms(values: Sequence[float]) -> float:
    if not values:
        return 0.0
    return math.sqrt(sum(v * v for v in values) / len(values))


def normalize_semg_csv(
    path: Path,
    *,
    source: str | None = None,
    observed_at: str | None = None,
    sample_rate_hz: float | None = None,
) -> list[NormalizedObservation]:
    """Parse raw waveform or summary sEMG CSV -> `semg_bilateral_symmetry` & `muscle_fatigue`."""
    csv_path = Path(path)
    src_name = source if source is not None else csv_path.name
    obs_ts = observed_at or datetime.now(timezone.utc).isoformat()

    columns: dict[str, list[float]] = {}
    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        raw_headers = reader.fieldnames or []
        norm_map = {h: _norm_col(h) for h in raw_headers if h}
        for row in reader:
            for orig_h, nh in norm_map.items():
                raw_val = (row.get(orig_h) or "").strip()
                if not raw_val:
                    continue
                try:
                    v = float(raw_val)
                    if math.isfinite(v):
                        columns.setdefault(nh, []).append(v)
                except ValueError:
                    continue

    if not columns:
        return []

    observations: list[NormalizedObservation] = []

    # Summary format shortcut
    if "left_rms_uv" in columns and "right_rms_uv" in columns:
        rms_l = sum(columns["left_rms_uv"]) / len(columns["left_rms_uv"])
        rms_r = sum(columns["right_rms_uv"]) / len(columns["right_rms_uv"])
        sym = _clamp(min(rms_l, rms_r) / max(rms_l, rms_r, 1e-9), 0.5, 1.0)
        observations.append(
            NormalizedObservation(
                metric="semg_bilateral_symmetry",
                value=round(sym, 4),
                unit="ratio",
                modality="semg",
                observed_at=obs_ts,
                source=src_name,
                metadata={"adapter": "semg_summary"},
            )
        )
        if "mdf_start_hz" in columns and "mdf_end_hz" in columns:
            mdf_early = sum(columns["mdf_start_hz"]) / len(columns["mdf_start_hz"])
            mdf_late = sum(columns["mdf_end_hz"]) / len(columns["mdf_end_hz"])
            mdf_drop = max(0.0, (mdf_early - mdf_late) / max(mdf_early, 1e-6))
            fatigue = _clamp(0.15 + 1.5 * mdf_drop, 0.05, 0.98)
            observations.append(
                NormalizedObservation(
                    metric="muscle_fatigue",
                    value=round(fatigue, 4),
                    unit="ratio",
                    modality="semg",
                    observed_at=obs_ts,
                    source=src_name,
                    metadata={
                        "adapter": "semg_summary",
                        "mdf_early_hz": round(mdf_early, 2),
                        "mdf_late_hz": round(mdf_late, 2),
                        "mdf_shift_pct": round(mdf_drop * 100.0, 2),
                    },
                )
            )
        return observations

    # Infer sample rate from time column
    time_col = next((k for k in ("time", "time_s", "timestamp_s", "t") if k in columns), None)
    fs = float(sample_rate_hz) if sample_rate_hz is not None else 1000.0
    if sample_rate_hz is None and time_col is not None and len(columns[time_col]) >= 2:
        ts = columns[time_col]
        dts = sorted(ts[i + 1] - ts[i] for i in range(len(ts) - 1) if (ts[i + 1] - ts[i]) > 0)
        if dts:
            median_dt = dts[len(dts) // 2]
            if median_dt > 0:
                fs = 1.0 / median_dt

    signal_cols = [k for k in columns.keys() if k != time_col]
    pairs = _discover_bilateral_pairs(signal_cols)

    # 1. Bilateral RMS symmetry
    if pairs:
        pair_syms: list[float] = []
        for left_c, right_c in pairs:
            rl = _rms(columns[left_c])
            rr = _rms(columns[right_c])
            pair_syms.append(min(rl, rr) / max(rl, rr, 1e-9))
        bilateral_sym = _clamp(sum(pair_syms) / len(pair_syms), 0.5, 1.0)
        observations.append(
            NormalizedObservation(
                metric="semg_bilateral_symmetry",
                value=round(bilateral_sym, 4),
                unit="ratio",
                modality="semg",
                observed_at=obs_ts,
                source=src_name,
                metadata={
                    "adapter": "semg_waveform",
                    "n_pairs": len(pairs),
                    "sample_rate_hz": round(fs, 2),
                },
            )
        )

    # 2. Spectral Median Frequency (MDF) fatigue shift across active channels
    mdf_earlies: list[float] = []
    mdf_lates: list[float] = []
    rms_earlies: list[float] = []
    rms_lates: list[float] = []
    for ch in signal_cols:
        sig = columns[ch]
        if len(sig) < 8:
            continue
        mid = len(sig) // 2
        early, late = sig[:mid], sig[mid:]
        me = _compute_median_frequency(early, fs)
        ml = _compute_median_frequency(late, fs)
        if me > 0.0:
            mdf_earlies.append(me)
            mdf_lates.append(ml)
        re_val = _rms(early)
        rl_val = _rms(late)
        if re_val > 0.0:
            rms_earlies.append(re_val)
            rms_lates.append(rl_val)

    if mdf_earlies:
        avg_mdf_early = sum(mdf_earlies) / len(mdf_earlies)
        avg_mdf_late = sum(mdf_lates) / len(mdf_lates)
        mdf_drop = max(0.0, (avg_mdf_early - avg_mdf_late) / max(avg_mdf_early, 1e-6))
        avg_rms_early = (sum(rms_earlies) / len(rms_earlies)) if rms_earlies else 1.0
        avg_rms_late = (sum(rms_lates) / len(rms_lates)) if rms_lates else 1.0
        rms_rise = max(0.0, (avg_rms_late - avg_rms_early) / max(avg_rms_early, 1e-6))
        fatigue = _clamp(0.15 + 1.5 * mdf_drop + 0.35 * rms_rise, 0.05, 0.98)
        observations.append(
            NormalizedObservation(
                metric="muscle_fatigue",
                value=round(fatigue, 4),
                unit="ratio",
                modality="semg",
                observed_at=obs_ts,
                source=src_name,
                metadata={
                    "adapter": "semg_waveform",
                    "mdf_early_hz": round(avg_mdf_early, 2),
                    "mdf_late_hz": round(avg_mdf_late, 2),
                    "mdf_shift_pct": round(mdf_drop * 100.0, 2),
                    "sample_rate_hz": round(fs, 2),
                },
            )
        )

    return observations
