"""Persistent Local-First Event-Sourced TwinStore v2 (SQLite WAL + backward-compat JSON).

Maintains both `twin_store.sqlite` (event-sourced longitudinal tables with SHA-256 lineage,
observation deduplication, VVUQ residuals, world state history, and anatomical mesh registry)
and `twin_state.json` (backward-compatible live snapshot).
"""

from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import tempfile
from typing import Any, Iterator

from human_worldmodel.core.state import FidelityLevel, Intervention, WorldState
from human_worldmodel.plugins.base import NormalizedObservation
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.twin.schema_validator import validate_against_schema

DEFAULT_SUBJECT_PSEUDONYM = "SUBJ-LOCAL000001"
DEFAULT_COORDINATE_FRAME = "subject_ras_v1"
DEFAULT_CLINICAL_PARTNER = "Seoul National University Hospital (SNUH)"

_SHA256_RE = re.compile(r"^[a-f0-9]{64}\Z")

_FORBIDDEN_MESH_EXTENSIONS = frozenset(
    {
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
    }
)

_MANIFEST_VALID_CATEGORIES = frozenset(
    {
        "mri",
        "ct_existing",
        "ultrasound",
        "dexa",
        "3d_scan",
        "mocap",
        "semg",
        "eeg",
        "ecg",
        "wearable",
        "cgm",
        "blood_lab",
        "wgs",
        "multiomics",
    }
)

_MANIFEST_CATEGORY_MAP: dict[str, str] = {
    "dti": "mri",
    "imaging": "mri",
    "nifti": "mri",
    "cpet": "wearable",
    "pft": "blood_lab",
    "microbiome": "multiomics",
    "epigenetics": "multiomics",
    "omop_cdm": "blood_lab",
    "snuh_ehr": "blood_lab",
    "genomics": "wgs",
    "vcf": "wgs",
}

_VALID_BIOMARKER_SOURCES = frozenset(
    {
        "snuh_ehr",
        "external_lab",
        "omop_cdm",
        "cgm",
        "wearable",
        "imaging",
        "mocap",
        "semg",
        "genomics",
        "synthetic",
    }
)

_MODALITY_TO_BIOMARKER_SOURCE: dict[str, str] = {
    "blood_lab": "snuh_ehr",
    "pft": "snuh_ehr",
    "omop_cdm": "omop_cdm",
    "cgm": "cgm",
    "wearable": "wearable",
    "cpet": "wearable",
    "mocap": "mocap",
    "semg": "semg",
    "mri": "imaging",
    "dexa": "imaging",
    "dti": "imaging",
    "ct_existing": "imaging",
    "ultrasound": "imaging",
    "3d_scan": "imaging",
    "wgs": "genomics",
    "epigenetics": "genomics",
    "multiomics": "genomics",
    "microbiome": "genomics",
}

_SCHEMA_DDL = """
CREATE TABLE IF NOT EXISTS subject_manifest (
    subject_pseudonym TEXT PRIMARY KEY,
    schema_version TEXT NOT NULL DEFAULT '1.0.0',
    coordinate_frame TEXT NOT NULL DEFAULT 'subject_ras_v1',
    clinical_partner TEXT NOT NULL DEFAULT 'Seoul National University Hospital (SNUH)',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    plugin_states_json TEXT NOT NULL DEFAULT '{}',
    system_fidelities_json TEXT NOT NULL DEFAULT '{}',
    anthropometrics_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS ingestion_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_name TEXT NOT NULL,
    source_sha256 TEXT NOT NULL,
    adapter TEXT NOT NULL DEFAULT 'generic',
    modality TEXT NOT NULL DEFAULT 'unknown',
    observations_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'ingested',
    ingested_at TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_ingestion_events_sha256
    ON ingestion_events (source_sha256);
CREATE INDEX IF NOT EXISTS idx_ingestion_events_ingested_at
    ON ingestion_events (ingested_at);

CREATE TABLE IF NOT EXISTS observations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL,
    dedup_hash TEXT NOT NULL UNIQUE,
    subject_pseudonym TEXT NOT NULL,
    observed_at TEXT NOT NULL,
    observed_at_utc TEXT NOT NULL,
    metric TEXT NOT NULL,
    value REAL NOT NULL,
    unit TEXT NOT NULL,
    modality TEXT NOT NULL,
    loinc_code TEXT,
    source TEXT NOT NULL,
    measurement_std REAL,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    source_sha256 TEXT NOT NULL DEFAULT '',
    ingested_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_observations_metric_utc
    ON observations (metric, observed_at_utc);
CREATE INDEX IF NOT EXISTS idx_observations_modality_utc
    ON observations (modality, observed_at_utc);
CREATE INDEX IF NOT EXISTS idx_observations_utc
    ON observations (observed_at_utc);
CREATE INDEX IF NOT EXISTS idx_observations_source_sha256
    ON observations (source_sha256);

CREATE TABLE IF NOT EXISTS world_state_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    timestamp_utc TEXT NOT NULL,
    subject_pseudonym TEXT NOT NULL,
    source_sha256 TEXT NOT NULL DEFAULT '',
    state_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_world_state_snapshots_utc
    ON world_state_snapshots (timestamp_utc);

CREATE TABLE IF NOT EXISTS vvuq_residuals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    observed_at TEXT NOT NULL,
    observed_at_utc TEXT NOT NULL,
    metric TEXT NOT NULL,
    predicted REAL NOT NULL,
    actual REAL NOT NULL,
    abs_error REAL NOT NULL,
    ci90_low REAL,
    ci90_high REAL,
    within_ci90 INTEGER,
    ci95_low REAL,
    ci95_high REAL,
    within_ci95 INTEGER,
    epistemic_std REAL,
    aleatoric_std REAL,
    source_sha256 TEXT NOT NULL DEFAULT '',
    logged_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vvuq_residuals_metric_utc
    ON vvuq_residuals (metric, observed_at_utc);

CREATE TABLE IF NOT EXISTS anatomical_meshes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    organ_id TEXT NOT NULL,
    mesh_path TEXT NOT NULL,
    modality TEXT NOT NULL DEFAULT 'mri',
    fmt TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    volume_ml REAL,
    fidelity TEXT NOT NULL DEFAULT 'L2',
    fma_id TEXT,
    slot_id TEXT,
    registered_at TEXT NOT NULL,
    UNIQUE(organ_id, sha256)
);
CREATE INDEX IF NOT EXISTS idx_anatomical_meshes_organ
    ON anatomical_meshes (organ_id);
"""


def _clean_optional_mesh_tag(name: str, value: str | None) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError(f"{name} must be a string or None, got {type(value).__name__}")
    if "\x00" in value or any(ord(ch) < 32 for ch in value):
        raise ValueError(f"{name} must not contain NUL or control characters.")
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) > 120:
        raise ValueError(f"{name} exceeds maximum length of 120 characters.")
    return cleaned


def _infer_mesh_fma_and_slot(
    organ_id: str,
    *,
    fma_id: str | None = None,
    slot_id: str | None = None,
) -> tuple[str | None, str | None]:
    """Infer canonical BodyParts3D FMA ID and Studio3D slot_id lazily (avoiding circular imports)."""
    # Lazy import avoids circular import: studio3d.__init__ -> payload/server -> twin.store
    from human_worldmodel.studio3d.atlas import resolve_organ_fma_and_slot

    clean_fma = _clean_optional_mesh_tag("fma_id", fma_id)
    clean_slot = _clean_optional_mesh_tag("slot_id", slot_id)
    return resolve_organ_fma_and_slot(organ_id, fma_id=clean_fma, slot_id=clean_slot)


