"""Local-only loopback ThreadingHTTPServer and JSON REST API for 5-Scale 3D Studio."""

from __future__ import annotations

import csv
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import math
from pathlib import Path
import socket
import tempfile
import threading
from typing import Any
from urllib.parse import parse_qs, unquote, urlsplit
import webbrowser

from human_worldmodel import __version__
from human_worldmodel.core.state import Intervention, WorldState
from human_worldmodel.evolution.optimizer import CounterfactualParetoOptimizer, SafetyConstraints
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.studio3d.atlas import (
    ATLAS_ATTRIBUTION_SUMMARY,
    ATLAS_DATASET_ID,
    ATLAS_LICENSE,
    ATLAS_VERSION,
    EXPECTED_CHUNK_COUNT,
    MAX_MANIFEST_BYTES,
    inspect_atlas_status,
    resolve_atlas_dir,
    validate_chunk_index,
)
from human_worldmodel.studio3d.bundle import (
    LIVE_SCRIPT_PACKS,
    STUDIO_ASSET_FILES,
    build_studio_html,
    read_studio_asset_bytes,
)
from human_worldmodel.studio3d.payload import (
    STUDIO_PAYLOAD_SCHEMA_VERSION,
    _serialize_trajectory,
    _store_has_data,
    _world_state_from_dict,
    build_studio_payload,
    dumps_strict_json,
    safe_basename,
)
from human_worldmodel.twin.normalizer import UniversalDataNormalizer
from human_worldmodel.twin.store import TwinStore
from human_worldmodel.twin.updater import TwinUpdater

LOOPBACK_HOSTS: frozenset[str] = frozenset({"127.0.0.1", "localhost", "::1"})
MAX_REQUEST_BODY_BYTES: int = 2 * 1024 * 1024  # 2 MiB hard cap

ASSET_MIME_TYPES: dict[str, str] = {
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
}

_INTERVENTION_BOUNDS: dict[str, tuple[float, float]] = {
    "exercise_minutes": (0.0, 1440.0),
    "exercise_intensity": (0.0, 2.0),
    "resistance_load_bw": (0.0, 10.0),
    "sleep_hours": (0.0, 24.0),
    "carbohydrate_grams": (0.0, 2000.0),
    "protein_grams": (0.0, 500.0),
    "stress_index": (0.0, 1.0),
}

_ATLAS_CHUNK_PREFIX = "/api/atlas/chunk/"

_ATLAS_UNAVAILABLE_MANIFEST: dict[str, Any] = {
    "available": False,
    "reason": "atlas_not_downloaded",
    "install_command": "hwm atlas fetch",
    "fallback": "procedural_41_node",
}

_KNOWN_GET_ROUTES: frozenset[str] = frozenset(
    {
        "/",
        "/index.html",
        "/favicon.ico",
        "/api/health",
        "/api/state",
        "/api/snapshot",
        "/api/export/html",
        "/api/atlas/status",
        "/api/atlas/manifest",
    }
)
_KNOWN_POST_ROUTES: frozenset[str] = frozenset(
    {"/api/simulate", "/api/assimilate", "/api/optimize"}
)


class _HTTPError(Exception):
    def __init__(self, status: int, code: str, message: str, *, allow: str | None = None) -> None:
        super().__init__(message)
        self.status = int(status)
        self.code = str(code)
        self.message = str(message)
        self.allow = allow


def validate_loopback_host(host: str, *, allow_non_loopback: bool = False) -> str:
    """Enforce Zero-PHI local-only loopback binding unless explicitly overridden."""
    if not isinstance(host, str) or not host.strip():
        raise ValueError("Host must be a non-empty string.")
    cleaned = host.strip().lower()
    if cleaned.startswith("[") and cleaned.endswith("]"):
        cleaned = cleaned[1:-1].strip()
    if cleaned in LOOPBACK_HOSTS:
        return cleaned
    if allow_non_loopback:
        return cleaned
    raise ValueError(
        f"Refusing to bind 3D Studio server to non-loopback host {host!r} "
        "(Zero-PHI local-only policy; allowed: 127.0.0.1, localhost, ::1)."
    )


def _validate_port(port: int) -> int:
    if isinstance(port, bool) or not isinstance(port, int) or port < 0 or port > 65535:
        raise ValueError(f"Port must be an integer in [0, 65535], got {port!r}")
    return int(port)


def _reject_non_finite(token: str) -> Any:
    raise ValueError(f"Non-finite JSON constant not permitted: {token}")


def _read_json_body(handler: BaseHTTPRequestHandler, *, allow_empty: bool = False) -> dict[str, Any]:
    if handler.headers.get_all("Transfer-Encoding"):
        handler.close_connection = True
        raise _HTTPError(
            400,
            "unsupported_transfer_encoding",
            "Transfer-Encoding is not supported; send a fixed Content-Length JSON body.",
        )
    cl_headers = handler.headers.get_all("Content-Length") or []
    if len(cl_headers) > 1:
        handler.close_connection = True
        raise _HTTPError(
            400,
            "invalid_content_length",
            "Multiple Content-Length headers are not permitted.",
        )
    raw_len = cl_headers[0] if cl_headers else None
    if raw_len is None:
        if allow_empty:
            return {}
        raise _HTTPError(400, "missing_body", "JSON request body is required.")
    raw_len_s = raw_len.strip()
    if not raw_len_s or not raw_len_s.isascii() or not raw_len_s.isdigit():
        handler.close_connection = True
        raise _HTTPError(400, "invalid_content_length", "Content-Length header must be a non-negative integer.")
    length = int(raw_len_s)
    if length < 0:
        handler.close_connection = True
        raise _HTTPError(400, "invalid_content_length", "Content-Length header must be non-negative.")
    if length > MAX_REQUEST_BODY_BYTES:
        handler.close_connection = True
        raise _HTTPError(
            413,
            "payload_too_large",
            f"Request body exceeds maximum allowed size of {MAX_REQUEST_BODY_BYTES} bytes.",
        )
    if length == 0:
        if allow_empty:
            return {}
        raise _HTTPError(400, "empty_body", "JSON request body must not be empty.")

    raw_bytes = handler.rfile.read(length)
    try:
        text = raw_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise _HTTPError(400, "invalid_utf8", "Request body must be valid UTF-8.") from exc

    try:
        parsed = json.loads(text, parse_constant=_reject_non_finite)
    except (ValueError, json.JSONDecodeError) as exc:
        raise _HTTPError(400, "invalid_json", f"Malformed or non-finite JSON body: {exc}") from exc

    if not isinstance(parsed, dict):
        raise _HTTPError(400, "invalid_json_type", "JSON request body must be a JSON object.")
    return parsed


