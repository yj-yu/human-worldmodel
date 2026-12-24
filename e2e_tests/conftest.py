"""Shared E2E fixtures, pure-Python synthetic generators, and opaque-box helpers.

All synthetic clinical, imaging, genomic, motion-capture, and 3D mesh generators
write STRICTLY inside pytest ``tmp_path`` and NEVER inside the repository tree.
No Pillar 1-5 implementation modules are imported at module top-level so pytest
collection always remains isolated and clean.
"""

from __future__ import annotations

import csv
import gzip
import json
import math
import os
import re
import shutil
import socket
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.request
import zlib
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Iterable, Sequence

import pytest

# ---------------------------------------------------------------------------
# Repository Paths & Canonical Constants
# ---------------------------------------------------------------------------

REPO_ROOT = Path(__file__).resolve().parent.parent
HWM_BIN = REPO_ROOT / ".venv" / "bin" / "hwm"
SYNTH_CHECKUP_CSV = REPO_ROOT / "data" / "synthetic" / "snuh_checkup_sample.csv"
SYNTH_MRI_JSON = REPO_ROOT / "data" / "synthetic" / "mri_anatomy_sample.json"

FAKE_OMOP_PERSON_ID_CSV = "9988776655"
FAKE_OMOP_PERSON_ID_JSON = "SNUH-MRN-9988776655"
FAKE_VCF_SAMPLE_ID = "FAKE_SAMPLE_SENTINEL_999"
FAKE_VCF_SEQ_SENTINEL = "ACGTACGTUNIQUEPHISEQ"

CGM_GROUND_TRUTH_MGDL = [90.0, 95.0, 110.0, 145.0, 175.0, 190.0, 160.0, 120.0, 100.0, 65.0]

CANONICAL_BODY_SYSTEMS = (
    "musculoskeletal",
    "cardiovascular",
    "endocrine_metabolic",
    "respiratory",
    "nervous",
    "digestive_hepatic",
    "renal_urinary",
    "immune_hematologic",
    "integumentary",
    "cellular_genomic",
)

CANONICAL_PLUGIN_IDS = (
    "bio.genomics_virtual_cell",
    "bio.imaging_anatomy",
    "bio.neural_brain",
    "bio.musculoskeletal",
    "bio.tissue_fem",
    "bio.cardiovascular",
    "bio.metabolic_hepatic",
    "bio.respiratory_renal",
    "bio.ai_worldmodel_surrogate",
)

CANONICAL_EVOLUTION_SLOTS = (
    "segmentation_3d",
    "biomechanics_surrogate",
    "tissue_fem_surrogate",
    "metabolic_timeseries",
    "brain_connectome_ai",
    "virtual_cell_foundation",
    "unified_world_model",
)

CANONICAL_SCALE_VIEWS = (
    "L1_surface",
    "L2_musculoskeletal",
    "L3_organs_fem",
    "L4_neural",
    "L5_cellular",
)

STUDIO_JS_ASSETS = (
    "hwm_math.js",
    "hwm_gl_pbr.js",
    "hwm_mesh_loaders.js",
    "hwm_anatomy_geom.js",
    "hwm_scenes_5scale.js",
    "hwm_studio_app.js",
)

FORBIDDEN_CDN_PATTERNS = (
    re.compile(
        r"<script\b[^>]*?(?:[\s'\"]|^)src\s*=\s*['\"]?(?:https?:)?//(?!(?:127\.0\.0\.1|localhost)(?::\d+)?(?:/|\?|['\"\s>)]|$))",
        re.IGNORECASE,
    ),
    re.compile(
        r"<link\b[^>]*?(?:[\s'\"]|^)href\s*=\s*['\"]?(?:https?:)?//(?!(?:127\.0\.0\.1|localhost)(?::\d+)?(?:/|\?|['\"\s>)]|$))",
        re.IGNORECASE,
    ),
    re.compile(
        r"<(?:img|iframe|source|video|audio)\b[^>]*?(?:[\s'\"]|^)(?:src|srcset)\s*=\s*['\"]?(?:https?:)?//(?!(?:127\.0\.0\.1|localhost)(?::\d+)?(?:/|\?|['\"\s>)]|$))",
        re.IGNORECASE,
    ),
    re.compile(
        r"@import\s+(?:url\(\s*)?['\"]?(?:https?:)?//(?!(?:127\.0\.0\.1|localhost)(?::\d+)?(?:/|\?|['\"\s>)]|$))",
        re.IGNORECASE,
    ),
    re.compile(
        r"(?<![a-zA-Z0-9_$-])url\(\s*['\"]?(?:https?:)?//(?!(?:127\.0\.0\.1|localhost)(?::\d+)?(?:/|\?|['\"\s>)]|$))[^\s/'\"<>)]",
        re.IGNORECASE,
    ),
    re.compile(r"unpkg\.com", re.IGNORECASE),
    re.compile(r"jsdelivr\.net", re.IGNORECASE),
    re.compile(r"cdnjs\.cloudflare\.com", re.IGNORECASE),
    re.compile(r"fonts\.googleapis\.com", re.IGNORECASE),
    re.compile(r"esm\.sh", re.IGNORECASE),
    re.compile(r"threejs\.org", re.IGNORECASE),
)

FORBIDDEN_GITIGNORE_SUBSTRINGS = ("patient", "phi", "secret")
FORBIDDEN_MEDICAL_EXTENSIONS = (
    ".dcm",
    ".ima",
    ".nii",
    ".nrrd",
    ".mha",
    ".mhd",
    ".vcf",
    ".bam",
    ".cram",
    ".fastq",
    ".fq",
    ".h5ad",
    ".hl7",
    ".hdr",
    ".raw",
    ".img",
)


# ---------------------------------------------------------------------------
# Opaque-Box Value / Payload Helpers
# ---------------------------------------------------------------------------


def get_field(obj: Any, *names: str, default: Any = None) -> Any:
    """Read the first matching key (for dicts) or attribute (for objects/dataclasses)."""
    if isinstance(obj, dict):
        for name in names:
            if name in obj:
                return obj[name]
        return default
    for name in names:
        if hasattr(obj, name):
            return getattr(obj, name)
    return default


def extract_obs_count(payload: dict[str, Any]) -> int:
    """Safely extract observation count from a StudioStatePayload regardless of lineage shape.

    Avoids Python's falsy-``0`` fallthrough (``0 or pay["lineage"].get(...)``)
    which raises ``AttributeError`` when ``observations_count == 0`` and
    ``payload["lineage"]`` is a ``list`` of ingestion records.
    """
    subject = payload.get("subject")
    if isinstance(subject, dict):
        for key in ("observations_count", "observation_count", "total_observations"):
            val = subject.get(key)
            if val is not None and not isinstance(val, bool):
                return int(val)

    lineage = payload.get("lineage")
    if isinstance(lineage, dict):
        for key in ("observations_count", "observation_count", "total_observations"):
            val = lineage.get(key)
            if val is not None and not isinstance(val, bool):
                return int(val)
        entries = lineage.get("sources") or lineage.get("ingested_sources") or lineage.get("entries")
        if isinstance(entries, list):
            return sum(
                int(cnt)
                for item in entries
                if isinstance(item, dict)
                for cnt in (get_field(item, "observations_count", "observations_ingested", "count"),)
                if isinstance(cnt, (int, float)) and not isinstance(cnt, bool)
            )
    elif isinstance(lineage, list):
        return sum(
            int(cnt)
            for item in lineage
            if isinstance(item, dict)
            for cnt in (get_field(item, "observations_count", "observations_ingested", "count"),)
            if isinstance(cnt, (int, float)) and not isinstance(cnt, bool)
        )

    top_val = get_field(payload, "observations_count", "observation_count")
    if top_val is not None and not isinstance(top_val, bool):
        return int(top_val)
    return 0


def assert_alara_non_ionizing_recommendations(recs: Sequence[Any]) -> None:
    """Check recommended modality/measurement/test/name fields for ALARA non-ionizing compliance.

    Avoids false failures when an ALARA-compliant rationale mentions CT/X-ray
    in explanatory prose (e.g., 'Prefer non-ionizing MRI over CT').
    """
    assert len(recs) >= 1, "ALARA compliance check requires at least one measurement recommendation (got empty sequence)"
    ionizing_terms = ("pet-ct", "pet_ct", "x-ray", "xray", "radiograph", "computed tomography")
    for rec in recs:
        if isinstance(rec, str):
            target_text = rec.lower()
        else:
            fields = [
                get_field(rec, "modality"),
                get_field(rec, "recommended_modality"),
                get_field(rec, "measurement"),
                get_field(rec, "test"),
                get_field(rec, "name"),
                get_field(rec, "metric"),
            ]
            non_empty = [str(f).lower() for f in fields if f is not None and str(f).strip()]
            target_text = " ".join(non_empty) if non_empty else json.dumps(rec, default=str).lower()
        for bad in ionizing_terms:
            assert bad not in target_text, (
                f"ALARA violation: recommended ionizing modality {bad!r} in {target_text!r}"
            )
        assert re.search(r"(?<![a-z0-9])ct(?![a-z0-9])", target_text) is None, (
            f"ALARA violation: recommended CT scan in {target_text!r}"
        )