def _to_utc_iso(ts: str) -> str:
    """Normalize an ISO-8601 date or datetime string to a sortable UTC ISO-8601 string."""
    raw = str(ts).strip()
    if not raw:
        return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", raw):
        raw = f"{raw}T00:00:00+00:00"
    elif raw.endswith(("Z", "z")):
        raw = raw[:-1] + "+00:00"
    elif " " in raw and "T" not in raw:
        raw = raw.replace(" ", "T", 1)
    try:
        dt = datetime.fromisoformat(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        dt_utc = dt.astimezone(timezone.utc)
        return dt_utc.strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")
    except ValueError:
        return raw


def _ensure_rfc3339(ts: str, *, strict: bool = False) -> str:
    """Ensure a timestamp string satisfies RFC 3339 date-time format.

    When `strict=True`, invalid or unparseable timestamps are returned verbatim
    so JSON Schema `format: date-time` validation detects and reports them.
    """
    raw = str(ts).strip()
    if not raw:
        return raw if strict else datetime.now(timezone.utc).isoformat()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}\Z", raw):
        return f"{raw}T00:00:00+00:00"
    if raw.endswith(("Z", "z")):
        return raw[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(raw.replace(" ", "T", 1))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    except ValueError:
        return raw if strict else datetime.now(timezone.utc).isoformat()


def _map_manifest_category(raw_modality: str) -> str:
    token = str(raw_modality or "").split(",")[0].strip().lower()
    if token in _MANIFEST_VALID_CATEGORIES:
        return token
    return _MANIFEST_CATEGORY_MAP.get(token, "blood_lab")


def _require_finite_float(name: str, value: Any) -> float:
    """Validate that `value` is a finite non-boolean numeric value and return float."""
    if isinstance(value, bool):
        raise ValueError(f"Invalid boolean value for '{name}': {value!r}")
    try:
        val_f = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Invalid non-numeric value for '{name}': {value!r}") from exc
    if not math.isfinite(val_f):
        raise ValueError(f"Non-finite value for '{name}': {value!r}")
    return val_f


def _optional_finite_float(name: str, value: Any) -> float | None:
    """Validate an optional numeric value as finite non-boolean float or None."""
    if value is None:
        return None
    return _require_finite_float(name, value)


def _observation_dedup_hash(subject_pseudonym: str, obs: NormalizedObservation) -> str:
    utc_ts = _to_utc_iso(obs.observed_at)
    key = (
        f"{subject_pseudonym}|{utc_ts}|{obs.metric}|"
        f"{float(obs.value):.12g}|{obs.unit}|{obs.modality}"
    )
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def _observation_to_biomarker_event(
    subject_pseudonym: str,
    obs: NormalizedObservation,
    *,
    event_id: str | None = None,
    strict_timestamp: bool = True,
) -> dict[str, Any]:
    dedup = _observation_dedup_hash(subject_pseudonym, obs)
    eid = event_id or f"obs-{dedup[:16]}"
    if obs.source in _VALID_BIOMARKER_SOURCES:
        source_val = obs.source
    elif obs.metadata.get("adapter") == "omop_cdm_v54":
        source_val = "omop_cdm"
    else:
        source_val = _MODALITY_TO_BIOMARKER_SOURCE.get(obs.modality.lower(), "synthetic")
    event: dict[str, Any] = {
        "event_id": eid,
        "subject_pseudonym": subject_pseudonym,
        "observed_at": _ensure_rfc3339(obs.observed_at, strict=strict_timestamp),
        "loinc_code": obs.loinc_code or "UNMAPPED",
        "name": obs.metric,
        "value": float(obs.value),
        "unit": obs.unit or "unit",
        "source": source_val,
    }
    for ref_key in ("reference_low", "reference_high"):
        if ref_key in obs.metadata and obs.metadata[ref_key] is not None:
            raw_ref = obs.metadata[ref_key]
            if isinstance(raw_ref, bool):
                event[ref_key] = raw_ref
            elif isinstance(raw_ref, (int, float)):
                event[ref_key] = float(raw_ref)
            else:
                try:
                    event[ref_key] = float(raw_ref)
                except (TypeError, ValueError):
                    event[ref_key] = raw_ref
    return event


class TwinStore:
    """Local-first SQLite WAL + JSON longitudinal store for one de-identified subject's twin."""

    def __init__(
        self,
        store_dir: Path | str,
        subject_pseudonym: str = DEFAULT_SUBJECT_PSEUDONYM,
    ) -> None:
        self.store_dir: Path = Path(store_dir)
        self.state_file: Path = self.store_dir / "twin_state.json"
        self.db_file: Path = self.store_dir / "twin_store.sqlite"
        self._db_initialized: bool = False
        self.subject_pseudonym: str = subject_pseudonym
        self.data: dict[str, Any] = self._load_or_init(subject_pseudonym)

    def __enter__(self) -> TwinStore:
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        self.close()

    def close(self) -> None:
        """Idempotent no-op: connections are opened per operation and closed in `finally`."""
        return None

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        self.store_dir.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self.db_file), timeout=30.0)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA synchronous=NORMAL;")
            conn.execute("PRAGMA foreign_keys=ON;")
            yield conn
            conn.commit()
        except Exception:
            try:
                conn.rollback()
            except sqlite3.Error:
                pass
            raise
        finally:
            conn.close()

    @contextmanager
    def _connect_readonly(self) -> Iterator[sqlite3.Connection]:
        """Open an existing SQLite DB in strict read-only mode without creating dirs or WAL sidecars."""
        try:
            db_uri = self.db_file.resolve().as_uri()
        except (OSError, RuntimeError) as exc:
            raise sqlite3.OperationalError(f"Cannot resolve SQLite database path: {exc}") from exc

        conn: sqlite3.Connection | None = None
        try:
            try:
                conn = sqlite3.connect(f"{db_uri}?mode=ro", uri=True, timeout=30.0)
                conn.row_factory = sqlite3.Row
                conn.execute("SELECT 1 FROM sqlite_master LIMIT 1").fetchone()
            except sqlite3.OperationalError:
                if conn is not None:
                    conn.close()
                    conn = None
                conn = sqlite3.connect(f"{db_uri}?mode=ro&immutable=1", uri=True, timeout=30.0)
                conn.row_factory = sqlite3.Row
                conn.execute("SELECT 1 FROM sqlite_master LIMIT 1").fetchone()
            yield conn
        finally:
            if conn is not None:
                conn.close()

    @staticmethod
    def _table_exists(conn: sqlite3.Connection, table_name: str) -> bool:
        row = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1",
            (table_name,),
        ).fetchone()
        return row is not None

    def _upsert_subject_manifest(
        self,
        conn: sqlite3.Connection,
        *,
        now_iso: str | None = None,
    ) -> None:
        """Persist single-subject manifest row in SQLite (removing stale pseudonym rows)."""
        ts = now_iso or datetime.now(timezone.utc).isoformat()
        conn.execute(
            "DELETE FROM subject_manifest WHERE subject_pseudonym != ?",
            (self.subject_pseudonym,),
        )
        conn.execute(
            """
            INSERT OR REPLACE INTO subject_manifest (
                subject_pseudonym, schema_version, coordinate_frame, clinical_partner,
                created_at, updated_at, plugin_states_json, system_fidelities_json,
                anthropometrics_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                self.subject_pseudonym,
                str(self.data.get("schema_version", "1.0.0")),
                str(self.data.get("coordinate_frame", DEFAULT_COORDINATE_FRAME)),
                str(self.data.get("clinical_partner", DEFAULT_CLINICAL_PARTNER)),
                str(self.data.get("created_at", ts)),
                str(self.data.get("updated_at", ts)),
                json.dumps(self.data.get("plugin_states", {}), ensure_ascii=False),
                json.dumps(self.data.get("system_fidelities", {}), ensure_ascii=False),
                json.dumps(self.data.get("anthropometrics", {}), ensure_ascii=False),
            ),
        )

    def _migrate_schema(self, conn: sqlite3.Connection) -> None:
        """Idempotently migrate pre-existing SQLite schemas (e.g., adding fma_id & slot_id)."""
        rows = conn.execute("PRAGMA table_info(anatomical_meshes)").fetchall()
        if not rows:
            return
        cols = {str(r[1]) for r in rows}
        if "fma_id" not in cols:
            conn.execute("ALTER TABLE anatomical_meshes ADD COLUMN fma_id TEXT")
        if "slot_id" not in cols:
            conn.execute("ALTER TABLE anatomical_meshes ADD COLUMN slot_id TEXT")
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_anatomical_meshes_fma "
            "ON anatomical_meshes (fma_id)"
        )

    def _ensure_db(self) -> None:
        if self._db_initialized and self.db_file.exists():
            return
        db_existed = self.db_file.exists()
        with self._connect() as conn:
            conn.executescript(_SCHEMA_DDL)
            self._migrate_schema(conn)
            if not db_existed and self.state_file.exists():
                self._backfill_db_from_data(conn)
            else:
                existing = conn.execute("SELECT 1 FROM subject_manifest LIMIT 1").fetchone()
                if existing is None:
                    self._upsert_subject_manifest(conn)
        self._db_initialized = True

    def _backfill_db_from_data(self, conn: sqlite3.Connection) -> None:
        """Idempotently seed a newly created SQLite DB from an existing legacy JSON state."""
        now_iso = datetime.now(timezone.utc).isoformat()
        self._upsert_subject_manifest(conn, now_iso=now_iso)
        for src in self.data.get("ingested_sources", []):
            if not isinstance(src, dict):
                continue
            sha = str(src.get("sha256", ""))
            existing = conn.execute(
                "SELECT 1 FROM ingestion_events WHERE source_sha256 = ? LIMIT 1",
                (sha,),
            ).fetchone()
            if existing is None and sha:
                conn.execute(
                    """
                    INSERT INTO ingestion_events (
                        source_name, source_sha256, adapter, modality,
                        observations_count, status, ingested_at, metadata_json
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(src.get("source", "legacy")),
                        sha,
                        str(src.get("adapter", "legacy")),
                        str(src.get("modality", "unknown")),
                        int(src.get("observations", 0)),
                        "ingested",
                        str(src.get("ingested_at", now_iso)),
                        "{}",
                    ),
                )
        for res in self.data.get("vvuq_residuals", []):
            if not isinstance(res, dict):
                continue
            obs_at = str(res.get("observed_at", now_iso))
            conn.execute(
                """
                INSERT INTO vvuq_residuals (
                    observed_at, observed_at_utc, metric, predicted, actual, abs_error,
                    ci90_low, ci90_high, within_ci90, ci95_low, ci95_high, within_ci95,
                    epistemic_std, aleatoric_std, source_sha256, logged_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    obs_at,
                    _to_utc_iso(obs_at),
                    str(res.get("metric", "")),
                    float(res.get("predicted", 0.0)),
                    float(res.get("actual", 0.0)),
                    float(res.get("abs_error", 0.0)),
                    res.get("ci90_low"),
                    res.get("ci90_high"),
                    None if res.get("within_ci90") is None else int(bool(res["within_ci90"])),
                    res.get("ci95_low"),
                    res.get("ci95_high"),
                    None if res.get("within_ci95") is None else int(bool(res["within_ci95"])),
                    res.get("epistemic_std"),
                    res.get("aleatoric_std"),
                    str(res.get("source_sha256", "")),
                    str(res.get("logged_at", now_iso)),
                ),
            )
        latest_ws = self.data.get("latest_world_state")
        if isinstance(latest_ws, dict) and latest_ws.get("timestamp"):
            ts = str(latest_ws["timestamp"])
            conn.execute(
                """
                INSERT INTO world_state_snapshots (
                    timestamp, timestamp_utc, subject_pseudonym, source_sha256, state_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    ts,
                    _to_utc_iso(ts),
                    str(latest_ws.get("subject_pseudonym", self.subject_pseudonym)),
                    "",
                    json.dumps(latest_ws, ensure_ascii=False),
                    now_iso,
                ),
            )
        for mesh in self.data.get("anatomical_meshes", []):
            if not isinstance(mesh, dict):
                continue
            conn.execute(
                """
                INSERT OR IGNORE INTO anatomical_meshes (
                    organ_id, mesh_path, modality, fmt, sha256, volume_ml, fidelity, fma_id, slot_id, registered_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(mesh.get("organ_id", "")),
                    str(mesh.get("mesh_path", "")),
                    str(mesh.get("modality", "mri")),
                    str(mesh.get("fmt", "stl")),
                    str(mesh.get("sha256", "")),
                    mesh.get("volume_ml"),
                    str(mesh.get("fidelity", "L2")),
                    mesh.get("fma_id"),
                    mesh.get("slot_id"),
                    str(mesh.get("registered_at", now_iso)),
                ),
            )

    def _load_from_sqlite(self) -> dict[str, Any] | None:
        if not self.db_file.exists():
            return None
        if os.access(self.db_file, os.W_OK) and os.access(self.store_dir, os.W_OK):
            try:
                with self._connect() as conn:
                    if self._table_exists(conn, "anatomical_meshes"):
                        self._migrate_schema(conn)
            except sqlite3.OperationalError:
                # Tolerate read-only filesystems/mounts on legacy 9-column DBs;
                # _connect_readonly() + _row_to_mesh() still loads all rows cleanly.
                pass
            except sqlite3.Error:
                return None
        try:
            with self._connect_readonly() as conn:
                tables = {
                    row[0]
                    for row in conn.execute(
                        "SELECT name FROM sqlite_master WHERE type='table'"
                    ).fetchall()
                }
                if "subject_manifest" not in tables:
                    return None
                manifest_row = conn.execute(
                    "SELECT * FROM subject_manifest ORDER BY updated_at DESC LIMIT 1"
                ).fetchone()
                now_iso = datetime.now(timezone.utc).isoformat()
                data: dict[str, Any] = {
                    "schema_version": manifest_row["schema_version"] if manifest_row else "1.0.0",
                    "subject_pseudonym": (
                        manifest_row["subject_pseudonym"] if manifest_row else self.subject_pseudonym
                    ),
                    "coordinate_frame": (
                        manifest_row["coordinate_frame"] if manifest_row else DEFAULT_COORDINATE_FRAME
                    ),
                    "clinical_partner": (
                        manifest_row["clinical_partner"] if manifest_row else DEFAULT_CLINICAL_PARTNER
                    ),
                    "created_at": manifest_row["created_at"] if manifest_row else now_iso,
                    "updated_at": manifest_row["updated_at"] if manifest_row else now_iso,
                    "plugin_states": (
                        json.loads(manifest_row["plugin_states_json"]) if manifest_row else {}
                    ),
                    "system_fidelities": (
                        json.loads(manifest_row["system_fidelities_json"]) if manifest_row else {}
                    ),
                    "anthropometrics": (
                        json.loads(manifest_row["anthropometrics_json"]) if manifest_row else {}
                    ),
                    "observations_count": 0,
                    "ingested_sources": [],
                    "vvuq_residuals": [],
                    "latest_world_state": None,
                    "anatomical_meshes": [],
                }
                if "observations" in tables:
                    cnt_row = conn.execute("SELECT COUNT(*) AS cnt FROM observations").fetchone()
                    data["observations_count"] = int(cnt_row["cnt"]) if cnt_row else 0
                if "ingestion_events" in tables:
                    ev_rows = conn.execute(
                        "SELECT source_name, source_sha256, adapter, modality, observations_count, ingested_at "
                        "FROM ingestion_events ORDER BY id ASC"
                    ).fetchall()
                    data["ingested_sources"] = [
                        {
                            "source": r["source_name"],
                            "sha256": r["source_sha256"],
                            "adapter": r["adapter"],
                            "modality": r["modality"],
                            "observations": int(r["observations_count"]),
                            "ingested_at": r["ingested_at"],
                        }
                        for r in ev_rows
                    ]
                if "vvuq_residuals" in tables:
                    res_rows = conn.execute(
                        "SELECT * FROM vvuq_residuals ORDER BY observed_at_utc ASC, id ASC"
                    ).fetchall()
                    data["vvuq_residuals"] = [self._row_to_residual(r) for r in res_rows]
                if "world_state_snapshots" in tables:
                    ws_row = conn.execute(
                        "SELECT state_json FROM world_state_snapshots ORDER BY timestamp_utc DESC, id DESC LIMIT 1"
                    ).fetchone()
                    if ws_row:
                        data["latest_world_state"] = json.loads(ws_row["state_json"])
                if "anatomical_meshes" in tables:
                    mesh_rows = conn.execute(
                        "SELECT * FROM anatomical_meshes ORDER BY organ_id ASC, registered_at DESC"
                    ).fetchall()
                    data["anatomical_meshes"] = [self._row_to_mesh(r) for r in mesh_rows]
                return data
        except sqlite3.Error:
            return None

    def _reconcile_with_sqlite(self, data: dict[str, Any], sqlite_data: dict[str, Any]) -> None:
        """Reconcile SQLite-backed longitudinal state into JSON-loaded data to prevent drift."""
        sql_obs_cnt = int(sqlite_data.get("observations_count", 0))
        if sql_obs_cnt > 0 or int(data.get("observations_count", 0)) == 0:
            data["observations_count"] = sql_obs_cnt

        sql_sources = list(sqlite_data.get("ingested_sources", []))
        json_sources = list(data.get("ingested_sources", []))
        if sql_sources:
            if len(sql_sources) >= len(json_sources):
                data["ingested_sources"] = sql_sources
            else:
                seen_shas = {
                    str(s.get("sha256", ""))
                    for s in json_sources
                    if isinstance(s, dict) and s.get("sha256")
                }
                merged = list(json_sources)
                for s in sql_sources:
                    if str(s.get("sha256", "")) not in seen_shas:
                        merged.append(s)
                data["ingested_sources"] = merged

        sql_meshes = list(sqlite_data.get("anatomical_meshes", []))
        if sql_meshes:
            sql_keys = {(m.get("organ_id"), m.get("sha256")) for m in sql_meshes}
            extra_json_meshes = [
                m
                for m in data.get("anatomical_meshes", [])
                if isinstance(m, dict) and (m.get("organ_id"), m.get("sha256")) not in sql_keys
            ]
            data["anatomical_meshes"] = sql_meshes + extra_json_meshes

        sql_residuals = list(sqlite_data.get("vvuq_residuals", []))
        if len(sql_residuals) > len(data.get("vvuq_residuals", [])):
            data["vvuq_residuals"] = sql_residuals

        sql_ws = sqlite_data.get("latest_world_state")
        json_ws = data.get("latest_world_state")
        if isinstance(sql_ws, dict):
            if not isinstance(json_ws, dict):
                data["latest_world_state"] = sql_ws
            else:
                raw_sql_val = sql_ws.get("timestamp")
                raw_json_val = json_ws.get("timestamp")
                raw_sql_ts = raw_sql_val.strip() if isinstance(raw_sql_val, str) else ""
                raw_json_ts = raw_json_val.strip() if isinstance(raw_json_val, str) else ""
                sql_ts = _to_utc_iso(raw_sql_ts) if raw_sql_ts else ""
                json_ts = _to_utc_iso(raw_json_ts) if raw_json_ts else ""
                if sql_ts > json_ts:
                    data["latest_world_state"] = sql_ws

    def _load_or_init(self, requested_pseudonym: str) -> dict[str, Any]:
        persisted: dict[str, Any] | None = None
        if self.state_file.exists():
            raw_persisted = json.loads(self.state_file.read_text(encoding="utf-8"))
            if not isinstance(raw_persisted, dict):
                raise ValueError(
                    f"Invalid TwinStore JSON root in '{self.state_file.name}': "
                    f"expected JSON object, got {type(raw_persisted).__name__}"
                )
            persisted = raw_persisted
            if self.db_file.exists():
                sqlite_data = self._load_from_sqlite()
                if sqlite_data is not None:
                    self._reconcile_with_sqlite(persisted, sqlite_data)
        elif self.db_file.exists():
            persisted = self._load_from_sqlite()

        now_iso = datetime.now(timezone.utc).isoformat()
        if persisted is not None:
            saved_pseudo = persisted.get("subject_pseudonym")
            if requested_pseudonym == DEFAULT_SUBJECT_PSEUDONYM and saved_pseudo:
                self.subject_pseudonym = str(saved_pseudo)
            else:
                self.subject_pseudonym = requested_pseudonym
                persisted["subject_pseudonym"] = requested_pseudonym
            data = persisted
        else:
            self.subject_pseudonym = requested_pseudonym
            data = {
                "schema_version": "1.0.0",
                "subject_pseudonym": self.subject_pseudonym,
                "coordinate_frame": DEFAULT_COORDINATE_FRAME,
                "clinical_partner": DEFAULT_CLINICAL_PARTNER,
                "created_at": now_iso,
                "updated_at": now_iso,
                "plugin_states": {},
                "system_fidelities": {},
                "anthropometrics": {},
                "observations_count": 0,
                "ingested_sources": [],
                "vvuq_residuals": [],
                "latest_world_state": None,
                "anatomical_meshes": [],
            }

        # Backfill any missing v2 keys on legacy v1 JSON files
        data.setdefault("schema_version", "1.0.0")
        data.setdefault("subject_pseudonym", self.subject_pseudonym)
        data.setdefault("coordinate_frame", DEFAULT_COORDINATE_FRAME)
        data.setdefault("clinical_partner", DEFAULT_CLINICAL_PARTNER)
        data.setdefault("created_at", now_iso)
        data.setdefault("updated_at", now_iso)
        data.setdefault("plugin_states", {})
        data.setdefault("system_fidelities", {})
        data.setdefault("anthropometrics", {})
        data.setdefault("observations_count", 0)
        data.setdefault("ingested_sources", [])
        data.setdefault("vvuq_residuals", [])
        data.setdefault("latest_world_state", None)
        data.setdefault("anatomical_meshes", [])
        return data

    # ------------------------------------------------------------------
    # Existing v1 Registry & Persistence API (preserved verbatim)
    # ------------------------------------------------------------------

    def hydrate_registry(self, registry: BioPluginRegistry) -> None:
        """Restore calibrated plugin parameters and fidelity levels into a live BioPluginRegistry."""
        saved_plugins = self.data.get("plugin_states", {})
        for plugin in registry.ordered_plugins():
            pid = plugin.metadata.plugin_id
            if pid in saved_plugins:
                plugin.load_state(saved_plugins[pid])

    def snapshot_registry(
        self,
        registry: BioPluginRegistry,
        latest_state: WorldState | None = None,
    ) -> None:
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
        """Dual-write manifest state to SQLite and atomically save `twin_state.json`."""
        self._ensure_db()
        now_iso = datetime.now(timezone.utc).isoformat()
        self.data["subject_pseudonym"] = self.subject_pseudonym
        self.data["updated_at"] = now_iso
        payload_text = json.dumps(self.data, indent=2, ensure_ascii=False, allow_nan=False)

        with self._connect() as conn:
            self._upsert_subject_manifest(conn, now_iso=now_iso)

        self.store_dir.mkdir(parents=True, exist_ok=True)
        tmp_path: str | None = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=self.store_dir,
                prefix=".twin_state.",
                suffix=".tmp",
                delete=False,
            ) as tf:
                tmp_path = tf.name
                tf.write(payload_text)
                tf.flush()
            os.replace(tmp_path, self.state_file)
            tmp_path = None
        finally:
            if tmp_path is not None:
                try:
                    os.unlink(tmp_path)
                except OSError:
                    pass
        return self.state_file

    # ------------------------------------------------------------------
    # Interface Contract #1 — Event-Sourced Data Lake v2 Methods
    # ------------------------------------------------------------------

    def has_ingested_sha256(self, source_sha256: str) -> bool:
        """Return True if a source payload with the given SHA-256 was already ingested."""
        if not source_sha256:
            return False
        if self.db_file.exists():
            with self._connect_readonly() as conn:
                if self._table_exists(conn, "ingestion_events"):
                    row = conn.execute(
                        """
                        SELECT 1 FROM ingestion_events
                        WHERE source_sha256 = ? AND status IN ('ingested', 'force_reingested')
                        LIMIT 1
                        """,
                        (source_sha256,),
                    ).fetchone()
                    if row is not None:
                        return True
        for entry in self.data.get("ingested_sources", []):
            if isinstance(entry, dict) and entry.get("sha256") == source_sha256:
                return True
        return False

    def _append_observations(
        self,
        observations: list[NormalizedObservation],
        *,
        source_name: str,
        source_sha256: str,
        adapter: str = "generic",
        status: str = "ingested",
    ) -> list[NormalizedObservation]:
        """Insert unique observations into SQLite, log ingestion event, and return newly inserted ones."""
        # Validate all numeric observation values upfront (atomically reject NaN/Inf/bool)
        validated_values: list[float] = []
        for obs in observations:
            if isinstance(obs.value, bool):
                raise ValueError(
                    f"Invalid boolean observation value for metric '{obs.metric}': {obs.value!r}"
                )
            try:
                val_f = float(obs.value)
            except (TypeError, ValueError) as exc:
                raise ValueError(
                    f"Invalid non-numeric observation value for metric '{obs.metric}': {obs.value!r}"
                ) from exc
            if not math.isfinite(val_f):
                raise ValueError(
                    f"Non-finite observation value for metric '{obs.metric}': {obs.value!r}"
                )
            validated_values.append(val_f)

        self._ensure_db()
        now_iso = datetime.now(timezone.utc).isoformat()
        modalities = sorted({obs.modality for obs in observations if obs.modality})
        modality_summary = ",".join(modalities) if modalities else "unknown"

        newly_inserted: list[NormalizedObservation] = []
        with self._connect() as conn:
            for obs, val_f in zip(observations, validated_values):
                dedup_hash = _observation_dedup_hash(self.subject_pseudonym, obs)
                event_id = f"obs-{dedup_hash[:16]}"
                cursor = conn.execute(
                    """
                    INSERT INTO observations (
                        event_id, dedup_hash, subject_pseudonym, observed_at, observed_at_utc,
                        metric, value, unit, modality, loinc_code, source, measurement_std,
                        metadata_json, source_sha256, ingested_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(dedup_hash) DO NOTHING
                    """,
                    (
                        event_id,
                        dedup_hash,
                        self.subject_pseudonym,
                        obs.observed_at,
                        _to_utc_iso(obs.observed_at),
                        obs.metric,
                        val_f,
                        obs.unit,
                        obs.modality,
                        obs.loinc_code,
                        obs.source,
                        obs.measurement_std,
                        json.dumps(obs.metadata, ensure_ascii=False, sort_keys=True),
                        source_sha256,
                        now_iso,
                    ),
                )
                if cursor.rowcount > 0:
                    newly_inserted.append(obs)

            conn.execute(
                """
                INSERT INTO ingestion_events (
                    source_name, source_sha256, adapter, modality,
                    observations_count, status, ingested_at, metadata_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    source_name,
                    source_sha256,
                    adapter,
                    modality_summary,
                    len(newly_inserted),
                    status,
                    now_iso,
                    json.dumps(
                        {
                            "submitted_observations": len(observations),
                            "deduplicated_observations": len(observations) - len(newly_inserted),
                        },
                        ensure_ascii=False,
                    ),
                ),
            )
            total_cnt = conn.execute("SELECT COUNT(*) AS cnt FROM observations").fetchone()
            self.data["observations_count"] = int(total_cnt["cnt"]) if total_cnt else 0

        # Track observed anthropometrics for manifest export
        anthro = self.data.setdefault("anthropometrics", {})
        for obs in newly_inserted:
            if obs.metric == "height_cm" and 50.0 <= float(obs.value) <= 260.0:
                anthro["height_cm"] = float(obs.value)
            elif obs.metric == "body_mass_kg" and 10.0 <= float(obs.value) <= 300.0:
                anthro["mass_kg"] = float(obs.value)

        self.data.setdefault("ingested_sources", []).append(
            {
                "source": source_name,
                "sha256": source_sha256,
                "adapter": adapter,
                "modality": modality_summary,
                "observations": len(newly_inserted),
                "ingested_at": now_iso,
            }
        )
        self.data["updated_at"] = now_iso
        return newly_inserted

    def append_observations(
        self,
        observations: list[NormalizedObservation],
        *,
        source_name: str,
        source_sha256: str,
        adapter: str = "generic",
    ) -> int:
        """Append deduplicated observations to SQLite and return count of newly inserted rows."""
        inserted = self._append_observations(
            observations,
            source_name=source_name,
            source_sha256=source_sha256,
            adapter=adapter,
            status="ingested",
        )
        return len(inserted)

    def query_observations(
        self,
        *,
        metric: str | None = None,
        modality: str | None = None,
        since: str | None = None,
        until: str | None = None,
        limit: int | None = None,
    ) -> list[NormalizedObservation]:
        """Query longitudinal observations in chronological UTC order."""
        if limit is not None:
            if isinstance(limit, bool):
                raise ValueError(f"limit must be an integer or None, got {limit!r}")
            if int(limit) <= 0:
                return []
        if not self.db_file.exists():
            return []
        clauses: list[str] = []
        params: list[Any] = []
        if metric is not None:
            clauses.append("metric = ?")
            params.append(metric)
        if modality is not None:
            clauses.append("modality = ?")
            params.append(modality)
        if since is not None:
            clauses.append("observed_at_utc >= ?")
            params.append(_to_utc_iso(since))
        if until is not None:
            clauses.append("observed_at_utc <= ?")
            params.append(_to_utc_iso(until))

        sql = "SELECT * FROM observations"
        if clauses:
            sql += " WHERE " + " AND ".join(clauses)
        sql += " ORDER BY observed_at_utc ASC, id ASC"
        if limit is not None:
            sql += " LIMIT ?"
            params.append(min(int(limit), (1 << 63) - 1))

        with self._connect_readonly() as conn:
            if not self._table_exists(conn, "observations"):
                return []
            rows = conn.execute(sql, params).fetchall()
        return [self._row_to_observation(r) for r in rows]

    def record_vvuq_residual(
        self,
        observed_at: str,
        metric: str,
        predicted: float,
        actual: float,
        *,
        ci90_low: float | None = None,
        ci90_high: float | None = None,
        ci95_low: float | None = None,
        ci95_high: float | None = None,
        epistemic_std: float | None = None,
        aleatoric_std: float | None = None,
        source_sha256: str = "",
    ) -> None:
        """Persist a VVUQ forecast-vs-actual residual in both SQLite and JSON history."""
        pred_f = _require_finite_float("predicted", predicted)
        act_f = _require_finite_float("actual", actual)
        ci90_lo = _optional_finite_float("ci90_low", ci90_low)
        ci90_hi = _optional_finite_float("ci90_high", ci90_high)
        ci95_lo = _optional_finite_float("ci95_low", ci95_low)
        ci95_hi = _optional_finite_float("ci95_high", ci95_high)
        epi_f = _optional_finite_float("epistemic_std", epistemic_std)
        ale_f = _optional_finite_float("aleatoric_std", aleatoric_std)
        diff = abs(act_f - pred_f)
        if not math.isfinite(diff):
            raise ValueError(f"Residual abs_error overflows to non-finite for metric '{metric}'")
        abs_err = round(diff, 4)

        self._ensure_db()
        within_90: bool | None = None
        if ci90_lo is not None and ci90_hi is not None:
            within_90 = ci90_lo <= act_f <= ci90_hi
        within_95: bool | None = None
        if ci95_lo is not None and ci95_hi is not None:
            within_95 = ci95_lo <= act_f <= ci95_hi
        logged_at = datetime.now(timezone.utc).isoformat()

        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO vvuq_residuals (
                    observed_at, observed_at_utc, metric, predicted, actual, abs_error,
                    ci90_low, ci90_high, within_ci90, ci95_low, ci95_high, within_ci95,
                    epistemic_std, aleatoric_std, source_sha256, logged_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    observed_at,
                    _to_utc_iso(observed_at),
                    metric,
                    pred_f,
                    act_f,
                    abs_err,
                    ci90_lo,
                    ci90_hi,
                    None if within_90 is None else int(within_90),
                    ci95_lo,
                    ci95_hi,
                    None if within_95 is None else int(within_95),
                    epi_f,
                    ale_f,
                    source_sha256,
                    logged_at,
                ),
            )

        record: dict[str, Any] = {
            "observed_at": observed_at,
            "metric": metric,
            "predicted": pred_f,
            "actual": act_f,
            "abs_error": abs_err,
            "ci90_low": ci90_lo,
            "ci90_high": ci90_hi,
            "within_ci90": within_90,
            "ci95_low": ci95_lo,
            "ci95_high": ci95_hi,
            "within_ci95": within_95,
            "epistemic_std": epi_f,
            "aleatoric_std": ale_f,
            "source_sha256": source_sha256,
            "logged_at": logged_at,
        }
        self.data.setdefault("vvuq_residuals", []).append(record)

    def query_vvuq_residuals(
        self,
        *,
        metric: str | None = None,
        limit: int | None = None,
    ) -> list[dict[str, Any]]:
        """Query VVUQ residuals chronologically; when `limit` is set, returns the latest `limit` rows in ASC order."""
        if limit is not None:
            if isinstance(limit, bool):
                raise ValueError(f"limit must be an integer or None, got {limit!r}")
            if int(limit) <= 0:
                return []
        if not self.db_file.exists():
            items = list(self.data.get("vvuq_residuals", []))
            if metric is not None:
                items = [r for r in items if isinstance(r, dict) and r.get("metric") == metric]
            if limit is not None:
                lim = int(limit)
                items = [] if lim <= 0 else items[-lim:]
            return items

        params: list[Any] = []
        where_sql = ""
        if metric is not None:
            where_sql = " WHERE metric = ?"
            params.append(metric)

        if limit is not None:
            sql = (
                f"SELECT * FROM (SELECT * FROM vvuq_residuals{where_sql} "
                f"ORDER BY observed_at_utc DESC, id DESC LIMIT ?) "
                f"ORDER BY observed_at_utc ASC, id ASC"
            )
            params.append(min(int(limit), (1 << 63) - 1))
        else:
            sql = f"SELECT * FROM vvuq_residuals{where_sql} ORDER BY observed_at_utc ASC, id ASC"

        with self._connect_readonly() as conn:
            if not self._table_exists(conn, "vvuq_residuals"):
                rows = None
            else:
                rows = conn.execute(sql, params).fetchall()
        if rows is None:
            items = list(self.data.get("vvuq_residuals", []))
            if metric is not None:
                items = [r for r in items if isinstance(r, dict) and r.get("metric") == metric]
            if limit is not None:
                lim = int(limit)
                items = [] if lim <= 0 else items[-lim:]
            return items
        return [self._row_to_residual(r) for r in rows]

    def append_world_state(self, state: WorldState, *, source_sha256: str = "") -> None:
        """Append a WorldState snapshot to the longitudinal SQLite history and update latest state."""
        self._ensure_db()
        state_dict = state.to_dict()
        ts = str(state_dict["timestamp"])
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO world_state_snapshots (
                    timestamp, timestamp_utc, subject_pseudonym, source_sha256, state_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    ts,
                    _to_utc_iso(ts),
                    str(state_dict.get("subject_pseudonym", self.subject_pseudonym)),
                    source_sha256,
                    json.dumps(state_dict, ensure_ascii=False, allow_nan=False),
                    now_iso,
                ),
            )
        self.data["latest_world_state"] = state_dict
        self.data["updated_at"] = now_iso

    def query_state_history(self, *, limit: int = 100) -> list[dict[str, Any]]:
        """Return up to the latest `limit` WorldState snapshots in chronological order."""
        if isinstance(limit, bool):
            raise ValueError(f"limit must be an integer, got {limit!r}")
        if int(limit) <= 0:
            return []
        if not self.db_file.exists():
            latest = self.data.get("latest_world_state")
            return [latest] if isinstance(latest, dict) else []
        with self._connect_readonly() as conn:
            if not self._table_exists(conn, "world_state_snapshots"):
                latest = self.data.get("latest_world_state")
                return [latest] if isinstance(latest, dict) else []
            rows = conn.execute(
                """
                SELECT state_json FROM (
                    SELECT id, timestamp_utc, state_json
                    FROM world_state_snapshots
                    ORDER BY timestamp_utc DESC, id DESC
                    LIMIT ?
                )
                ORDER BY timestamp_utc ASC, id ASC
                """,
                (min(int(limit), (1 << 63) - 1),),
            ).fetchall()
        return [json.loads(r["state_json"]) for r in rows]

    def register_mesh_asset(
        self,
        organ_id: str,
        mesh_path: Path,
        *,
        modality: str = "mri",
        fmt: str | None = None,
        volume_ml: float | None = None,
        fidelity: str = "L2",
        fma_id: str | None = None,
        slot_id: str | None = None,
    ) -> dict[str, Any]:
        """Register a de-identified 3D anatomical surface mesh (.stl/.obj/.glb) for 3D Studio."""
        path = Path(mesh_path)
        if not path.exists() or not path.is_file():
            raise FileNotFoundError(f"Anatomical mesh file not found: {path}")

        resolved = path.resolve()
        suffixes = {s.lower() for s in path.suffixes} | {s.lower() for s in resolved.suffixes}
        if suffixes & _FORBIDDEN_MESH_EXTENSIONS:
            raise ValueError(
                f"Refusing to register raw medical/genomic file '{path.name}' as anatomical mesh "
                "(Zero-PHI policy: only de-identified surface meshes such as .stl/.obj/.glb are allowed)."
            )

        vol_f = _optional_finite_float("volume_ml", volume_ml)

        fidelity_lvl = FidelityLevel(fidelity)
        inferred_fmt = (fmt or path.suffix.lstrip(".")).strip().lower()
        if not inferred_fmt:
            raise ValueError(f"Cannot infer mesh format for '{path.name}'; specify fmt explicitly.")

        resolved_fma_id, resolved_slot_id = _infer_mesh_fma_and_slot(
            organ_id,
            fma_id=fma_id,
            slot_id=slot_id,
        )

        file_sha256 = hashlib.sha256(resolved.read_bytes()).hexdigest()
        registered_at = datetime.now(timezone.utc).isoformat()
        mesh_path_str = str(resolved)

        self._ensure_db()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO anatomical_meshes (
                    organ_id, mesh_path, modality, fmt, sha256, volume_ml, fidelity, fma_id, slot_id, registered_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(organ_id, sha256) DO UPDATE SET
                    mesh_path = excluded.mesh_path,
                    modality = excluded.modality,
                    fmt = excluded.fmt,
                    volume_ml = excluded.volume_ml,
                    fidelity = excluded.fidelity,
                    fma_id = COALESCE(excluded.fma_id, anatomical_meshes.fma_id),
                    slot_id = COALESCE(excluded.slot_id, anatomical_meshes.slot_id),
                    registered_at = excluded.registered_at
                """,
                (
                    organ_id,
                    mesh_path_str,
                    modality,
                    inferred_fmt,
                    file_sha256,
                    vol_f,
                    fidelity_lvl.value,
                    resolved_fma_id,
                    resolved_slot_id,
                    registered_at,
                ),
            )
            persisted = conn.execute(
                "SELECT fma_id, slot_id FROM anatomical_meshes WHERE organ_id = ? AND sha256 = ?",
                (organ_id, file_sha256),
            ).fetchone()
            if persisted is not None:
                resolved_fma_id = persisted["fma_id"]
                resolved_slot_id = persisted["slot_id"]

        record: dict[str, Any] = {
            "organ_id": organ_id,
            "mesh_path": mesh_path_str,
            "modality": modality,
            "fmt": inferred_fmt,
            "sha256": file_sha256,
            "volume_ml": vol_f,
            "fidelity": fidelity_lvl.value,
            "fma_id": resolved_fma_id,
            "slot_id": resolved_slot_id,
            "registered_at": registered_at,
        }
        existing_meshes = [
            m
            for m in self.data.get("anatomical_meshes", [])
            if not (
                isinstance(m, dict)
                and m.get("organ_id") == organ_id
                and m.get("sha256") == file_sha256
            )
        ]
        existing_meshes.append(record)
        self.data["anatomical_meshes"] = existing_meshes
        self.data["updated_at"] = registered_at
        return record

    def list_mesh_assets(self) -> list[dict[str, Any]]:
        """List registered anatomical mesh assets."""
        if self.db_file.exists():
            with self._connect_readonly() as conn:
                if self._table_exists(conn, "anatomical_meshes"):
                    rows = conn.execute(
                        "SELECT * FROM anatomical_meshes ORDER BY organ_id ASC, registered_at DESC"
                    ).fetchall()
                    return [self._row_to_mesh(r) for r in rows]
        out: list[dict[str, Any]] = []
        for m in self.data.get("anatomical_meshes", []):
            if isinstance(m, dict):
                rec = dict(m)
                rec.setdefault("fma_id", None)
                rec.setdefault("slot_id", None)
                out.append(rec)
        return out

    def get_prospective_splits(
        self,
        split_ratio: float = 0.7,
    ) -> tuple[list[NormalizedObservation], list[NormalizedObservation]]:
        """Chronologically split observations into (train_history, prospective_holdout) with zero temporal leakage."""
        if not (0.0 < float(split_ratio) < 1.0):
            raise ValueError(f"split_ratio must be strictly between 0 and 1, got {split_ratio}")
        obs = self.query_observations()
        if len(obs) <= 1:
            return (obs, [])
        cut = max(1, min(len(obs) - 1, int(len(obs) * float(split_ratio))))
        return (obs[:cut], obs[cut:])

    def list_ingested_sources(self) -> list[dict[str, Any]]:
        """List ingested source lineage records, preferring SQLite when available."""
        if self.db_file.exists():
            try:
                with self._connect_readonly() as conn:
                    if self._table_exists(conn, "ingestion_events"):
                        ev_rows = conn.execute(
                            "SELECT source_name, source_sha256, adapter, modality, observations_count, ingested_at "
                            "FROM ingestion_events ORDER BY id ASC"
                        ).fetchall()
                        sql_sources = [
                            {
                                "source": r["source_name"],
                                "sha256": r["source_sha256"],
                                "adapter": r["adapter"],
                                "modality": r["modality"],
                                "observations": int(r["observations_count"]),
                                "ingested_at": r["ingested_at"],
                            }
                            for r in ev_rows
                        ]
                        if sql_sources:
                            return sql_sources
            except sqlite3.Error:
                pass
        return list(self.data.get("ingested_sources", []))

    def _export_manifest(
        self,
        *,
        use_sqlite: bool = True,
        strict_timestamps: bool = False,
    ) -> dict[str, Any]:
        created_at = _ensure_rfc3339(
            str(self.data.get("created_at") or datetime.now(timezone.utc).isoformat()),
            strict=strict_timestamps,
        )
        modalities: list[dict[str, Any]] = []

        used_sqlite_sources = False
        if use_sqlite and self.db_file.exists():
            with self._connect_readonly() as conn:
                if self._table_exists(conn, "ingestion_events"):
                    ev_rows = conn.execute(
                        "SELECT id, source_name, source_sha256, adapter, modality, ingested_at "
                        "FROM ingestion_events ORDER BY id ASC"
                    ).fetchall()
                    used_sqlite_sources = True
                else:
                    ev_rows = []
            if used_sqlite_sources:
                for r in ev_rows:
                    raw_sha = str(r["source_sha256"] or "")
                    sha = (
                        raw_sha
                        if _SHA256_RE.match(raw_sha)
                        else hashlib.sha256(f"{r['source_name']}:{r['id']}".encode("utf-8")).hexdigest()
                    )
                    modalities.append(
                        {
                            "modality_id": f"mod-{r['id']:04d}-{sha[:8]}",
                            "category": _map_manifest_category(str(r["modality"])),
                            "standard": str(r["adapter"] or "generic"),
                            "acquired_at": _ensure_rfc3339(str(r["ingested_at"]), strict=strict_timestamps),
                            "sha256": sha,
                            "deidentified": True,
                        }
                    )
        if not used_sqlite_sources:
            for idx, src in enumerate(self.data.get("ingested_sources", []), start=1):
                if not isinstance(src, dict):
                    continue
                raw_sha = str(src.get("sha256") or "")
                sha = (
                    raw_sha
                    if _SHA256_RE.match(raw_sha)
                    else hashlib.sha256(f"{src.get('source', 'src')}:{idx}".encode("utf-8")).hexdigest()
                )
                modalities.append(
                    {
                        "modality_id": f"mod-{idx:04d}-{sha[:8]}",
                        "category": _map_manifest_category(str(src.get("modality", "blood_lab"))),
                        "standard": str(src.get("adapter", "generic")),
                        "acquired_at": _ensure_rfc3339(
                            str(src.get("ingested_at", created_at)),
                            strict=strict_timestamps,
                        ),
                        "sha256": sha,
                        "deidentified": True,
                    }
                )

        manifest: dict[str, Any] = {
            "schema_version": "1.0.0",
            "subject_pseudonym": self.subject_pseudonym,
            "coordinate_frame": str(self.data.get("coordinate_frame", DEFAULT_COORDINATE_FRAME)),
            "created_at": created_at,
            "clinical_partner": str(self.data.get("clinical_partner", DEFAULT_CLINICAL_PARTNER)),
            "modalities": modalities,
        }

        anthro_raw = self.data.get("anthropometrics", {})
        anthro: dict[str, Any] = {}
        if isinstance(anthro_raw, dict):
            h = anthro_raw.get("height_cm")
            if isinstance(h, (int, float)) and not isinstance(h, bool) and 50.0 <= float(h) <= 260.0:
                anthro["height_cm"] = float(h)
            m = anthro_raw.get("mass_kg")
            if isinstance(m, (int, float)) and not isinstance(m, bool) and 10.0 <= float(m) <= 300.0:
                anthro["mass_kg"] = float(m)
            sex = anthro_raw.get("biological_sex")
            if sex in ("female", "male", "other", "unspecified"):
                anthro["biological_sex"] = sex
            by = anthro_raw.get("birth_year")
            if isinstance(by, int) and not isinstance(by, bool) and 1900 <= by <= 2100:
                anthro["birth_year"] = by
        if anthro:
            manifest["anthropometrics"] = anthro

        return manifest

    def export_manifest(self) -> dict[str, Any]:
        """Export a `person_manifest.schema.json`-conformant subject manifest."""
        return self._export_manifest(use_sqlite=self.db_file.exists(), strict_timestamps=False)

    def export_snapshot(self) -> dict[str, Any]:
        """Export a complete, self-contained, Zero-PHI JSON snapshot of the TwinStore."""
        observations = self.query_observations()
        return {
            "manifest": self.export_manifest(),
            "schema_version": str(self.data.get("schema_version", "1.0.0")),
            "subject_pseudonym": self.subject_pseudonym,
            "created_at": self.data.get("created_at"),
            "updated_at": self.data.get("updated_at"),
            "system_fidelities": dict(self.data.get("system_fidelities", {})),
            "plugin_states": dict(self.data.get("plugin_states", {})),
            "observations_count": len(observations) if self.db_file.exists() else int(self.data.get("observations_count", 0)),
            "observations": [
                {
                    "metric": obs.metric,
                    "value": obs.value,
                    "unit": obs.unit,
                    "modality": obs.modality,
                    "observed_at": obs.observed_at,
                    "source": obs.source,
                    "loinc_code": obs.loinc_code,
                    "measurement_std": obs.measurement_std,
                    "metadata": dict(obs.metadata),
                }
                for obs in observations
            ],
            "ingested_sources": self.list_ingested_sources(),
            "vvuq_residuals": self.query_vvuq_residuals(),
            "latest_world_state": self.data.get("latest_world_state"),
            "state_history": self.query_state_history(limit=1000),
            "anatomical_meshes": self.list_mesh_assets(),
            "disclaimer": (
                "Non-diagnostic research digital twin snapshot (Zero-PHI, ALARA-compliant). "
                "Not a medical device or clinical diagnostic instrument."
            ),
        }

    def validate(self) -> list[str]:
        """Validate SQLite integrity, TwinStore manifest, latest WorldState, and biomarker events."""
        errors: list[str] = []

        # 1. SQLite integrity check FIRST so corrupt DBs never crash downstream queries
        sqlite_healthy = False
        if self.db_file.exists():
            try:
                with self._connect_readonly() as conn:
                    res = conn.execute("PRAGMA integrity_check;").fetchone()
                    if res is None or str(res[0]).lower() != "ok":
                        errors.append(
                            f"[sqlite] integrity_check failed: {res[0] if res else 'no result'}"
                        )
                    else:
                        sqlite_healthy = True
            except sqlite3.Error as exc:
                errors.append(f"[sqlite] database error: {exc}")

        # 2. Validate subject manifest (skip SQLite queries if DB is corrupt)
        try:
            manifest = self._export_manifest(use_sqlite=sqlite_healthy, strict_timestamps=True)
            for err in validate_against_schema(manifest, "person_manifest"):
                errors.append(f"[person_manifest] {err}")
        except sqlite3.Error as exc:
            errors.append(f"[sqlite] manifest query error: {exc}")

        # 3. Validate latest world state if present
        latest_ws = self.data.get("latest_world_state")
        if latest_ws is not None:
            if not isinstance(latest_ws, dict):
                errors.append("[world_state] latest_world_state must be a JSON object")
            else:
                for err in validate_against_schema(latest_ws, "world_state"):
                    errors.append(f"[world_state] {err}")

        # 4. Validate all observations projected to biomarker_event.schema.json
        if sqlite_healthy:
            try:
                observations = self.query_observations()
            except sqlite3.Error as exc:
                errors.append(f"[sqlite] observation query error: {exc}")
                observations = []
            for idx, obs in enumerate(observations):
                ev = _observation_to_biomarker_event(
                    self.subject_pseudonym, obs, strict_timestamp=True
                )
                for err in validate_against_schema(ev, "biomarker_event"):
                    errors.append(f"[biomarker_event[{idx}]] {err}")

        return errors

    def replay_events(self) -> list[dict[str, Any]]:
        """Replay the chronological event log across ingestion, observation, VVUQ, and state tables."""
        events: list[tuple[str, int, dict[str, Any]]] = []
        if not self.db_file.exists():
            for idx, src in enumerate(self.data.get("ingested_sources", [])):
                if isinstance(src, dict):
                    ts = str(src.get("ingested_at", ""))
                    events.append(
                        (
                            _to_utc_iso(ts),
                            idx,
                            {
                                "event_type": "ingestion",
                                "timestamp": ts,
                                "source_sha256": str(src.get("sha256", "")),
                                "payload": dict(src),
                            },
                        )
                    )
            events.sort(key=lambda item: (item[0], item[1]))
            return [e[2] for e in events]

        with self._connect_readonly() as conn:
            tables = {
                row[0]
                for row in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                ).fetchall()
            }
            if "ingestion_events" in tables:
                for r in conn.execute("SELECT * FROM ingestion_events ORDER BY id ASC").fetchall():
                    events.append(
                        (
                            _to_utc_iso(r["ingested_at"]),
                            0,
                            {
                                "event_type": "ingestion",
                                "timestamp": r["ingested_at"],
                                "source_sha256": r["source_sha256"],
                                "payload": {
                                    "source_name": r["source_name"],
                                    "adapter": r["adapter"],
                                    "modality": r["modality"],
                                    "observations_count": int(r["observations_count"]),
                                    "status": r["status"],
                                },
                            },
                        )
                    )
            if "observations" in tables:
                for r in conn.execute("SELECT * FROM observations ORDER BY observed_at_utc ASC, id ASC").fetchall():
                    events.append(
                        (
                            r["observed_at_utc"],
                            1,
                            {
                                "event_type": "observation",
                                "timestamp": r["observed_at"],
                                "source_sha256": r["source_sha256"],
                                "payload": {
                                    "event_id": r["event_id"],
                                    "metric": r["metric"],
                                    "value": float(r["value"]),
                                    "unit": r["unit"],
                                    "modality": r["modality"],
                                    "loinc_code": r["loinc_code"],
                                    "source": r["source"],
                                },
                            },
                        )
                    )
            if "vvuq_residuals" in tables:
                for r in conn.execute("SELECT * FROM vvuq_residuals ORDER BY observed_at_utc ASC, id ASC").fetchall():
                    events.append(
                        (
                            r["observed_at_utc"],
                            2,
                            {
                                "event_type": "vvuq_residual",
                                "timestamp": r["observed_at"],
                                "source_sha256": r["source_sha256"],
                                "payload": self._row_to_residual(r),
                            },
                        )
                    )
            if "world_state_snapshots" in tables:
                for r in conn.execute(
                    "SELECT * FROM world_state_snapshots ORDER BY timestamp_utc ASC, id ASC"
                ).fetchall():
                    events.append(
                        (
                            r["timestamp_utc"],
                            3,
                            {
                                "event_type": "world_state",
                                "timestamp": r["timestamp"],
                                "source_sha256": r["source_sha256"],
                                "payload": json.loads(r["state_json"]),
                            },
                        )
                    )

        events.sort(key=lambda item: (item[0], item[1]))
        return [item[2] for item in events]

    def replay_state(self, registry: BioPluginRegistry | None = None) -> WorldState:
        """Pure non-mutating event-sourced replay: rebuild WorldState from stored observations."""
        live_registry = registry or BioPluginRegistry.with_builtin_pack(discover_external=False)
        if self.db_file.exists():
            with self._connect_readonly() as conn:
                if self._table_exists(conn, "observations"):
                    rows = conn.execute(
                        "SELECT * FROM observations ORDER BY id ASC"
                    ).fetchall()
                else:
                    rows = []
            batches: list[list[NormalizedObservation]] = []
            current_sha: str | None = None
            current_batch: list[NormalizedObservation] = []
            for r in rows:
                sha = str(r["source_sha256"])
                obs = self._row_to_observation(r)
                if current_sha is None or sha == current_sha:
                    current_sha = sha
                    current_batch.append(obs)
                else:
                    batches.append(current_batch)
                    current_sha = sha
                    current_batch = [obs]
            if current_batch:
                batches.append(current_batch)

            for batch in batches:
                for plugin in live_registry.ordered_plugins():
                    plugin.assimilate(batch)

        orchestrator = live_registry.build_orchestrator()
        seed_state = WorldState(
            subject_pseudonym=self.subject_pseudonym,
            timestamp=datetime.now(timezone.utc),
        )
        replayed_state, _ = orchestrator.step(seed_state, Intervention())
        return replayed_state

    # ------------------------------------------------------------------
    # Row Deserializers
    # ------------------------------------------------------------------

    @staticmethod
    def _row_to_observation(row: sqlite3.Row) -> NormalizedObservation:
        meta_raw = row["metadata_json"]
        metadata = json.loads(meta_raw) if meta_raw else {}
        return NormalizedObservation(
            metric=str(row["metric"]),
            value=float(row["value"]),
            unit=str(row["unit"]),
            modality=str(row["modality"]),
            observed_at=str(row["observed_at"]),
            source=str(row["source"]),
            loinc_code=row["loinc_code"],
            measurement_std=None if row["measurement_std"] is None else float(row["measurement_std"]),
            metadata=metadata if isinstance(metadata, dict) else {},
        )

    @staticmethod
    def _row_to_residual(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "observed_at": str(row["observed_at"]),
            "metric": str(row["metric"]),
            "predicted": float(row["predicted"]),
            "actual": float(row["actual"]),
            "abs_error": float(row["abs_error"]),
            "ci90_low": None if row["ci90_low"] is None else float(row["ci90_low"]),
            "ci90_high": None if row["ci90_high"] is None else float(row["ci90_high"]),
            "within_ci90": None if row["within_ci90"] is None else bool(row["within_ci90"]),
            "ci95_low": None if row["ci95_low"] is None else float(row["ci95_low"]),
            "ci95_high": None if row["ci95_high"] is None else float(row["ci95_high"]),
            "within_ci95": None if row["within_ci95"] is None else bool(row["within_ci95"]),
            "epistemic_std": None if row["epistemic_std"] is None else float(row["epistemic_std"]),
            "aleatoric_std": None if row["aleatoric_std"] is None else float(row["aleatoric_std"]),
            "source_sha256": str(row["source_sha256"] or ""),
            "logged_at": str(row["logged_at"]),
        }

    @staticmethod
    def _row_to_mesh(row: sqlite3.Row) -> dict[str, Any]:
        cols = set(row.keys())
        raw_fma = row["fma_id"] if "fma_id" in cols else None
        raw_slot = row["slot_id"] if "slot_id" in cols else None
        return {
            "organ_id": str(row["organ_id"]),
            "mesh_path": str(row["mesh_path"]),
            "modality": str(row["modality"]),
            "fmt": str(row["fmt"]),
            "sha256": str(row["sha256"]),
            "volume_ml": None if row["volume_ml"] is None else float(row["volume_ml"]),
            "fidelity": str(row["fidelity"]),
            "fma_id": None if raw_fma is None else str(raw_fma),
            "slot_id": None if raw_slot is None else str(raw_slot),
            "registered_at": str(row["registered_at"]),
        }