def _parse_int_field(
    val: Any,
    name: str,
    *,
    lo: int,
    hi: int,
    default: int,
) -> int:
    if val is None:
        return default
    if isinstance(val, bool) or not isinstance(val, int):
        raise _HTTPError(400, f"invalid_{name}", f"Field '{name}' must be an integer in [{lo}, {hi}].")
    if val < lo or val > hi:
        raise _HTTPError(400, f"invalid_{name}", f"Field '{name}' must be in [{lo}, {hi}], got {val}.")
    return int(val)


def _parse_float_field(
    val: Any,
    name: str,
    *,
    lo: float,
    hi: float,
    default: float,
) -> float:
    if val is None:
        return default
    if isinstance(val, bool) or not isinstance(val, (int, float)) or not math.isfinite(float(val)):
        raise _HTTPError(400, f"invalid_{name}", f"Field '{name}' must be a finite number in [{lo}, {hi}].")
    fval = float(val)
    if fval < lo or fval > hi:
        raise _HTTPError(400, f"invalid_{name}", f"Field '{name}' must be in [{lo}, {hi}], got {fval}.")
    return fval


def _parse_intervention_dict(raw: dict[str, Any]) -> Intervention:
    if not isinstance(raw, dict):
        raise _HTTPError(400, "invalid_intervention", "intervention must be a JSON object.")
    allowed_keys = set(_INTERVENTION_BOUNDS) | {"metadata"}
    unknown = sorted(set(raw) - allowed_keys)
    if unknown:
        raise _HTTPError(400, "invalid_intervention", f"Unknown intervention field(s): {unknown}")

    defaults = Intervention()
    kwargs: dict[str, Any] = {}
    for key, (lo, hi) in _INTERVENTION_BOUNDS.items():
        if key in raw:
            val = raw[key]
            if isinstance(val, bool) or not isinstance(val, (int, float)) or not math.isfinite(float(val)):
                raise _HTTPError(
                    400,
                    "invalid_intervention",
                    f"intervention.{key} must be a finite number (not bool/NaN/Inf).",
                )
            fval = float(val)
            if fval < lo or fval > hi:
                raise _HTTPError(
                    400,
                    "invalid_intervention",
                    f"intervention.{key} must be within [{lo}, {hi}], got {fval}.",
                )
            kwargs[key] = fval
        else:
            kwargs[key] = getattr(defaults, key)

    meta = raw.get("metadata", {})
    if meta is not None and not isinstance(meta, dict):
        raise _HTTPError(400, "invalid_intervention", "intervention.metadata must be a JSON object.")
    kwargs["metadata"] = dict(meta or {})
    return Intervention(**kwargs)


def _resolve_asset_filename(raw_path: str) -> str:
    """Strict raw + unquoted path traversal guard and allowlist check for /assets/<filename>."""
    raw_lower = raw_path.lower()
    unquoted = unquote(raw_path)
    if (
        ".." in raw_path
        or ".." in unquoted
        or "\\" in raw_path
        or "\\" in unquoted
        or "\x00" in raw_path
        or "\x00" in unquoted
        or "%2e" in raw_lower
        or "%2f" in raw_lower
        or "%5c" in raw_lower
    ):
        raise _HTTPError(403, "forbidden_asset_path", "Path traversal is forbidden.")

    prefix = "/assets/"
    if not raw_path.startswith(prefix) or not unquoted.startswith(prefix):
        raise _HTTPError(403, "forbidden_asset_path", "Invalid asset prefix.")

    raw_rem = raw_path[len(prefix) :]
    unq_rem = unquoted[len(prefix) :]
    if not raw_rem or "/" in raw_rem or "/" in unq_rem or raw_rem != unq_rem:
        raise _HTTPError(403, "forbidden_asset_path", "Nested or encoded asset paths are forbidden.")

    if raw_rem not in STUDIO_ASSET_FILES and raw_rem not in LIVE_SCRIPT_PACKS:
        raise _HTTPError(404, "asset_not_found", f"Unknown studio asset: {raw_rem!r}")
    return raw_rem


def _is_confined_to_dir(candidate: Path, root_resolved: Path) -> Path | None:
    """Resolve candidate and verify it stays strictly within root_resolved; return None on symlink/escape/loop."""
    try:
        if candidate.is_symlink():
            return None
        resolved = candidate.resolve()
        resolved.relative_to(root_resolved)
    except (ValueError, OSError, RuntimeError):
        return None
    if resolved == root_resolved:
        return None
    return resolved


def _load_valid_atlas_manifest(atlas_dir: Path | None) -> dict[str, Any] | None:
    """Load and validate local atlas.json and confirm all declared chunks exist within atlas_dir."""
    try:
        root = resolve_atlas_dir(atlas_dir)
        if not root.exists() or not root.is_dir():
            return None
        root_resolved = root.resolve()
    except (ValueError, OSError, RuntimeError):
        return None

    manifest_resolved = _is_confined_to_dir(root / "atlas.json", root_resolved)
    if manifest_resolved is None or not manifest_resolved.is_file():
        return None

    try:
        if manifest_resolved.stat().st_size > MAX_MANIFEST_BYTES:
            return None
        raw_text = manifest_resolved.read_text(encoding="utf-8")
        parsed = json.loads(raw_text, parse_constant=_reject_non_finite)
    except (OSError, UnicodeDecodeError, ValueError, RuntimeError, json.JSONDecodeError):
        return None

    if not isinstance(parsed, dict):
        return None
    parts = parsed.get("parts")
    chunks = parsed.get("chunks")
    concepts = parsed.get("concepts")
    if (
        not isinstance(parts, list)
        or not parts
        or not isinstance(chunks, list)
        or not chunks
        or not isinstance(concepts, list)
        or not concepts
    ):
        return None

    for idx in range(len(chunks)):
        chunk_resolved = _is_confined_to_dir(root / f"body-{idx}.bin.gz", root_resolved)
        if chunk_resolved is None or not chunk_resolved.is_file():
            return None

    out = dict(parsed)
    out["available"] = True
    return out