def extract_ci_pair(val: Any) -> tuple[float, float]:
    """Extract a (low, high) float pair from a 2-tuple, list, dict, or UncertaintyBounds."""
    if isinstance(val, (tuple, list)) and len(val) == 2:
        return (float(val[0]), float(val[1]))
    if isinstance(val, dict):
        low = get_field(val, "low", "ci90_low", "ci50_low", "ci95_low", "lower")
        high = get_field(val, "high", "ci90_high", "ci50_high", "ci95_high", "upper")
        if low is not None and high is not None:
            return (float(low), float(high))
    low = get_field(val, "low", "ci90_low", "ci50_low", "ci95_low", "lower")
    high = get_field(val, "high", "ci90_high", "ci50_high", "ci95_high", "upper")
    if low is not None and high is not None:
        return (float(low), float(high))
    raise AssertionError(f"Could not extract (low, high) credible interval from {val!r}")


def assert_all_finite(obj: Any, path: str = "root") -> None:
    """Recursively verify every numeric leaf is finite (not NaN/Inf)."""
    if path == "root":
        assert isinstance(obj, (dict, list, tuple, int, float)) and not isinstance(obj, bool), (
            f"assert_all_finite expected numeric value or non-empty container at {path}, got {type(obj).__name__}"
        )
        if isinstance(obj, (dict, list, tuple)):
            assert len(obj) >= 1, f"assert_all_finite received empty {type(obj).__name__} at {path}"
    if isinstance(obj, bool):
        return
    if isinstance(obj, (int, float)):
        assert math.isfinite(obj), f"Non-finite numeric value at {path}: {obj!r}"
        return
    if isinstance(obj, dict):
        for k, v in obj.items():
            assert_all_finite(v, f"{path}.{k}")
        return
    if isinstance(obj, (list, tuple)):
        for i, item in enumerate(obj):
            assert_all_finite(item, f"{path}[{i}]")


def find_obs_by_keywords(
    observations: Iterable[Any],
    *,
    exact_names: Sequence[str] = (),
    substrings: Sequence[str] = (),
) -> list[Any]:
    """Find NormalizedObservation objects matching exact metric names or substrings."""
    exact_lower = {name.lower() for name in exact_names}
    sub_lower = tuple(s.lower() for s in substrings)
    exact_matches = []
    sub_matches = []
    for obs in observations:
        metric = str(get_field(obs, "metric", "name", default="")).lower()
        if metric in exact_lower:
            exact_matches.append(obs)
        elif any(sub in metric for sub in sub_lower):
            sub_matches.append(obs)
    return exact_matches if exact_matches else sub_matches


def extract_pareto_list(data: dict[str, Any]) -> list[dict[str, Any]]:
    for key in ("pareto_frontier", "pareto_front", "frontier", "solutions", "feasible_solutions"):
        val = data.get(key)
        if isinstance(val, list):
            return val
    raise AssertionError(f"Could not find Pareto frontier list in keys: {sorted(data.keys())}")


def extract_benchmark_entries(data: dict[str, Any]) -> list[dict[str, Any]]:
    for key in ("decisions", "results", "evaluations", "slot_results", "benchmarks", "slots"):
        val = data.get(key)
        if isinstance(val, list):
            return val
        if isinstance(val, dict):
            return [
                {"slot_id": k, **v} if isinstance(v, dict) else {"slot_id": k, "value": v}
                for k, v in val.items()
            ]
    if "slot_id" in data:
        return [data]
    raise AssertionError(f"Could not locate benchmark entries in keys: {sorted(data.keys())}")