def _resolve_manifest_max_chunks(root: Path) -> int:
    """Return declared chunk count from a valid confined atlas.json, else EXPECTED_CHUNK_COUNT."""
    try:
        if not root.exists() or not root.is_dir():
            return EXPECTED_CHUNK_COUNT
        root_resolved = root.resolve()
    except (ValueError, OSError, RuntimeError):
        return EXPECTED_CHUNK_COUNT
    manifest_resolved = _is_confined_to_dir(root / "atlas.json", root_resolved)
    if manifest_resolved is None or not manifest_resolved.is_file():
        return EXPECTED_CHUNK_COUNT
    try:
        if manifest_resolved.stat().st_size > MAX_MANIFEST_BYTES:
            return EXPECTED_CHUNK_COUNT
        parsed = json.loads(manifest_resolved.read_text(encoding="utf-8"), parse_constant=_reject_non_finite)
    except (OSError, UnicodeDecodeError, ValueError, RuntimeError, json.JSONDecodeError):
        return EXPECTED_CHUNK_COUNT
    if isinstance(parsed, dict) and isinstance(parsed.get("chunks"), list) and len(parsed["chunks"]) > 0:
        return len(parsed["chunks"])
    return EXPECTED_CHUNK_COUNT


def _resolve_atlas_chunk_path(raw_path: str, atlas_dir: Path | None) -> Path:
    """Strict raw+unquoted traversal guard, index validation, and symlink confinement for /api/atlas/chunk/<n>."""
    raw_lower = raw_path.lower()
    unquoted = unquote(raw_path)
    if (
        ".." in raw_path
        or ".." in unquoted
        or "\\" in raw_path
        or "\\" in unquoted
        or "\x00" in raw_path
        or "\x00" in unquoted
        or "%2e" in raw_lower
        or "%2f" in raw_lower
        or "%5c" in raw_lower
        or "%00" in raw_lower
    ):
        raise _HTTPError(403, "forbidden_atlas_path", "Path traversal is forbidden.")

    if not raw_path.startswith(_ATLAS_CHUNK_PREFIX) or not unquoted.startswith(_ATLAS_CHUNK_PREFIX):
        raise _HTTPError(403, "forbidden_atlas_path", "Invalid atlas chunk prefix.")

    raw_rem = raw_path[len(_ATLAS_CHUNK_PREFIX) :]
    unq_rem = unquoted[len(_ATLAS_CHUNK_PREFIX) :]
    if "/" in raw_rem or "/" in unq_rem:
        raise _HTTPError(403, "forbidden_atlas_path", "Nested atlas chunk paths are forbidden.")
    if raw_rem != unq_rem:
        raise _HTTPError(403, "forbidden_atlas_path", "Encoded atlas chunk paths are forbidden.")
    if not raw_rem:
        raise _HTTPError(400, "invalid_chunk_index", "Atlas chunk index is required.")

    try:
        root = resolve_atlas_dir(atlas_dir)
    except (ValueError, OSError, RuntimeError) as exc:
        raise _HTTPError(403, "forbidden_atlas_path", "Atlas directory could not be resolved safely.") from exc

    max_chunks = _resolve_manifest_max_chunks(root)
    try:
        chunk_idx = validate_chunk_index(raw_rem, max_chunks=max_chunks)
    except ValueError as exc:
        raise _HTTPError(400, "invalid_chunk_index", str(exc)) from exc

    try:
        root_resolved = root.resolve()
        candidate = root / f"body-{chunk_idx}.bin.gz"
        if candidate.is_symlink():
            raise _HTTPError(
                403,
                "forbidden_atlas_path",
                "Symlinked atlas chunk paths are forbidden.",
            )
        candidate_resolved = candidate.resolve()
    except _HTTPError:
        raise
    except (ValueError, OSError, RuntimeError) as exc:
        raise _HTTPError(403, "forbidden_atlas_path", "Atlas chunk path could not be resolved safely.") from exc

    try:
        candidate_resolved.relative_to(root_resolved)
    except ValueError as exc:
        raise _HTTPError(
            403,
            "forbidden_atlas_path",
            "Atlas chunk symlink escapes configured atlas directory.",
        ) from exc

    if candidate_resolved == root_resolved or not candidate_resolved.exists() or not candidate_resolved.is_file():
        raise _HTTPError(404, "atlas_chunk_not_found", f"Atlas chunk {chunk_idx} is not downloaded locally.")

    return candidate_resolved


def _parse_query_days_optimize(query_str: str, default_days: int) -> tuple[int, bool]:
    qs = parse_qs(query_str, keep_blank_values=False)
    days = default_days
    if "days" in qs:
        raw_d = qs["days"][0]
        try:
            d_val = int(raw_d)
        except ValueError as exc:
            raise _HTTPError(400, "invalid_days", "Query parameter 'days' must be an integer in [1, 90].") from exc
        if d_val < 1 or d_val > 90:
            raise _HTTPError(400, "invalid_days", "Query parameter 'days' must be in [1, 90].")
        days = d_val

    optimize = False
    if "optimize" in qs:
        raw_o = qs["optimize"][0].strip().lower()
        if raw_o in ("1", "true", "yes"):
            optimize = True
        elif raw_o in ("0", "false", "no"):
            optimize = False
        else:
            raise _HTTPError(400, "invalid_optimize", "Query parameter 'optimize' must be true or false.")
    return days, optimize


def _has_control_chars(text: str) -> bool:
    return "\x00" in text or any(ord(ch) < 32 for ch in text)


def _validate_clean_meta_str(val: Any, field_name: str, error_code: str) -> str:
    if (
        not isinstance(val, str)
        or not val.strip()
        or len(val) > 100
        or _has_control_chars(val)
    ):
        raise _HTTPError(
            400,
            error_code,
            f"{field_name} must be a clean non-empty string without NUL or control characters.",
        )
    return val.strip()


def _validate_observations_upfront(observations: list[Any]) -> None:
    """Validate normalized observations atomically before instantiating or mutating TwinStore."""
    for idx, obs in enumerate(observations):
        val = getattr(obs, "value", None)
        if isinstance(val, bool) or not isinstance(val, (int, float)) or not math.isfinite(float(val)):
            raise _HTTPError(
                400,
                "invalid_observation",
                f"Observation[{idx}] ({getattr(obs, 'metric', 'unknown')!r}) must have a finite numeric value.",
            )
        for field_name in ("metric", "modality", "observed_at", "source", "unit"):
            fval = getattr(obs, field_name, None)
            if fval is not None:
                if not isinstance(fval, str) or _has_control_chars(fval):
                    raise _HTTPError(
                        400,
                        "invalid_observation",
                        f"Observation[{idx}].{field_name} must be a clean string without NUL or control characters.",
                    )
        mstd = getattr(obs, "measurement_std", None)
        if mstd is not None:
            if (
                isinstance(mstd, bool)
                or not isinstance(mstd, (int, float))
                or not math.isfinite(float(mstd))
                or float(mstd) <= 0.0
                or not math.isfinite(float(mstd) * float(mstd))
            ):
                raise _HTTPError(
                    400,
                    "invalid_observation",
                    f"Observation[{idx}] ({getattr(obs, 'metric', 'unknown')!r}) has invalid measurement_std.",
                )


def _infer_adapter_tag(observations: list[Any], default_tag: str) -> str:
    for obs in observations:
        meta = getattr(obs, "metadata", None) or {}
        adapter = meta.get("adapter")
        if isinstance(adapter, str) and adapter.strip():
            return adapter.strip()
        panel = meta.get("panel")
        if isinstance(panel, str) and panel.strip():
            return "vcf_genomics"
    return default_tag


@dataclass(frozen=True)
class StudioServerConfig:
    """Immutable configuration for the local 3D Studio HTTP server."""

    store_dir: Path
    host: str = "127.0.0.1"
    port: int = 8765
    allow_non_loopback: bool = False
    default_days: int = 14
    quiet: bool = True
    body_systems_config: Path | None = None
    evolution_config: Path | None = None
    atlas_dir: Path | None = None


class StudioServerState:
    """Thread-safe shared state holder for Studio HTTP request handlers."""

    def __init__(self, config: StudioServerConfig, *, atlas_dir: Path | None = None) -> None:
        self.config = config
        self.atlas_dir: Path | None = Path(atlas_dir) if atlas_dir is not None else config.atlas_dir
        self.lock = threading.RLock()

    def resolved_atlas_dir(self) -> Path:
        return resolve_atlas_dir(self.atlas_dir)


class StudioThreadingHTTPServer(ThreadingHTTPServer):
    """Multi-threaded local-only HTTP server supporting IPv4 and IPv6 loopback."""

    allow_reuse_address = True
    daemon_threads = True

    def __init__(
        self,
        server_address: tuple[str, int],
        handler_cls: type[BaseHTTPRequestHandler],
        state: StudioServerState,
    ) -> None:
        self.address_family = socket.AF_INET6 if ":" in server_address[0] else socket.AF_INET
        self.studio_state = state
        super().__init__(server_address, handler_cls)

    @property
    def actual_port(self) -> int:
        return int(self.server_address[1])

    @property
    def server_url(self) -> str:
        host = self.studio_state.config.host
        host_fmt = f"[{host}]" if ":" in host else host
        return f"http://{host_fmt}:{self.actual_port}"