def extract_trial_arms(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    arms = data.get("arms") or data.get("arm_results") or data.get("arm_summaries")
    if isinstance(arms, dict):
        return arms
    if isinstance(arms, list):
        out: dict[str, dict[str, Any]] = {}
        for item in arms:
            if isinstance(item, dict):
                name = str(item.get("arm") or item.get("arm_id") or item.get("name") or len(out))
                out[name] = item
        return out
    raise AssertionError(f"Could not locate trial arm results in keys: {sorted(data.keys())}")


def collect_numbers_for_keys(obj: Any, target_keys: set[str]) -> list[float]:
    found: list[float] = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k.lower() in target_keys and isinstance(v, (int, float)) and not isinstance(v, bool):
                found.append(float(v))
            else:
                found.extend(collect_numbers_for_keys(v, target_keys))
    elif isinstance(obj, list):
        for item in obj:
            found.extend(collect_numbers_for_keys(item, target_keys))
    return found


def collect_rate_values(obj: Any, scalar_keys: set[str], dict_keys: set[str]) -> list[float]:
    """Collect numeric rate values from scalar keys or nested rate-dict containers."""
    found: list[float] = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            kl = k.lower()
            if kl in scalar_keys and isinstance(v, (int, float)) and not isinstance(v, bool):
                found.append(float(v))
            elif kl in dict_keys and isinstance(v, dict):
                for sub_v in v.values():
                    if isinstance(sub_v, (int, float)) and not isinstance(sub_v, bool):
                        found.append(float(sub_v))
                    elif isinstance(sub_v, (dict, list)):
                        found.extend(collect_rate_values(sub_v, scalar_keys, dict_keys))
            else:
                found.extend(collect_rate_values(v, scalar_keys, dict_keys))
    elif isinstance(obj, list):
        for item in obj:
            found.extend(collect_rate_values(item, scalar_keys, dict_keys))
    return found


def collect_ci_records(obj: Any) -> list[tuple[float, float | None, float]]:
    """Collect (ci90_low, optional_point, ci90_high) tuples from nested dicts."""
    found: list[tuple[float, float | None, float]] = []
    if isinstance(obj, dict):
        pt = get_field(obj, "mean", "ate", "point_estimate", "median", "value", "estimate")
        pt_val = float(pt) if isinstance(pt, (int, float)) and not isinstance(pt, bool) else None
        matched_here = False
        for lo_key, hi_key in (("ci90_low", "ci90_high"), ("ate_ci90_low", "ate_ci90_high")):
            if lo_key in obj and hi_key in obj:
                lo, hi = obj[lo_key], obj[hi_key]
                if (
                    isinstance(lo, (int, float))
                    and not isinstance(lo, bool)
                    and isinstance(hi, (int, float))
                    and not isinstance(hi, bool)
                ):
                    found.append((float(lo), pt_val, float(hi)))
                    matched_here = True
        if not matched_here:
            for pair_key in ("ate_ci90", "ci90"):
                if pair_key in obj and obj[pair_key] is not None:
                    try:
                        lo, hi = extract_ci_pair(obj[pair_key])
                    except (AssertionError, TypeError, ValueError):
                        continue
                    found.append((lo, pt_val, hi))
        for k, v in obj.items():
            if k in ("ate_ci90", "ci90"):
                continue
            found.extend(collect_ci_records(v))
    elif isinstance(obj, list):
        for item in obj:
            found.extend(collect_ci_records(item))
    return found


def extract_solution_safety_value(sol: dict[str, Any], *candidate_keys: str) -> Any:
    """Search safety/constraints/metrics/outcomes sub-dicts and top-level solution for first present key."""
    containers: list[Any] = []
    for subkey in ("safety_metrics", "safety", "constraints", "metrics", "outcomes", "objectives"):
        sub = sol.get(subkey)
        if isinstance(sub, dict):
            containers.append(sub)
    containers.append(sol)
    for container in containers:
        for key in candidate_keys:
            if key in container and container[key] is not None:
                return container[key]
    return None


def extract_solution_safety_metric(sol: dict[str, Any], *candidate_keys: str) -> float | None:
    """Return numeric safety metric from a Pareto solution across all standard sub-containers."""
    val = extract_solution_safety_value(sol, *candidate_keys)
    if isinstance(val, (int, float)) and not isinstance(val, bool):
        return float(val)
    return None


def assert_zero_cdn_html(html_text: str) -> None:
    """Enforce strict Zero-CDN self-contained HTML policy."""
    assert isinstance(html_text, str) and html_text.strip(), (
        "Zero-CDN check requires non-empty HTML/asset text"
    )
    for pat in FORBIDDEN_CDN_PATTERNS:
        match = pat.search(html_text)
        assert match is None, (
            f"Zero-CDN violation: found forbidden external reference {match.group(0)!r}"
        )


def assert_hybrid_embeds_3d_canvas(html_text: str) -> None:
    """Assert hybrid dashboard embeds a 3D WebGL2 canvas directly or via XSS-safe bootstrap iframe config."""
    lower = html_text.lower()
    if "<canvas" in lower:
        return

    assert "<iframe" in lower, (
        "Hybrid dashboard without direct <canvas must provide an <iframe> mount for embedded 3D Studio"
    )
    bootstrap_match = re.search(
        r"<script\b[^>]*\bdata-hwm-bootstrap\s*=\s*['\"]1['\"][^>]*>(.*?)</script>",
        html_text,
        flags=re.IGNORECASE | re.DOTALL,
    )
    assert bootstrap_match is not None, (
        'Hybrid dashboard missing <script data-hwm-bootstrap="1"> bootstrap block'
    )
    bootstrap_body = bootstrap_match.group(1)
    assign_match = re.search(r"window\.__HWM_STUDIO_CONFIG__\s*=(?!=)\s*", bootstrap_body)
    assert assign_match is not None, (
        "Hybrid dashboard bootstrap block missing window.__HWM_STUDIO_CONFIG__ assignment"
    )
    config, _ = json.JSONDecoder().raw_decode(bootstrap_body, assign_match.end())
    assert isinstance(config, dict), "window.__HWM_STUDIO_CONFIG__ must decode to a JSON object"
    assert config.get("hasStudio3d") is True, (
        f"Hybrid dashboard window.__HWM_STUDIO_CONFIG__.hasStudio3d must be True, got {config.get('hasStudio3d')!r}"
    )
    studio_html = config.get("studio3dHtml")
    assert isinstance(studio_html, str) and studio_html.strip(), (
        "Hybrid dashboard window.__HWM_STUDIO_CONFIG__.studio3dHtml must be a non-empty string"
    )
    studio_lower = studio_html.lower()
    assert "<canvas" in studio_lower, "Embedded hybrid studio3dHtml missing <canvas element"
    assert "webgl2" in studio_lower, "Embedded hybrid studio3dHtml missing WebGL2 context"
    assert "#version 300 es" in studio_html, "Embedded hybrid studio3dHtml missing GLSL ES 3.00 shaders"


_EXPECTED_EMBEDDED_PAYLOAD_KEYS = ("schema_version", "scale_views", "world_state", "subject")
_JSON_PARSE_PREFIX_RE = re.compile(r"JSON\.parse\s*\(\s*")


def _has_expected_payload_keys(obj: Any) -> bool:
    """Return True if decoded JSON object contains canonical Studio/dashboard payload keys."""
    return isinstance(obj, dict) and any(k in obj for k in _EXPECTED_EMBEDDED_PAYLOAD_KEYS)


def _decode_js_single_quoted_string(text: str, start: int) -> str | None:
    """Decode a JS single-quoted string literal starting at ``start``."""
    if start >= len(text) or text[start] != "'":
        return None
    out: list[str] = ['"']
    i = start + 1
    n = len(text)
    while i < n:
        ch = text[i]
        if ch == "\\":
            if i + 1 >= n:
                return None
            nxt = text[i + 1]
            if nxt == "'":
                out.append("'")
            else:
                out.append("\\")
                out.append(nxt)
            i += 2
            continue
        if ch == "'":
            out.append('"')
            try:
                val = json.loads("".join(out))
                return val if isinstance(val, str) else None
            except json.JSONDecodeError:
                return None
        if ch == '"':
            out.append('\\"')
        else:
            out.append(ch)
        i += 1
    return None


def extract_embedded_json(html_text: str) -> dict[str, Any]:
    """Extract embedded JSON state payload from standalone dashboard or 3D Studio HTML."""
    fallback_nonempty: dict[str, Any] | None = None

    # Strategy 1: <script ... type="application/json">...</script>
    json_script_matches = re.findall(
        r"<script[^>]*type\s*=\s*['\"]application/json['\"][^>]*>(.*?)</script>",
        html_text,
        flags=re.IGNORECASE | re.DOTALL,
    )
    for raw in json_script_matches:
        candidate = raw.strip()
        if candidate.startswith("{"):
            try:
                parsed = json.loads(candidate)
                if _has_expected_payload_keys(parsed):
                    return parsed
                if isinstance(parsed, dict) and parsed and fallback_nonempty is None:
                    fallback_nonempty = parsed
            except json.JSONDecodeError:
                continue

    # Strategy 2: window.__HWM_INITIAL_STATE__ = {...}; or JSON.parse("..."/'...')
    markers = (
        "window.__HWM_INITIAL_STATE__",
        "window.__HWM_STATE__",
        "window.__HWM_DASHBOARD_DATA__",
        "__HWM_INITIAL_STATE__",
        "const INITIAL_STATE",
        "let INITIAL_STATE",
    )
    decoder = json.JSONDecoder()
    for marker in markers:
        # Match actual assignment '=' (never '==' or '===') across ALL occurrences
        assign_re = re.compile(rf"{re.escape(marker)}\s*=(?!=)\s*")
        for match in assign_re.finditer(html_text):
            rhs_pos = match.end()
            parsed: Any = None
            if html_text.startswith("{", rhs_pos):
                try:
                    parsed, _ = decoder.raw_decode(html_text, rhs_pos)
                except json.JSONDecodeError:
                    continue
            else:
                jp_match = _JSON_PARSE_PREFIX_RE.match(html_text, rhs_pos)
                if jp_match is None:
                    continue
                arg_pos = jp_match.end()
                inner_str: str | None = None
                if html_text.startswith('"', arg_pos):
                    try:
                        val, _ = decoder.raw_decode(html_text, arg_pos)
                        if isinstance(val, str):
                            inner_str = val
                    except json.JSONDecodeError:
                        continue
                elif html_text.startswith("'", arg_pos):
                    inner_str = _decode_js_single_quoted_string(html_text, arg_pos)
                if inner_str is None:
                    continue
                try:
                    parsed = json.loads(inner_str)
                except json.JSONDecodeError:
                    continue

            if _has_expected_payload_keys(parsed):
                return parsed
            if isinstance(parsed, dict) and parsed and fallback_nonempty is None:
                fallback_nonempty = parsed

    if fallback_nonempty is not None:
        return fallback_nonempty

    raise AssertionError(
        "Could not locate embedded StudioStatePayload / dashboard JSON in HTML output."
    )


def assert_zero_sentinel_leaks(
    store_dir: Path,
    sentinels: Sequence[str],
    *,
    extra_texts: Sequence[str] = (),
) -> None:
    """Verify sentinel private strings never appear in persisted JSON, SQLite/WAL, or logs."""
    assert len(sentinels) >= 1 and all(isinstance(s, str) and len(s) > 0 for s in sentinels), (
        f"Zero-PHI sentinel check requires at least one non-empty sentinel string, got {sentinels!r}"
    )
    inspected: list[tuple[str, str]] = []
    json_path = store_dir / "twin_state.json"
    if json_path.exists():
        inspected.append((str(json_path), json_path.read_text(encoding="utf-8", errors="ignore")))
    for db_name in (
        "twin_store.sqlite",
        "twin_store.sqlite-wal",
        "twin_store.sqlite-shm",
        "twin_store.sqlite-journal",
    ):
        db_path = store_dir / db_name
        if db_path.exists():
            inspected.append(
                (str(db_path), db_path.read_bytes().decode("utf-8", errors="ignore"))
            )
    for idx, text in enumerate(extra_texts):
        inspected.append((f"extra_text[{idx}]", str(text)))

    assert len(inspected) >= 1, (
        f"Zero-PHI sentinel check inspected 0 artifacts (no store files found under {store_dir} and no extra_texts)"
    )
    for source_label, content in inspected:
        for sentinel in sentinels:
            assert sentinel not in content, (
                f"Zero-PHI violation: sentinel {sentinel!r} leaked into {source_label}"
            )


def recent_utc_iso(days_ago: int = 0, *, hours_ago: int = 0) -> str:
    """Return a UTC ISO-8601 timestamp in the recent past (always within rolling windows)."""
    ts = (datetime.now(timezone.utc) - timedelta(days=days_ago, hours=hours_ago)).replace(microsecond=0)
    return ts.isoformat().replace("+00:00", "Z")


# ---------------------------------------------------------------------------
# CLI Runner & Calibrated Store Fixtures
# ---------------------------------------------------------------------------


def resolve_hwm_bin() -> str:
    """Locate the installed hwm CLI executable."""
    if HWM_BIN.exists():
        return str(HWM_BIN)
    found = shutil.which("hwm")
    if found:
        return found
    raise FileNotFoundError(f"hwm CLI executable not found at {HWM_BIN} or PATH")


def run_hwm(
    *args: str | Path,
    cwd: Path | None = None,
    timeout: float = 60.0,
    env: dict[str, str] | None = None,
    check: bool = False,
) -> subprocess.CompletedProcess[str]:
    """Execute the public ``hwm`` CLI via subprocess."""
    cmd = [resolve_hwm_bin(), *(str(a) for a in args)]
    merged_env = os.environ.copy()
    merged_env["PYTHONUTF8"] = "1"
    if env:
        merged_env.update(env)
    proc = subprocess.run(
        cmd,
        cwd=str(cwd or REPO_ROOT),
        env=merged_env,
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    if check and proc.returncode != 0:
        raise AssertionError(
            f"hwm command failed (exit={proc.returncode}): {' '.join(cmd)}\n"
            f"--- STDOUT ---\n{proc.stdout}\n--- STDERR ---\n{proc.stderr}"
        )
    return proc


def assert_cli_subcommand_recognized(
    proc: subprocess.CompletedProcess[str],
    *subcommand_tokens: str,
    allow_missing_required: bool = False,
) -> None:
    """Assert the CLI recognized the invoked subcommand and flags (never passes on unimplemented CLI).

    Distinguishes real domain/value validation (including argparse ``choices=`` errors
    on flag values such as ``--mode 4d_vr`` or ``--design invalid_crossover``) from
    missing top-level/nested subcommands (``invalid choice: 'optimize'``,
    ``unrecognized arguments: benchmark``) or unhandled Python tracebacks.
    """
    stderr = proc.stderr or ""
    stderr_lower = stderr.lower()
    assert "Traceback (most recent call last)" not in stderr, (
        f"Unhandled Python traceback for `hwm {' '.join(subcommand_tokens)}`:\n{stderr}"
    )
    assert "unrecognized arguments:" not in stderr_lower, (
        f"CLI did not recognize subcommand or flags for `hwm {' '.join(subcommand_tokens)}`:\n{stderr}"
    )
    if not allow_missing_required:
        assert "the following arguments are required:" not in stderr_lower, (
            f"CLI rejected call due to missing required argument instead of domain rule:\n{stderr}"
        )
    for tok in subcommand_tokens:
        tok_low = tok.lower()
        assert f"invalid choice: '{tok_low}'" not in stderr_lower, (
            f"CLI subcommand {tok!r} is not implemented/registered:\n{stderr}"
        )
        assert f'invalid choice: "{tok_low}"' not in stderr_lower, (
            f"CLI subcommand {tok!r} is not implemented/registered:\n{stderr}"
        )


def assert_cli_domain_rejection(
    proc: subprocess.CompletedProcess[str],
    *subcommand_tokens: str,
    allow_missing_required: bool = False,
    expected_tokens: Sequence[str] = (),
) -> None:
    """Assert a negative CLI test exited non-zero for a real domain/validation reason."""
    assert proc.returncode != 0, (
        f"Expected non-zero exit for `hwm {' '.join(subcommand_tokens)}`, got 0.\n"
        f"--- STDOUT ---\n{proc.stdout}\n--- STDERR ---\n{proc.stderr}"
    )
    assert_cli_subcommand_recognized(
        proc,
        *subcommand_tokens,
        allow_missing_required=allow_missing_required,
    )
    combined = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
    assert len(combined) > 0, (
        f"Expected non-empty diagnostic output on stdout/stderr for `hwm {' '.join(subcommand_tokens)}`"
    )
    if expected_tokens:
        low = combined.lower()
        assert any(tok.lower() in low for tok in expected_tokens), (
            f"Expected one of {expected_tokens!r} in CLI error output for "
            f"`hwm {' '.join(subcommand_tokens)}`:\n{combined}"
        )


@pytest.fixture
def hwm_runner() -> Callable[..., subprocess.CompletedProcess[str]]:
    """Pytest fixture returning the opaque-box CLI runner."""
    return run_hwm


def populate_calibrated_store(store_dir: Path, *, subject: str = "SUBJ-E2E0001") -> Path:
    """Populate an isolated TwinStore with SNUH synthetic checkup CSV + MRI JSON."""
    store_dir.mkdir(parents=True, exist_ok=True)
    run_hwm(
        "ingest",
        "--store",
        store_dir,
        "--subject",
        subject,
        SYNTH_CHECKUP_CSV,
        check=True,
    )
    run_hwm(
        "ingest",
        "--store",
        store_dir,
        "--subject",
        subject,
        SYNTH_MRI_JSON,
        check=True,
    )
    return store_dir


@pytest.fixture
def calibrated_store(tmp_path: Path) -> Path:
    """Fresh isolated TwinStore pre-populated with SNUH checkup CSV + MRI JSON."""
    return populate_calibrated_store(tmp_path / "calibrated_store")


# ---------------------------------------------------------------------------
# Pure-Python Synthetic Multimodal Data Generators (Strictly in tmp_path)
# ---------------------------------------------------------------------------


def write_synthetic_omop_csv(
    path: Path,
    *,
    person_id: str = FAKE_OMOP_PERSON_ID_CSV,
    glucose_value: float = 94.0,
) -> Path:
    """Write a deterministic 11-row SNUH OMOP CDM v5.4 measurement CSV."""
    rows = [
        ("1001", person_id, "3004501", "2026-12-10", "2026-12-10T08:30:00Z", f"{glucose_value}", "8840", "mg/dL", "Glucose [Mass/volume]", "70", "99"),
        ("1002", person_id, "3004410", "2026-12-10", "2026-12-10T08:30:00Z", "5.3", "8554", "%", "Hemoglobin A1c", "4.0", "5.6"),
        ("1003", person_id, "3028288", "2026-12-10", "2026-12-10T08:30:00Z", "92.0", "8840", "mg/dL", "LDL Cholesterol", "0", "130"),
        ("1004", person_id, "3013721", "2026-12-10", "2026-12-10T08:30:00Z", "21.0", "8645", "U/L", "AST", "0", "40"),
        ("1005", person_id, "3006923", "2026-12-10", "2026-12-10T08:30:00Z", "19.0", "8645", "U/L", "ALT", "0", "40"),
        ("1006", person_id, "3049187", "2026-12-10", "2026-12-10T08:30:00Z", "104.0", "9117", "mL/min/1.73m2", "eGFR", "60", "140"),
        ("1007", person_id, "3020460", "2026-12-10", "2026-12-10T08:30:00Z", "0.6", "8751", "mg/L", "hs-CRP", "0", "3.0"),
        ("1008", person_id, "3004249", "2026-12-10", "2026-12-10T08:30:00Z", "118.0", "8876", "mmHg", "Systolic BP", "90", "120"),
        ("1009", person_id, "3012888", "2026-12-10", "2026-12-10T08:30:00Z", "76.0", "8876", "mmHg", "Diastolic BP", "60", "80"),
        ("1010", person_id, "3025315", "2026-12-10", "2026-12-10T08:30:00Z", "74.0", "9529", "kg", "Body weight", "40", "120"),
        ("1011", person_id, "0", "2026-12-10", "2026-12-10T08:30:00Z", "57.0", "8541", "bpm", "resting_heart_rate", "45", "90"),
    ]
    header = [
        "measurement_id",
        "person_id",
        "measurement_concept_id",
        "measurement_date",
        "measurement_datetime",
        "value_as_number",
        "unit_concept_id",
        "unit_source_value",
        "measurement_source_value",
        "range_low",
        "range_high",
    ]
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(header)
        writer.writerows(rows)
    return path


def write_synthetic_omop_json(
    path: Path,
    *,
    person_id: str = FAKE_OMOP_PERSON_ID_JSON,
    glucose_value: float = 94.0,
) -> Path:
    """Write a deterministic OMOP CDM v5.4 JSON measurement payload."""
    measurements = [
        {"measurement_id": 2001, "person_id": person_id, "measurement_concept_id": 3004501, "measurement_date": "2026-12-11", "measurement_datetime": "2026-12-11T08:30:00Z", "value_as_number": glucose_value, "unit_source_value": "mg/dL", "measurement_source_value": "Glucose [Mass/volume]", "range_low": 70.0, "range_high": 99.0},
        {"measurement_id": 2002, "person_id": person_id, "measurement_concept_id": 3004410, "measurement_date": "2026-12-11", "measurement_datetime": "2026-12-11T08:30:00Z", "value_as_number": 5.3, "unit_source_value": "%", "measurement_source_value": "Hemoglobin A1c", "range_low": 4.0, "range_high": 5.6},
        {"measurement_id": 2003, "person_id": person_id, "measurement_concept_id": 3028288, "measurement_date": "2026-12-11", "measurement_datetime": "2026-12-11T08:30:00Z", "value_as_number": 92.0, "unit_source_value": "mg/dL", "measurement_source_value": "LDL Cholesterol", "range_low": 0.0, "range_high": 130.0},
        {"measurement_id": 2004, "person_id": person_id, "measurement_concept_id": 3013721, "measurement_date": "2026-12-11", "measurement_datetime": "2026-12-11T08:30:00Z", "value_as_number": 21.0, "unit_source_value": "U/L", "measurement_source_value": "AST", "range_low": 0.0, "range_high": 40.0},
        {"measurement_id": 2005, "person_id": person_id, "measurement_concept_id": 3006923, "measurement_date": "2026-12-11", "measurement_datetime": "2026-12-11T08:30:00Z", "value_as_number": 19.0, "unit_source_value": "U/L", "measurement_source_value": "ALT", "range_low": 0.0, "range_high": 40.0},
        {"measurement_id": 2006, "person_id": person_id, "measurement_concept_id": 3049187, "measurement_date": "2026-12-11", "measurement_datetime": "2026-12-11T08:30:00Z", "value_as_number": 104.0, "unit_source_value": "mL/min/1.73m2", "measurement_source_value": "eGFR", "range_low": 60.0, "range_high": 140.0},
        {"measurement_id": 2007, "person_id": person_id, "measurement_concept_id": 3020460, "measurement_date": "2026-12-11", "measurement_datetime": "2026-12-11T08:30:00Z", "value_as_number": 0.6, "unit_source_value": "mg/L", "measurement_source_value": "hs-CRP", "range_low": 0.0, "range_high": 3.0},
        {"measurement_id": 2008, "person_id": person_id, "measurement_concept_id": 3004249, "measurement_date": "2026-12-11", "measurement_datetime": "2026-12-11T08:30:00Z", "value_as_number": 118.0, "unit_source_value": "mmHg", "measurement_source_value": "Systolic BP", "range_low": 90.0, "range_high": 120.0},
        {"measurement_id": 2009, "person_id": person_id, "measurement_concept_id": 3012888, "measurement_date": "2026-12-11", "measurement_datetime": "2026-12-11T08:30:00Z", "value_as_number": 76.0, "unit_source_value": "mmHg", "measurement_source_value": "Diastolic BP", "range_low": 60.0, "range_high": 80.0},
        {"measurement_id": 2010, "person_id": person_id, "measurement_concept_id": 3025315, "measurement_date": "2026-12-11", "measurement_datetime": "2026-12-11T08:30:00Z", "value_as_number": 74.0, "unit_source_value": "kg", "measurement_source_value": "Body weight", "range_low": 40.0, "range_high": 120.0},
        {"measurement_id": 2011, "person_id": person_id, "measurement_concept_id": 0, "measurement_date": "2026-12-11", "measurement_datetime": "2026-12-11T08:30:00Z", "value_as_number": 57.0, "unit_source_value": "bpm", "measurement_source_value": "resting_heart_rate", "range_low": 45.0, "range_high": 90.0},
    ]
    payload = {"cdm_version": "5.4", "measurements": measurements}
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return path


def write_synthetic_cgm_mgdl_csv(
    path: Path,
    *,
    values: Sequence[float] | None = None,
    start_iso: str = "2026-12-10T08:00:00Z",
) -> Path:
    """Write a Dexcom Clarity style mg/dL CGM CSV with exact closed-form ground truth."""
    seq = list(CGM_GROUND_TRUTH_MGDL if values is None else values)
    start_dt = datetime.fromisoformat(start_iso.replace("Z", "+00:00"))
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(["Index", "Timestamp (YYYY-MM-DDThh:mm:ss)", "Event Type", "Glucose Value (mg/dL)"])
        for idx, val in enumerate(seq, start=1):
            ts = (start_dt + timedelta(minutes=15 * (idx - 1))).strftime("%Y-%m-%dT%H:%M:%S")
            writer.writerow([idx, ts, "EGV", f"{val:.1f}"])
    return path


def write_synthetic_cgm_mmol_csv(
    path: Path,
    *,
    mgdl_values: Sequence[float] | None = None,
    start_iso: str = "2026-12-10T08:00:00Z",
) -> Path:
    """Write a FreeStyle Libre style mmol/L CGM CSV converted from mg/dL values."""
    seq = list(CGM_GROUND_TRUTH_MGDL if mgdl_values is None else mgdl_values)
    start_dt = datetime.fromisoformat(start_iso.replace("Z", "+00:00"))
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(["Device", "Serial Number", "Device Timestamp", "Record Type", "Historic Glucose mmol/L"])
        for idx, val in enumerate(seq):
            ts = (start_dt + timedelta(minutes=15 * idx)).strftime("%Y-%m-%d %H:%M")
            mmol = round(val / 18.0182, 2)
            writer.writerow(["FreeStyle Libre 3", "SYNTH-CGM-0001", ts, "0", f"{mmol:.2f}"])
    return path


def write_synthetic_wearables_csv(
    path: Path,
    *,
    days: int = 7,
    start_date: str = "2026-12-01",
    sleep_eff_pct: bool = True,
) -> Path:
    """Write a multi-day Garmin / Apple Health style wearables daily summary CSV."""
    base = datetime.fromisoformat(start_date).replace(tzinfo=timezone.utc)
    default_hrv = [62.0, 64.0, 66.0, 68.0, 70.0, 72.0, 74.0]
    default_rhr = [58.0, 57.0, 57.0, 56.0, 56.0, 55.0, 54.0]
    default_eff = [86.0, 88.0, 90.0, 87.0, 89.0, 91.0, 88.0]
    default_vo2 = [46.0, 46.2, 46.4, 46.5, 46.7, 46.9, 47.0]
    default_steps = [8500, 9200, 10100, 9800, 11200, 12000, 9500]
    default_spo2 = [98.0, 98.2, 98.4, 98.1, 98.5, 98.3, 98.2]

    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(["date", "hrv_rmssd", "resting_heart_rate", "sleep_efficiency", "vo2_max", "steps", "spo2_average"])
        for d in range(days):
            day_str = (base + timedelta(days=d)).strftime("%Y-%m-%d")
            idx = d % 7
            eff = default_eff[idx] if sleep_eff_pct else round(default_eff[idx] / 100.0, 2)
            writer.writerow([
                day_str,
                f"{default_hrv[idx]:.1f}",
                f"{default_rhr[idx]:.1f}",
                f"{eff}",
                f"{default_vo2[idx]:.1f}",
                str(default_steps[idx]),
                f"{default_spo2[idx]:.1f}",
            ])
    return path


def write_synthetic_wearables_json(path: Path) -> Path:
    """Write an Oura-style wearables JSON with mixed fractional (0.90) & pct (92.0) efficiency."""
    payload = {
        "source": "oura",
        "data": [
            {
                "day": "2026-12-08",
                "average_hrv": 71.0,
                "lowest_heart_rate": 55.0,
                "efficiency": 0.90,
                "vo2_max": 47.2,
                "steps": 10450,
                "spo2_average": 98.4,
            },
            {
                "day": "2026-12-09",
                "average_hrv": 73.0,
                "lowest_heart_rate": 54.0,
                "efficiency": 92.0,
                "vo2_max": 47.4,
                "steps": 11100,
                "spo2_average": 98.6,
            },
        ],
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return path


def write_synthetic_nifti1(
    path: Path,
    *,
    dims: tuple[int, int, int] = (10, 10, 15),
    pixdim: tuple[float, float, float] = (10.0, 10.0, 10.0),
    nonzero_count: int = 1450,
    label_value: int = 1,
    compress: bool = False,
) -> float:
    """Write a valid 348-byte NIfTI-1 header + extender + uint8 voxels in tmp_path; return volume_ml."""
    nx, ny, nz = dims
    total_voxels = nx * ny * nz
    assert 0 <= nonzero_count <= total_voxels
    hdr = bytearray(348)
    struct.pack_into("<i", hdr, 0, 348)
    struct.pack_into("<8h", hdr, 40, 3, nx, ny, nz, 1, 1, 1, 1)
    struct.pack_into("<h", hdr, 70, 2)  # DT_UINT8
    struct.pack_into("<h", hdr, 72, 8)  # bitpix = 8
    struct.pack_into("<8f", hdr, 76, 1.0, pixdim[0], pixdim[1], pixdim[2], 0.0, 0.0, 0.0, 0.0)
    struct.pack_into("<f", hdr, 108, 352.0)  # vox_offset
    struct.pack_into("<2f", hdr, 112, 1.0, 0.0)  # scl_slope, scl_inter
    struct.pack_into("<B", hdr, 123, 2)  # NIFTI_UNITS_MM
    hdr[344:348] = b"n+1\x00"
    extender = b"\x00\x00\x00\x00"
    voxels = bytes([label_value] * nonzero_count + [0] * (total_voxels - nonzero_count))
    raw = bytes(hdr) + extender + voxels
    path.parent.mkdir(parents=True, exist_ok=True)
    if compress or path.name.endswith(".gz"):
        with gzip.open(path, "wb") as gz:
            gz.write(raw)
    else:
        path.write_bytes(raw)
    voxel_vol_mm3 = pixdim[0] * pixdim[1] * pixdim[2]
    return (nonzero_count * voxel_vol_mm3) / 1000.0


def write_totalsegmentator_stats_json(path: Path) -> Path:
    """Write a TotalSegmentator statistics JSON fixture (liver == 1480.0 mL)."""
    payload = {
        "liver": {"volume": 1480000.0, "intensity_mean": 54.0},
        "skeletal_muscle": {"volume": 33200000.0, "intensity_mean": 48.0},
        "vertebrae_L4": {"volume": 38500.0, "intensity_mean": 210.0},
        "vertebrae_L5": {"volume": 41200.0, "intensity_mean": 215.0},
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return path


def write_synthetic_opencap_mot(path: Path) -> Path:
    """Write an OpenCap .mot joint kinematics file (peak knee flexion=95.0, valgus=4.5)."""
    content = (
        "Coordinates\n"
        "version=1\n"
        "nRows=5\n"
        "nColumns=7\n"
        "inDegrees=yes\n"
        "endheader\n"
        "time\tknee_angle_r\tknee_angle_l\tlumbar_extension\thip_flexion_r\thip_flexion_l\tknee_adduction_r\n"
        "0.00\t5.0\t5.0\t-2.0\t10.0\t10.0\t1.0\n"
        "0.25\t45.0\t44.0\t-10.0\t45.0\t44.0\t2.5\n"
        "0.50\t95.0\t92.0\t-18.0\t88.0\t86.0\t4.5\n"
        "0.75\t48.0\t47.0\t-11.0\t46.0\t45.0\t2.8\n"
        "1.00\t6.0\t6.0\t-2.5\t11.0\t11.0\t1.1\n"
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
    return path


def write_synthetic_opencap_trc(path: Path) -> Path:
    """Write a minimal valid 5-frame OpenCap .trc marker trajectory file."""
    lines = [
        "PathFileType\t4\t(X/Y/Z)\tgait_markers.trc",
        "DataRate\tCameraRate\tNumFrames\tNumMarkers\tUnits\tOrigDataRate\tOrigDataStartFrame\tOrigNumFrames",
        "60.0\t60.0\t5\t6\tmm\t60.0\t1\t5",
        "Frame#\tTime\tR_Hip\t\t\tL_Hip\t\t\tR_Knee\t\t\tL_Knee\t\t\tR_Ankle\t\t\tL_Ankle\t\t",
        "\t\tX1\tY1\tZ1\tX2\tY2\tZ2\tX3\tY3\tZ3\tX4\tY4\tZ4\tX5\tY5\tZ5\tX6\tY6\tZ6",
    ]
    for i in range(1, 6):
        t = (i - 1) / 60.0
        dx = 15.0 * i
        coords = [
            100 + dx, 950, 120,
            100 + dx, 950, -120,
            110 + dx, 520, 115,
            105 + dx, 520, -115,
            100 + dx, 80, 110,
            95 + dx, 80, -110,
        ]
        lines.append(f"{i}\t{t:.4f}\t" + "\t".join(f"{c:.2f}" for c in coords))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path


def write_synthetic_c3d(
    path: Path,
    *,
    n_points: int = 4,
    n_frames: int = 10,
    frame_rate: float = 100.0,
) -> Path:
    """Write a valid little-endian IEEE-754 C3D binary file (processor type 84)."""
    header = bytearray(512)
    header[0] = 2  # parameter section at block 2
    header[1] = 0x50  # C3D magic byte (80)
    struct.pack_into("<H", header, 2, n_points)
    struct.pack_into("<H", header, 4, 0)
    struct.pack_into("<H", header, 6, 1)
    struct.pack_into("<H", header, 8, n_frames)
    struct.pack_into("<H", header, 10, 0)
    struct.pack_into("<f", header, 12, -0.1)  # negative scale => IEEE float32
    struct.pack_into("<H", header, 16, 3)  # data start block
    struct.pack_into("<H", header, 18, 0)
    struct.pack_into("<f", header, 20, frame_rate)

    param_block = bytearray(512)
    param_block[0:4] = bytes([0x01, 0x50, 0x01, 84])  # Intel IEEE processor

    data_buf = bytearray()
    for f in range(n_frames):
        t = f / frame_rate if frame_rate > 0 else 0.0
        for p in range(n_points):
            x = 100.0 * p + 50.0 * math.sin(2.0 * math.pi * t)
            y = 900.0 - 200.0 * (p % 2) + 30.0 * math.cos(2.0 * math.pi * t)
            z = 50.0 * p
            data_buf.extend(struct.pack("<4f", x, y, z, 0.0))
    pad = (-len(data_buf)) % 512
    data_buf.extend(b"\x00" * pad)

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(bytes(header) + bytes(param_block) + bytes(data_buf))
    return path


def write_synthetic_semg_csv(
    path: Path,
    *,
    left_amp: float = 100.0,
    right_amp: float = 90.0,
    n_samples: int = 20,
) -> Path:
    """Write a bilateral quadriceps sEMG CSV with exact RMS ratio = min/max amplitude."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(["time_s", "quad_semg_left", "quad_semg_right"])
        for i in range(n_samples):
            sign = 1.0 if i % 2 == 0 else -1.0
            writer.writerow([f"{i * 0.01:.2f}", f"{sign * left_amp:.2f}", f"{sign * right_amp:.2f}"])
    return path


def write_synthetic_vcf_two_variant(path: Path) -> Path:
    """Write the exact backward-compatible 8-column 2-variant VCF fixture."""
    content = (
        "##fileformat=VCFv4.2\n"
        "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n"
        "chr11\t66560624\trs1815739\tC\tT\t99\tPASS\t.\n"
        "chr10\t112998590\trs7903146\tC\tT\t99\tPASS\t.\n"
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
    return path


def write_synthetic_vcf_pgx_prs(
    path: Path,
    *,
    sample_id: str = FAKE_VCF_SAMPLE_ID,
    seq_sentinel: str = FAKE_VCF_SEQ_SENTINEL,
) -> Path:
    """Write an expanded 10-column PGx & PRS VCF with explicit Zero-PHI sentinels."""
    lines = [
        "##fileformat=VCFv4.2",
        "##FORMAT=<ID=GT,Number=1,Type=String,Description=\"Genotype\">",
        f"#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\t{sample_id}",
        f"chr1\t10001\t.\tA\t{seq_sentinel}\t99\tPASS\tNOTE={seq_sentinel}\tGT\t0/1",
        "chr11\t66560624\trs1815739\tC\tT\t99\tPASS\tGENE=ACTN3\tGT\t1/1",
        "chr10\t112998590\trs7903146\tC\tT\t99\tPASS\tGENE=TCF7L2\tGT\t0/1",
        "chr4\t23815662\trs8192678\tC\tT\t99\tPASS\tGENE=PPARGC1A\tGT\t0/1",
        "chr19\t44908684\trs429358\tT\tC\t99\tPASS\tGENE=APOE\tGT\t0/1",
        "chr16\t53786615\trs9939609\tT\tA\t99\tPASS\tGENE=FTO\tGT\t0/1",
        "chr17\t50200388\trs1800012\tC\tA\t99\tPASS\tGENE=COL1A1\tGT\t0/1",
        "chr7\t22727026\trs1800795\tG\tC\t99\tPASS\tGENE=IL6\tGT\t0/1",
        "chr10\t94781859\trs4244285\tG\tA\t99\tPASS\tGENE=CYP2C19\tGT\t0/1",
        "chr15\t74749576\trs762551\tA\tC\t99\tPASS\tGENE=CYP1A2\tGT\t0/1",
        "chr12\t21178615\trs4149056\tT\tC\t99\tPASS\tGENE=SLCO1B1\tGT\t0/1",
    ]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path


# ---------------------------------------------------------------------------
# Pure-Python Synthetic 3D Mesh Generators (Strictly in tmp_path)
# ---------------------------------------------------------------------------

_TETRA_VERTS = (
    (0.0, 0.0, 0.0),
    (1.0, 0.0, 0.0),
    (0.0, 1.0, 0.0),
    (0.0, 0.0, 1.0),
)
_TETRA_FACES = (
    (0, 2, 1),
    (0, 1, 3),
    (1, 2, 3),
    (2, 0, 3),
)


def _triangle_normal(
    v0: tuple[float, float, float],
    v1: tuple[float, float, float],
    v2: tuple[float, float, float],
) -> tuple[float, float, float]:
    ux, uy, uz = v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]
    vx, vy, vz = v2[0] - v0[0], v2[1] - v0[1], v2[2] - v0[2]
    nx = uy * vz - uz * vy
    ny = uz * vx - ux * vz
    nz = ux * vy - uy * vx
    mag = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
    return (nx / mag, ny / mag, nz / mag)


def write_valid_binary_stl(path: Path) -> Path:
    """Write a valid 4-triangle binary STL tetrahedron (exact length = 284 bytes)."""
    header = b"HWM synthetic unit tetrahedron binary STL".ljust(80, b" ")
    buf = bytearray(header)
    buf.extend(struct.pack("<I", len(_TETRA_FACES)))
    for i0, i1, i2 in _TETRA_FACES:
        v0, v1, v2 = _TETRA_VERTS[i0], _TETRA_VERTS[i1], _TETRA_VERTS[i2]
        n = _triangle_normal(v0, v1, v2)
        buf.extend(struct.pack("<12fH", *n, *v0, *v1, *v2, 0))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(bytes(buf))
    return path


def write_valid_ascii_stl(path: Path) -> Path:
    """Write a valid 4-triangle ASCII STL tetrahedron."""
    lines = ["solid hwm_tetra"]
    for i0, i1, i2 in _TETRA_FACES:
        v0, v1, v2 = _TETRA_VERTS[i0], _TETRA_VERTS[i1], _TETRA_VERTS[i2]
        n = _triangle_normal(v0, v1, v2)
        lines.append(f"  facet normal {n[0]:.6f} {n[1]:.6f} {n[2]:.6f}")
        lines.append("    outer loop")
        lines.append(f"      vertex {v0[0]:.6f} {v0[1]:.6f} {v0[2]:.6f}")
        lines.append(f"      vertex {v1[0]:.6f} {v1[1]:.6f} {v1[2]:.6f}")
        lines.append(f"      vertex {v2[0]:.6f} {v2[1]:.6f} {v2[2]:.6f}")
        lines.append("    endloop")
        lines.append("  endfacet")
    lines.append("endsolid hwm_tetra")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path


def write_valid_obj(path: Path) -> Path:
    """Write a valid Wavefront OBJ with 5 vertices, normals, 2 triangles, and 1 quad."""
    content = (
        "# HWM synthetic OBJ with triangles and quad fan triangulation\n"
        "o hwm_mesh\n"
        "v 0.0 0.0 0.0\n"
        "v 1.0 0.0 0.0\n"
        "v 0.5 1.0 0.0\n"
        "v 1.0 1.0 1.0\n"
        "v 0.0 1.0 1.0\n"
        "vn 0.0 0.0 1.0\n"
        "vn 0.0 1.0 0.0\n"
        "vn 1.0 0.0 0.0\n"
        "f 1//1 2//1 3//1\n"
        "f 2//3 4//3 3//3\n"
        "f 1 2 4 5\n"
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
    return path


def write_valid_glb(path: Path) -> Path:
    """Write a minimal valid uncompressed glTF 2.0 binary (.glb) tetrahedron."""
    pos_bytes = bytearray()
    for v in _TETRA_VERTS:
        pos_bytes.extend(struct.pack("<3f", *v))
    idx_bytes = bytearray()
    for face in _TETRA_FACES:
        idx_bytes.extend(struct.pack("<3H", *face))

    pos_len = len(pos_bytes)
    idx_offset = pos_len
    idx_len = len(idx_bytes)
    bin_payload = bytes(pos_bytes + idx_bytes)
    bin_pad = (-len(bin_payload)) % 4
    bin_chunk = bin_payload + (b"\x00" * bin_pad)

    gltf_doc = {
        "asset": {"version": "2.0", "generator": "hwm-e2e-synthetic"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "synthetic_tetra"}],
        "meshes": [
            {
                "name": "synthetic_tetra",
                "primitives": [{"attributes": {"POSITION": 0}, "indices": 1}],
            }
        ],
        "buffers": [{"byteLength": len(bin_payload)}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": 0, "byteLength": pos_len, "target": 34962},
            {"buffer": 0, "byteOffset": idx_offset, "byteLength": idx_len, "target": 34963},
        ],
        "accessors": [
            {
                "bufferView": 0,
                "componentType": 5126,
                "count": len(_TETRA_VERTS),
                "type": "VEC3",
                "min": [0.0, 0.0, 0.0],
                "max": [1.0, 1.0, 1.0],
            },
            {
                "bufferView": 1,
                "componentType": 5123,
                "count": len(_TETRA_FACES) * 3,
                "type": "SCALAR",
                "min": [0],
                "max": [3],
            },
        ],
    }
    json_raw = json.dumps(gltf_doc, separators=(",", ":")).encode("utf-8")
    json_pad = (-len(json_raw)) % 4
    json_chunk = json_raw + (b" " * json_pad)

    total_length = 12 + 8 + len(json_chunk) + 8 + len(bin_chunk)
    glb = bytearray()
    glb.extend(struct.pack("<3I", 0x46546C67, 2, total_length))  # magic, version, length
    glb.extend(struct.pack("<2I", len(json_chunk), 0x4E4F534A))  # JSON chunk header
    glb.extend(json_chunk)
    glb.extend(struct.pack("<2I", len(bin_chunk), 0x004E4942))  # BIN chunk header
    glb.extend(bin_chunk)

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(bytes(glb))
    return path


def write_corrupted_binary_stl(path: Path) -> Path:
    """Write a corrupted binary STL claiming 500 triangles with only 16 trailing bytes."""
    header = b"Corrupted truncated binary STL".ljust(80, b" ")
    raw = header + struct.pack("<I", 500) + (b"\x00" * 16)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(raw)
    return path


def write_empty_obj(path: Path) -> Path:
    """Write an empty OBJ file with zero vertices and zero faces."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("# empty mesh with zero geometry\n", encoding="utf-8")
    return path


def write_draco_glb(path: Path) -> Path:
    """Write a GLB file declaring required KHR_draco_mesh_compression extension."""
    bin_chunk = b"\x00" * 16
    gltf_doc = {
        "asset": {"version": "2.0"},
        "extensionsUsed": ["KHR_draco_mesh_compression"],
        "extensionsRequired": ["KHR_draco_mesh_compression"],
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [
            {
                "primitives": [
                    {
                        "attributes": {"POSITION": 0},
                        "extensions": {
                            "KHR_draco_mesh_compression": {
                                "bufferView": 0,
                                "attributes": {"POSITION": 0},
                            }
                        },
                    }
                ]
            }
        ],
        "buffers": [{"byteLength": len(bin_chunk)}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(bin_chunk)}],
        "accessors": [{"componentType": 5126, "count": 3, "type": "VEC3"}],
    }
    json_raw = json.dumps(gltf_doc, separators=(",", ":")).encode("utf-8")
    json_chunk = json_raw + (b" " * ((-len(json_raw)) % 4))
    total_length = 12 + 8 + len(json_chunk) + 8 + len(bin_chunk)
    glb = (
        struct.pack("<3I", 0x46546C67, 2, total_length)
        + struct.pack("<2I", len(json_chunk), 0x4E4F534A)
        + json_chunk
        + struct.pack("<2I", len(bin_chunk), 0x004E4942)
        + bin_chunk
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(glb)
    return path


# ---------------------------------------------------------------------------
# Localhost `hwm studio` Server Lifecycle Manager (Stdlib Only)
# ---------------------------------------------------------------------------


def find_free_port(host: str = "127.0.0.1") -> int:
    """Bind an ephemeral TCP port on loopback and return the assigned port number."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind((host, 0))
        return int(sock.getsockname()[1])


@dataclass
class StudioServerHandle:
    """Handle for a running localhost ``hwm studio`` server with stdlib HTTP helpers."""

    process: subprocess.Popen[str]
    host: str
    port: int
    base_url: str
    store_dir: Path
    stdout_path: Path
    stderr_path: Path

    def request(
        self,
        method: str,
        path: str,
        body: bytes | None = None,
        headers: dict[str, str] | None = None,
        timeout: float = 20.0,
    ) -> tuple[int, dict[str, str], bytes]:
        """Perform an HTTP request returning (status, lowercase_headers, raw_body) even on 4xx/5xx."""
        url = f"{self.base_url}{path}" if path.startswith("/") else f"{self.base_url}/{path}"
        req = urllib.request.Request(url, data=body, headers=headers or {}, method=method.upper())
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                resp_headers = {k.lower(): v for k, v in resp.headers.items()}
                return (int(resp.status), resp_headers, resp.read())
        except urllib.error.HTTPError as exc:
            try:
                resp_headers = {k.lower(): v for k, v in exc.headers.items()} if exc.headers else {}
                payload = exc.read() if exc.fp is not None else b""
                return (int(exc.code), resp_headers, payload)
            finally:
                exc.close()

    def get_json(self, path: str, timeout: float = 20.0) -> tuple[int, Any]:
        status, _, raw = self.request("GET", path, timeout=timeout)
        parsed = json.loads(raw.decode("utf-8")) if raw else None
        return (status, parsed)

    def post_json(self, path: str, payload: Any, timeout: float = 35.0) -> tuple[int, Any]:
        raw_req = json.dumps(payload).encode("utf-8")
        status, _, raw_resp = self.request(
            "POST",
            path,
            body=raw_req,
            headers={"Content-Type": "application/json"},
            timeout=timeout,
        )
        parsed = json.loads(raw_resp.decode("utf-8")) if raw_resp else None
        return (status, parsed)

    def read_logs(self) -> tuple[str, str]:
        out = self.stdout_path.read_text(encoding="utf-8", errors="ignore") if self.stdout_path.exists() else ""
        err = self.stderr_path.read_text(encoding="utf-8", errors="ignore") if self.stderr_path.exists() else ""
        return (out, err)

    def stop(self) -> None:
        if self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(timeout=5.0)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=5.0)


@pytest.fixture
def studio_server_factory(tmp_path: Path):
    """Factory starting localhost ``hwm studio`` instances with guaranteed teardown."""
    handles: list[StudioServerHandle] = []
    open_files: list[Any] = []

    def _start(
        store_dir: Path | None = None,
        *,
        host: str | None = "127.0.0.1",
        port: int | None = None,
        extra_args: Sequence[str] = (),
        startup_timeout: float = 15.0,
    ) -> StudioServerHandle:
        target_store = store_dir if store_dir is not None else (tmp_path / f"studio_store_{len(handles)}")
        target_store.mkdir(parents=True, exist_ok=True)
        connect_host = host if host is not None else "127.0.0.1"
        chosen_port = port if port is not None else find_free_port(connect_host)
        stdout_path = tmp_path / f"studio_{chosen_port}.stdout.log"
        stderr_path = tmp_path / f"studio_{chosen_port}.stderr.log"
        out_fh = stdout_path.open("w", encoding="utf-8")
        err_fh = stderr_path.open("w", encoding="utf-8")
        open_files.extend([out_fh, err_fh])

        cmd = [
            resolve_hwm_bin(),
            "studio",
            "--store",
            str(target_store),
            "--port",
            str(chosen_port),
            "--no-browser",
        ]
        if host is not None:
            cmd.extend(["--host", host])
        cmd.extend(str(a) for a in extra_args)
        env = os.environ.copy()
        env["PYTHONUTF8"] = "1"
        proc = subprocess.Popen(
            cmd,
            cwd=str(REPO_ROOT),
            env=env,
            stdout=out_fh,
            stderr=err_fh,
            text=True,
        )
        handle = StudioServerHandle(
            process=proc,
            host=connect_host,
            port=chosen_port,
            base_url=f"http://{connect_host}:{chosen_port}",
            store_dir=target_store,
            stdout_path=stdout_path,
            stderr_path=stderr_path,
        )
        handles.append(handle)

        deadline = time.monotonic() + startup_timeout
        last_err = ""
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                out_txt, err_txt = handle.read_logs()
                raise AssertionError(
                    f"hwm studio exited prematurely (code={proc.returncode}): {' '.join(cmd)}\n"
                    f"--- STDOUT ---\n{out_txt}\n--- STDERR ---\n{err_txt}"
                )
            try:
                status, _, _ = handle.request("GET", "/api/health", timeout=2.0)
                if status == 200:
                    return handle
                last_err = f"HTTP {status}"
            except Exception as exc:  # noqa: BLE001
                last_err = repr(exc)
            time.sleep(0.15)

        out_txt, err_txt = handle.read_logs()
        raise AssertionError(
            f"hwm studio failed to become healthy within {startup_timeout}s ({last_err}).\n"
            f"--- STDOUT ---\n{out_txt}\n--- STDERR ---\n{err_txt}"
        )

    try:
        yield _start
    finally:
        for h in handles:
            h.stop()
        for fh in open_files:
            try:
                fh.close()
            except Exception:  # noqa: BLE001
                pass


# ---------------------------------------------------------------------------
# Optional External Tool Helpers (Node.js & Headless Chrome / Playwright WebGL2)
# ---------------------------------------------------------------------------


def find_node_binary() -> str | None:
    return shutil.which("node")


def run_node(
    args: Sequence[str],
    *,
    cwd: Path | None = None,
    timeout: float = 30.0,
) -> subprocess.CompletedProcess[str]:
    """Run Node.js CLI; skips cleanly ONLY when OS ``node`` binary is unavailable."""
    node_bin = find_node_binary()
    if not node_bin:
        pytest.skip("Node.js binary not installed in runtime environment")
    return subprocess.run(
        [node_bin, *args],
        cwd=str(cwd or REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=timeout,
    )


def find_chrome_binary() -> str | None:
    for candidate in (
        "/usr/bin/google-chrome",
        shutil.which("google-chrome"),
        shutil.which("chromium"),
        shutil.which("chromium-browser"),
    ):
        if candidate and Path(candidate).exists():
            return str(candidate)
    return None


def find_playwright_python() -> str | None:
    """Find a Python interpreter with ``playwright.sync_api`` installed."""
    candidates: list[str] = [sys.executable, "/opt/pyenv/shims/python3"]
    sys_py3 = shutil.which("python3")
    if sys_py3 and sys_py3 not in candidates:
        candidates.append(sys_py3)
    for py_bin in candidates:
        if not py_bin or not Path(py_bin).exists():
            continue
        try:
            res = subprocess.run(
                [py_bin, "-c", "import playwright.sync_api"],
                capture_output=True,
                text=True,
                timeout=10.0,
            )
            if res.returncode == 0:
                return py_bin
        except Exception:  # noqa: BLE001
            continue
    return None


def _analyze_png_diversity(png_bytes: bytes) -> dict[str, int]:
    """Decode PNG header and IDAT byte diversity using pure stdlib zlib."""
    if len(png_bytes) < 33 or png_bytes[:8] != b"\x89PNG\r\n\x1a\n":
        return {"width": 0, "height": 0, "unique_samples": 0, "png_bytes": len(png_bytes)}
    width, height = struct.unpack(">II", png_bytes[16:24])
    idat = bytearray()
    pos = 8
    while pos + 8 <= len(png_bytes):
        chunk_len = struct.unpack(">I", png_bytes[pos : pos + 4])[0]
        chunk_type = png_bytes[pos + 4 : pos + 8]
        chunk_data = png_bytes[pos + 8 : pos + 8 + chunk_len]
        if chunk_type == b"IDAT":
            idat.extend(chunk_data)
        pos += 12 + chunk_len
        if chunk_type == b"IEND":
            break
    raw_pixels = zlib.decompress(bytes(idat)) if idat else b""
    # Sample stride across raw scanlines to detect non-uniform visual rendering
    step = max(1, len(raw_pixels) // 4096)
    triples = {
        raw_pixels[i : i + 3]
        for i in range(0, max(0, len(raw_pixels) - 3), step)
    }
    return {
        "width": width,
        "height": height,
        "unique_samples": len(triples),
        "png_bytes": len(png_bytes),
    }


def inspect_studio_in_browser(
    url: str,
    *,
    switch_scales: bool = True,
    timeout_ms: int = 25000,
) -> dict[str, Any]:
    """Launch headless Chrome via Playwright bridge (SwiftShader WebGL2) and inspect rendering."""
    chrome_bin = find_chrome_binary()
    pw_python = find_playwright_python()
    if not chrome_bin or not pw_python:
        pytest.skip("Headless Chrome or Playwright Python bridge unavailable in runtime")

    driver_code = r"""
import base64, json, sys
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import url2pathname
from playwright.sync_api import Error as BrowserError, sync_playwright

url = sys.argv[1]
chrome_bin = sys.argv[2]
switch_scales = sys.argv[3] == "1"
timeout_ms = int(sys.argv[4])

console_errors = []
page_errors = []
external_requests = []

def is_allowed_url(req_url: str) -> bool:
    for prefix in ("http://127.0.0.1", "http://localhost", "file://", "data:", "blob:", "about:"):
        if req_url.startswith(prefix):
            return True
    return False

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=chrome_bin,
        headless=True,
        args=[
            "--no-sandbox",
            "--enable-webgl",
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
        ],
    )
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
    page.on("pageerror", lambda err: page_errors.append(str(err)))
    page.on("request", lambda req: external_requests.append(req.url) if not is_allowed_url(req.url) else None)

    # Check the ordinary file navigation wherever supported. For a managed
    # browser blocking local navigation use the same standalone document
    # harness as the dashboard tests. Never fall back on a live server error,
    # missing export, script error or timeout.
    origin = urlsplit(url)
    delivery = origin.scheme
    if origin.scheme == "file" and not (origin.netloc or origin.query or origin.fragment):
        with page.expect_event("load", timeout=timeout_ms):
            try:
                page.goto(url, wait_until="load", timeout=timeout_ms)
            except BrowserError as error:
                if "net::ERR_BLOCKED_BY_ADMINISTRATOR" not in str(error):
                    raise
                delivery = "inline-export"
        if delivery == "inline-export":
            html = Path(url2pathname(origin.path)).read_text(encoding="utf-8")
            page.goto("about:blank", wait_until="load", timeout=timeout_ms)
            page.context.set_offline(True)
            page.set_content(html, wait_until="load", timeout=timeout_ms)
    else:
        page.goto(url, wait_until="domcontentloaded", timeout=timeout_ms)
    page.wait_for_function("window.__HWM_STUDIO_API__?.world?.diagnostics()?.frames > 0", timeout=timeout_ms)
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")

    canvas_info = page.evaluate('''
        () => {
            const c = document.querySelector("#w-surface canvas");
            if (!c) return {found: false, width: 0, height: 0, webgl2_probe: false};
            const rect = c.getBoundingClientRect();
            const probe = document.createElement("canvas").getContext("webgl2");
            return {
                found: true,
                width: Math.round(rect.width),
                height: Math.round(rect.height),
                attr_width: c.width,
                attr_height: c.height,
                webgl2_probe: Boolean(probe),
                title: document.title || "",
            };
        }
    ''')

    screenshot_b64 = base64.b64encode(page.screenshot(type="png")).decode("ascii")

    scales_clicked = 0
    if switch_scales:
        # Test the default body view above and the five-scale Studio it links to.
        page.evaluate("location.hash = 'overview'")
        page.wait_for_selector('#hwm-gl-canvas:visible', timeout=timeout_ms)
        for level in range(1, 6):
            page.click(f'button[data-scale="{level}"]', timeout=timeout_ms)
            page.wait_for_function(
                "scale => window.__HWM_STUDIO_API__.getActiveScale() === scale",
                arg=level, timeout=timeout_ms,
            )
            scales_clicked += 1

    browser.close()

print(json.dumps({
    "delivery": delivery,
    "console_errors": console_errors,
    "page_errors": page_errors,
    "external_requests": external_requests,
    "canvas": canvas_info,
    "scales_clicked": scales_clicked,
    "screenshot_b64": screenshot_b64,
}))
"""
    proc = subprocess.run(
        [pw_python, "-c", driver_code, url, chrome_bin, "1" if switch_scales else "0", str(timeout_ms)],
        capture_output=True,
        text=True,
        timeout=max(60.0, (timeout_ms / 1000.0) * (7 if switch_scales else 2)),
    )
    if proc.returncode != 0:
        raise AssertionError(
            f"Headless Chrome Playwright inspection failed (exit={proc.returncode}):\n"
            f"--- STDOUT ---\n{proc.stdout}\n--- STDERR ---\n{proc.stderr}"
        )
    data = json.loads(proc.stdout.strip().splitlines()[-1])
    import base64

    png_bytes = base64.b64decode(data.pop("screenshot_b64"))
    data["screenshot_stats"] = _analyze_png_diversity(png_bytes)
    return data