def _build_handler_class() -> type[BaseHTTPRequestHandler]:
    class StudioRequestHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        disable_nagle_algorithm = True

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            server = self.server
            if isinstance(server, StudioThreadingHTTPServer) and server.studio_state.config.quiet:
                return
            super().log_message(format, *args)

        def _studio_state(self) -> StudioServerState:
            assert isinstance(self.server, StudioThreadingHTTPServer)
            return self.server.studio_state

        def _send_bytes(
            self,
            status: int,
            body: bytes,
            content_type: str,
            *,
            extra_headers: dict[str, str] | None = None,
            head_only: bool = False,
        ) -> None:
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("X-Content-Type-Options", "nosniff")
            if extra_headers:
                for k, v in extra_headers.items():
                    self.send_header(k, v)
            self.end_headers()
            if not head_only and body:
                self.wfile.write(body)

        def _send_no_content(self, *, extra_headers: dict[str, str] | None = None) -> None:
            self.send_response(204)
            self.send_header("Content-Length", "0")
            self.send_header("X-Content-Type-Options", "nosniff")
            if extra_headers:
                for k, v in extra_headers.items():
                    self.send_header(k, v)
            self.end_headers()

        def _send_json(
            self,
            status: int,
            obj: Any,
            *,
            extra_headers: dict[str, str] | None = None,
            head_only: bool = False,
        ) -> None:
            body = dumps_strict_json(obj).encode("utf-8")
            headers = {"Cache-Control": "no-store"}
            if extra_headers:
                headers.update(extra_headers)
            self._send_bytes(
                status,
                body,
                "application/json; charset=utf-8",
                extra_headers=headers,
                head_only=head_only,
            )

        def _send_error_json(self, err: _HTTPError, *, head_only: bool = False) -> None:
            headers: dict[str, str] = {}
            if err.allow:
                headers["Allow"] = err.allow
            if err.status == 413:
                self.close_connection = True
            if self.close_connection:
                headers["Connection"] = "close"
            self._send_json(
                err.status,
                {"error": err.code, "message": err.message, "status": err.status},
                extra_headers=headers or None,
                head_only=head_only,
            )

        def _route_allow(self, path: str) -> str | None:
            if (
                path in _KNOWN_GET_ROUTES
                or path.startswith("/assets/")
                or path.startswith(_ATLAS_CHUNK_PREFIX)
            ):
                return "GET"
            if path in _KNOWN_POST_ROUTES:
                return "POST"
            return None

        def _dispatch_unsupported_verb(self) -> None:
            parts = urlsplit(self.path)
            allow = self._route_allow(parts.path)
            if allow is not None:
                self._send_error_json(
                    _HTTPError(
                        405,
                        "method_not_allowed",
                        f"Method {self.command} not allowed for {parts.path}.",
                        allow=allow,
                    )
                )
            else:
                self._send_error_json(_HTTPError(404, "not_found", f"Route not found: {parts.path}"))

        def do_PUT(self) -> None:
            self._dispatch_unsupported_verb()

        def do_DELETE(self) -> None:
            self._dispatch_unsupported_verb()

        def do_PATCH(self) -> None:
            self._dispatch_unsupported_verb()

        def do_OPTIONS(self) -> None:
            self._dispatch_unsupported_verb()

        def do_HEAD(self) -> None:
            self._handle_get(head_only=True)

        def do_GET(self) -> None:
            self._handle_get(head_only=False)

        def _handle_get(self, *, head_only: bool) -> None:
            parts = urlsplit(self.path)
            path = parts.path
            try:
                if path in _KNOWN_POST_ROUTES:
                    raise _HTTPError(
                        405,
                        "method_not_allowed",
                        f"Method {self.command} not allowed for {path}; use POST.",
                        allow="POST",
                    )

                if path == "/favicon.ico":
                    self._send_no_content(extra_headers={"Cache-Control": "public, max-age=86400"})
                    return

                st = self._studio_state()
                cfg = st.config

                if path in ("/", "/index.html"):
                    with st.lock:
                        payload = build_studio_payload(
                            cfg.store_dir,
                            mode="live_studio",
                            days=cfg.default_days,
                            body_systems_config=cfg.body_systems_config,
                            evolution_config=cfg.evolution_config,
                            atlas_dir=st.atlas_dir,
                        )
                    html_doc = build_studio_html(payload, standalone=False, group_scripts=True)
                    self._send_bytes(
                        200,
                        html_doc.encode("utf-8"),
                        "text/html; charset=utf-8",
                        extra_headers={"Cache-Control": "no-store"},
                        head_only=head_only,
                    )
                    return

                if path.startswith("/assets/"):
                    filename = _resolve_asset_filename(path)
                    if filename in LIVE_SCRIPT_PACKS:
                        # Terminate trailing line comments and expression statements
                        # before the next module's immediately invoked function.
                        raw_bytes = b"\n;\n".join(map(read_studio_asset_bytes, LIVE_SCRIPT_PACKS[filename]))
                    else:
                        raw_bytes = read_studio_asset_bytes(filename)
                    ext = Path(filename).suffix.lower()
                    mime = ASSET_MIME_TYPES.get(ext, "application/octet-stream")
                    self._send_bytes(
                        200,
                        raw_bytes,
                        mime,
                        extra_headers={"Cache-Control": "no-cache"},
                        head_only=head_only,
                    )
                    return

                if path == "/api/health":
                    has_store = _store_has_data(cfg.store_dir)
                    subj = "SUBJ-LOCAL000001"
                    if has_store:
                        with st.lock:
                            subj = TwinStore(cfg.store_dir).subject_pseudonym
                    self._send_json(
                        200,
                        {
                            "status": "ok",
                            "service": "human-worldmodel-studio3d",
                            "version": __version__,
                            "schema_version": STUDIO_PAYLOAD_SCHEMA_VERSION,
                            "store_dir": safe_basename(cfg.store_dir, default="twin_store"),
                            "has_store": has_store,
                            "subject_pseudonym": subj,
                            "loopback_only": not cfg.allow_non_loopback,
                        },
                        head_only=head_only,
                    )
                    return

                if path in ("/api/state", "/api/snapshot"):
                    days, include_opt = _parse_query_days_optimize(parts.query, cfg.default_days)
                    with st.lock:
                        payload = build_studio_payload(
                            cfg.store_dir,
                            mode="live_studio",
                            days=days,
                            include_optimize=include_opt,
                            body_systems_config=cfg.body_systems_config,
                            evolution_config=cfg.evolution_config,
                            atlas_dir=st.atlas_dir,
                        )
                    self._send_json(200, payload, head_only=head_only)
                    return

                if path == "/api/export/html":
                    days, include_opt = _parse_query_days_optimize(parts.query, cfg.default_days)
                    with st.lock:
                        payload = build_studio_payload(
                            cfg.store_dir,
                            mode="standalone_export",
                            days=days,
                            include_optimize=include_opt,
                            body_systems_config=cfg.body_systems_config,
                            evolution_config=cfg.evolution_config,
                            atlas_dir=st.atlas_dir,
                        )
                    html_doc = build_studio_html(payload, standalone=True, api_base="")
                    self._send_bytes(
                        200,
                        html_doc.encode("utf-8"),
                        "text/html; charset=utf-8",
                        extra_headers={
                            "Content-Disposition": 'attachment; filename="hwm_studio_snapshot.html"',
                            "Cache-Control": "no-store",
                        },
                        head_only=head_only,
                    )
                    return

                if path == "/api/atlas/status":
                    try:
                        atlas_status = inspect_atlas_status(st.atlas_dir)
                    except (ValueError, OSError, RuntimeError):
                        atlas_status = {
                            "available": False,
                            "complete": False,
                            "dataset_id": ATLAS_DATASET_ID,
                            "atlas_dir_name": safe_basename(st.atlas_dir, default="bodyparts3d"),
                            "manifest_exists": False,
                            "chunks_present": 0,
                            "chunks_expected": EXPECTED_CHUNK_COUNT,
                            "total_bytes": 0,
                            "mesh_count": 0,
                            "concept_count": 0,
                            "systems_count": 0,
                            "version": ATLAS_VERSION,
                            "license": ATLAS_LICENSE,
                            "attribution_summary": ATLAS_ATTRIBUTION_SUMMARY,
                        }
                    self._send_json(200, atlas_status, head_only=head_only)
                    return

                if path == "/api/atlas/manifest":
                    manifest = _load_valid_atlas_manifest(st.atlas_dir)
                    if manifest is None:
                        self._send_json(
                            200,
                            dict(_ATLAS_UNAVAILABLE_MANIFEST),
                            extra_headers={"Cache-Control": "no-store"},
                            head_only=head_only,
                        )
                    else:
                        self._send_json(
                            200,
                            manifest,
                            extra_headers={"Cache-Control": "public, max-age=3600"},
                            head_only=head_only,
                        )
                    return

                if path.startswith(_ATLAS_CHUNK_PREFIX):
                    chunk_path = _resolve_atlas_chunk_path(path, st.atlas_dir)
                    try:
                        raw_bytes = chunk_path.read_bytes()
                    except OSError as exc:
                        raise _HTTPError(404, "atlas_chunk_not_found", "Atlas chunk file is unavailable.") from exc
                    self._send_bytes(
                        200,
                        raw_bytes,
                        "application/octet-stream",
                        extra_headers={"Cache-Control": "public, max-age=86400"},
                        head_only=head_only,
                    )
                    return

                raise _HTTPError(404, "not_found", f"Route not found: {path}")
            except _HTTPError as err:
                self._send_error_json(err, head_only=head_only)
            except Exception:  # pragma: no cover - defensive 500 guard
                self._send_error_json(_HTTPError(500, "internal_error", "Internal server error."), head_only=head_only)

        def do_POST(self) -> None:
            parts = urlsplit(self.path)
            path = parts.path
            try:
                if (
                    path in _KNOWN_GET_ROUTES
                    or path.startswith("/assets/")
                    or path.startswith(_ATLAS_CHUNK_PREFIX)
                ):
                    raise _HTTPError(
                        405,
                        "method_not_allowed",
                        f"Method POST not allowed for {path}; use GET.",
                        allow="GET",
                    )

                st = self._studio_state()
                cfg = st.config

                if path == "/api/simulate":
                    body = _read_json_body(self, allow_empty=True)
                    days = _parse_int_field(body.get("days"), "days", lo=1, hi=90, default=cfg.default_days)
                    raw_iv = body.get("intervention")
                    if raw_iv is None:
                        # Support flat intervention fields directly in body as well
                        flat_iv = {k: body[k] for k in _INTERVENTION_BOUNDS if k in body}
                        iv = _parse_intervention_dict(flat_iv)
                    else:
                        iv = _parse_intervention_dict(raw_iv)

                    include_baseline = body.get("include_baseline", True)
                    if not isinstance(include_baseline, bool):
                        raise _HTTPError(400, "invalid_include_baseline", "include_baseline must be a boolean.")

                    # Strictly NON-MUTATING: read snapshot under lock, simulate on fresh registry copy
                    with st.lock:
                        live_store = TwinStore(cfg.store_dir) if _store_has_data(cfg.store_dir) else None
                        registry = BioPluginRegistry.with_builtin_pack(discover_external=True)
                        if live_store is not None:
                            live_store.hydrate_registry(registry)
                        subject = live_store.subject_pseudonym if live_store is not None else "SUBJ-LOCAL000001"
                        if live_store is not None and isinstance(live_store.data.get("latest_world_state"), dict):
                            init_state = _world_state_from_dict(live_store.data["latest_world_state"], subject)
                        else:
                            init_state = WorldState(subject_pseudonym=subject, timestamp=datetime.now(timezone.utc))

                    orchestrator = registry.build_orchestrator()
                    records = orchestrator.run_multirate_trajectory(init_state.clone(), [iv] * days)
                    last_rec = records[-1]
                    traj = _serialize_trajectory(records)
                    baseline_traj: list[dict[str, Any]] = []
                    if include_baseline:
                        base_recs = orchestrator.run_multirate_trajectory(init_state.clone(), [Intervention()] * days)
                        baseline_traj = _serialize_trajectory(base_recs)

                    with st.lock:
                        sim_payload = build_studio_payload(
                            cfg.store_dir,
                            mode="live_studio",
                            days=days,
                            intervention=iv,
                            registry=registry,
                            state=last_rec.state,
                            intraday=last_rec.intraday_telemetry,
                            plugin_telemetry=last_rec.plugin_telemetry,
                            trajectories={
                                "what_if": traj,
                                **({"baseline": baseline_traj} if baseline_traj else {}),
                            },
                            body_systems_config=cfg.body_systems_config,
                            evolution_config=cfg.evolution_config,
                            atlas_dir=st.atlas_dir,
                        )

                    self._send_json(
                        200,
                        {
                            "status": "ok",
                            "days": days,
                            "intervention": sim_payload["intervention"],
                            "payload": sim_payload,
                            "trajectory": traj,
                            "intraday_waveforms": last_rec.intraday_telemetry.to_dict(),
                            "baseline_trajectory": baseline_traj,
                        },
                    )
                    return

                if path == "/api/assimilate":
                    body = _read_json_body(self, allow_empty=False)
                    raw_source = body.get("source_name", "studio_live_assimilate")
                    if (
                        not isinstance(raw_source, str)
                        or not raw_source.strip()
                        or "\x00" in raw_source
                        or any(ord(ch) < 32 for ch in raw_source)
                        or len(raw_source) > 180
                    ):
                        raise _HTTPError(
                            400,
                            "invalid_source_name",
                            "source_name must be a clean string (1-180 chars, no NUL or control characters).",
                        )
                    source_name = safe_basename(raw_source, default="studio_live_assimilate")

                    force = body.get("force", False)
                    if not isinstance(force, bool):
                        raise _HTTPError(400, "invalid_force", "force must be a boolean.")

                    has_payload = "payload" in body and body["payload"] is not None
                    has_metrics = "metrics" in body and body["metrics"] is not None
                    has_csv = "csv" in body and body["csv"] is not None
                    if not (has_payload or has_metrics or has_csv):
                        raise _HTTPError(
                            400,
                            "missing_assimilation_data",
                            "Provide one of 'payload' (JSON object), 'metrics' (dict), or 'csv' (string).",
                        )

                    with st.lock:
                        existing_store = TwinStore(cfg.store_dir) if _store_has_data(cfg.store_dir) else None
                        subject_pseudonym = (
                            existing_store.subject_pseudonym if existing_store is not None else "SUBJ-LOCAL000001"
                        )
                        normalizer = UniversalDataNormalizer()

                        if has_csv:
                            csv_text = body["csv"]
                            if not isinstance(csv_text, str) or not csv_text.strip() or "\x00" in csv_text:
                                raise _HTTPError(
                                    400,
                                    "invalid_csv",
                                    "csv must be a non-empty string without NUL bytes.",
                                )
                            csv_bytes = csv_text.encode("utf-8")
                            src_sha = hashlib.sha256(csv_bytes).hexdigest()
                            is_dup = (
                                existing_store is not None
                                and not force
                                and existing_store.has_ingested_sha256(src_sha)
                            )
                            if is_dup:
                                store = existing_store
                                updater = TwinUpdater(store)
                                report = updater.assimilate_observations(
                                    [],
                                    source_name=source_name,
                                    source_sha256=src_sha,
                                    force=False,
                                    adapter="studio_csv",
                                )
                            else:
                                try:
                                    with tempfile.TemporaryDirectory(prefix="hwm_studio_csv_") as tmpd:
                                        tmp_csv = Path(tmpd) / "upload.csv"
                                        tmp_csv.write_bytes(csv_bytes)
                                        observations = normalizer.normalize_file(
                                            tmp_csv, subject_pseudonym=subject_pseudonym
                                        )
                                except (ValueError, TypeError, KeyError, AttributeError, IndexError, csv.Error) as exc:
                                    raise _HTTPError(
                                        400,
                                        "invalid_csv_data",
                                        f"Invalid CSV observation data: {exc}",
                                    ) from exc
                                if not observations:
                                    raise _HTTPError(
                                        400,
                                        "no_recognized_observations",
                                        "No canonical observations could be extracted from CSV payload.",
                                    )
                                _validate_observations_upfront(observations)
                                store = existing_store if existing_store is not None else TwinStore(cfg.store_dir)
                                updater = TwinUpdater(store)
                                try:
                                    report = updater.assimilate_observations(
                                        observations,
                                        source_name=source_name,
                                        source_sha256=src_sha,
                                        force=force,
                                        adapter="studio_csv",
                                    )
                                except (ValueError, TypeError, KeyError, AttributeError, IndexError, csv.Error) as exc:
                                    raise _HTTPError(
                                        400,
                                        "invalid_assimilation_data",
                                        f"Assimilation rejected: {exc}",
                                    ) from exc
                        else:
                            if has_payload:
                                raw_p = body["payload"]
                                if not isinstance(raw_p, dict) or not raw_p:
                                    raise _HTTPError(400, "invalid_payload", "payload must be a non-empty JSON object.")
                                if raw_p.get("modality") is not None:
                                    _validate_clean_meta_str(raw_p["modality"], "modality", "invalid_modality")
                                if raw_p.get("observed_at") is not None:
                                    _validate_clean_meta_str(raw_p["observed_at"], "observed_at", "invalid_observed_at")
                                if isinstance(raw_p.get("observations"), list):
                                    for obs_item in raw_p["observations"]:
                                        if isinstance(obs_item, dict):
                                            if obs_item.get("modality") is not None:
                                                _validate_clean_meta_str(
                                                    obs_item["modality"], "modality", "invalid_modality"
                                                )
                                            if obs_item.get("observed_at") is not None:
                                                _validate_clean_meta_str(
                                                    obs_item["observed_at"], "observed_at", "invalid_observed_at"
                                                )
                                ingest_obj = dict(raw_p)
                            else:
                                raw_m = body["metrics"]
                                if not isinstance(raw_m, dict) or not raw_m:
                                    raise _HTTPError(400, "invalid_metrics", "metrics must be a non-empty JSON object.")
                                for mk, mv in raw_m.items():
                                    if (
                                        isinstance(mv, bool)
                                        or not isinstance(mv, (int, float))
                                        or not math.isfinite(float(mv))
                                    ):
                                        raise _HTTPError(
                                            400,
                                            "invalid_metric_value",
                                            f"Metric '{mk}' must be a finite number.",
                                        )
                                clean_modality = _validate_clean_meta_str(
                                    body.get("modality", "blood_lab"), "modality", "invalid_modality"
                                )
                                raw_observed_at = body.get("observed_at")
                                if raw_observed_at is None:
                                    clean_observed_at = datetime.now(timezone.utc).isoformat()
                                else:
                                    clean_observed_at = _validate_clean_meta_str(
                                        raw_observed_at, "observed_at", "invalid_observed_at"
                                    )
                                ingest_obj = {
                                    "modality": clean_modality,
                                    "observed_at": clean_observed_at,
                                    "metrics": raw_m,
                                }

                            canonical = json.dumps(ingest_obj, sort_keys=True, separators=(",", ":"), default=str)
                            src_sha = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
                            is_dup = (
                                existing_store is not None
                                and not force
                                and existing_store.has_ingested_sha256(src_sha)
                            )
                            if is_dup:
                                store = existing_store
                                updater = TwinUpdater(store)
                                report = updater.ingest_dict(ingest_obj, source_name=source_name, force=False)
                            else:
                                try:
                                    observations = normalizer.normalize_json_payload(
                                        ingest_obj,
                                        subject_pseudonym=subject_pseudonym,
                                        source=source_name,
                                    )
                                except (ValueError, TypeError, KeyError, AttributeError, IndexError, csv.Error) as exc:
                                    raise _HTTPError(
                                        400,
                                        "invalid_assimilation_payload",
                                        f"Invalid assimilation payload: {exc}",
                                    ) from exc
                                if not observations:
                                    raise _HTTPError(
                                        400,
                                        "no_recognized_observations",
                                        "No canonical observations were recognized in the submitted payload.",
                                    )
                                _validate_observations_upfront(observations)
                                adapter_tag = _infer_adapter_tag(observations, "dict")
                                store = existing_store if existing_store is not None else TwinStore(cfg.store_dir)
                                updater = TwinUpdater(store)
                                try:
                                    report = updater.assimilate_observations(
                                        observations,
                                        source_name=source_name,
                                        source_sha256=src_sha,
                                        force=force,
                                        adapter=adapter_tag,
                                    )
                                except (ValueError, TypeError, KeyError, AttributeError, IndexError, csv.Error) as exc:
                                    raise _HTTPError(
                                        400,
                                        "invalid_assimilation_data",
                                        f"Assimilation rejected: {exc}",
                                    ) from exc

                        refreshed_payload = build_studio_payload(
                            cfg.store_dir,
                            mode="live_studio",
                            days=cfg.default_days,
                            store=store,
                            body_systems_config=cfg.body_systems_config,
                            evolution_config=cfg.evolution_config,
                            atlas_dir=st.atlas_dir,
                        )

                    self._send_json(
                        200,
                        {
                            "status": "ok",
                            "report": {
                                "source_name": safe_basename(report.source_name, default=source_name),
                                "source_sha256": report.source_sha256,
                                "observations_ingested": int(report.observations_ingested),
                                "plugins_updated": list(report.plugins_updated),
                                "system_fidelities": dict(report.system_fidelities),
                                "vvuq_residuals_logged": int(report.vvuq_residuals_logged),
                                "duplicate_source_skipped": bool(report.duplicate_source_skipped),
                                "drift_alerts": list(report.drift_alerts),
                                "clinical_escalations": list(report.clinical_escalations),
                            },
                            "payload": refreshed_payload,
                        },
                    )
                    return

                if path == "/api/optimize":
                    body = _read_json_body(self, allow_empty=True)
                    days = _parse_int_field(body.get("days"), "days", lo=1, hi=90, default=14)
                    budget = _parse_int_field(body.get("budget"), "budget", lo=4, hi=120, default=24)
                    seed = _parse_int_field(body.get("seed"), "seed", lo=0, hi=2**31 - 1, default=42)

                    max_inj = _parse_float_field(
                        body.get("max_injury_risk"), "max_injury_risk", lo=0.05, hi=1.0, default=0.45
                    )
                    max_pp = _parse_float_field(
                        body.get("max_postprandial"), "max_postprandial", lo=90.0, hi=300.0, default=165.0
                    )
                    max_sbp = _parse_float_field(
                        body.get("max_sbp"), "max_sbp", lo=95.0, hi=220.0, default=145.0
                    )
                    min_nadir = _parse_float_field(
                        body.get("min_glucose_nadir"), "min_glucose_nadir", lo=45.0, hi=110.0, default=70.0
                    )
                    constraints = SafetyConstraints(
                        max_injury_risk=max_inj,
                        max_postprandial_glucose_mg_dl=max_pp,
                        max_sbp_mmhg=max_sbp,
                        min_glucose_nadir_mg_dl=min_nadir,
                    )

                    # Strictly NON-MUTATING: hydrate fresh registry under lock, run optimizer
                    with st.lock:
                        live_store = TwinStore(cfg.store_dir) if _store_has_data(cfg.store_dir) else None
                        registry = BioPluginRegistry.with_builtin_pack(discover_external=True)
                        if live_store is not None:
                            live_store.hydrate_registry(registry)
                        subject = live_store.subject_pseudonym if live_store is not None else "SUBJ-LOCAL000001"
                        init_state = (
                            _world_state_from_dict(live_store.data["latest_world_state"], subject)
                            if live_store is not None and isinstance(live_store.data.get("latest_world_state"), dict)
                            else None
                        )

                    optimizer = CounterfactualParetoOptimizer(registry=registry)
                    report = optimizer.optimize(
                        days=days,
                        budget=budget,
                        seed=seed,
                        constraints=constraints,
                        initial_state=init_state,
                    )
                    rep_dict = report.to_dict()
                    rec_bal = rep_dict.get("recommended_balanced")
                    safety_margins = (
                        dict(rec_bal.get("safety_margins", {}))
                        if isinstance(rec_bal, dict) and isinstance(rec_bal.get("safety_margins"), dict)
                        else {}
                    )
                    rep_dict["safety_margins"] = safety_margins
                    self._send_json(200, rep_dict)
                    return

                raise _HTTPError(404, "not_found", f"Route not found: {path}")
            except _HTTPError as err:
                self._send_error_json(err)
            except Exception:  # pragma: no cover - defensive 500 guard
                self._send_error_json(_HTTPError(500, "internal_error", "Internal server error."))

    return StudioRequestHandler


def create_studio_server(
    store_dir: Path | str,
    *,
    host: str = "127.0.0.1",
    port: int = 8765,
    allow_non_loopback: bool = False,
    default_days: int = 14,
    quiet: bool = True,
    body_systems_config: Path | str | None = None,
    evolution_config: Path | str | None = None,
    atlas_dir: Path | str | None = None,
) -> StudioThreadingHTTPServer:
    """Create a configured loopback StudioThreadingHTTPServer (supports ephemeral ``port=0``)."""
    safe_host = validate_loopback_host(host, allow_non_loopback=allow_non_loopback)
    safe_port = _validate_port(port)
    if (
        isinstance(default_days, bool)
        or not isinstance(default_days, int)
        or default_days < 1
        or default_days > 90
    ):
        raise ValueError(f"default_days must be an integer in [1, 90], got {default_days!r}")
    config = StudioServerConfig(
        store_dir=Path(store_dir),
        host=safe_host,
        port=safe_port,
        allow_non_loopback=allow_non_loopback,
        default_days=int(default_days),
        quiet=bool(quiet),
        body_systems_config=Path(body_systems_config) if body_systems_config is not None else None,
        evolution_config=Path(evolution_config) if evolution_config is not None else None,
        atlas_dir=Path(atlas_dir) if atlas_dir is not None else None,
    )
    state = StudioServerState(config)
    handler_cls = _build_handler_class()
    return StudioThreadingHTTPServer((safe_host, safe_port), handler_cls, state)


def serve_studio(
    store_dir: Path | str,
    *,
    host: str = "127.0.0.1",
    port: int = 8765,
    open_browser: bool = False,
    allow_non_loopback: bool = False,
    quiet: bool = False,
    atlas_dir: Path | str | None = None,
) -> None:
    """Run the local-only 3D Studio server until interrupted (Ctrl+C)."""
    server = create_studio_server(
        store_dir=store_dir,
        host=host,
        port=port,
        allow_non_loopback=allow_non_loopback,
        quiet=quiet,
        atlas_dir=atlas_dir,
    )
    url = server.server_url
    print(f"human-worldmodel 3D Studio listening on {url}")
    print(f"Store directory : {Path(store_dir)}")
    print("Security notice : Local-only loopback mode (Zero-PHI; mesh uploads stay in browser memory).")
    print("Press Ctrl+C to stop.")
    if open_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


__all__ = [
    "ASSET_MIME_TYPES",
    "LOOPBACK_HOSTS",
    "MAX_REQUEST_BODY_BYTES",
    "StudioServerConfig",
    "StudioServerState",
    "StudioThreadingHTTPServer",
    "create_studio_server",
    "serve_studio",
    "validate_loopback_host",
]
