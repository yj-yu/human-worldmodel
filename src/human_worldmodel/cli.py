"""Command-line interface (`hwm`) for human-worldmodel."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sqlite3
import sys
from urllib.error import HTTPError, URLError

from human_worldmodel.core.registry import BodySystemRegistry
from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
from human_worldmodel.dashboard.generator import write_dashboard_html
from human_worldmodel.evolution.arena import EvolutionArena
from human_worldmodel.evolution.optimizer import (
    CounterfactualParetoOptimizer,
    SafetyConstraints,
)
from human_worldmodel.evolution.registry import ModelEvolutionRegistry
from human_worldmodel.evolution.trial import (
    VirtualNof1TrialEngine,
    load_custom_arms_json,
)
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.plugins.sdk import scaffold_plugin, validate_plugin
from human_worldmodel.studio3d.atlas import (
    fetch_atlas_pack,
    inspect_atlas_status,
    verify_atlas_pack,
)
from human_worldmodel.studio3d.server import serve_studio, validate_loopback_host
from human_worldmodel.twin.store import TwinStore
from human_worldmodel.twin.updater import TwinUpdater

FORBIDDEN_EXTENSIONS = {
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

AUDIT_SKIP_DIRS = {".git", ".venv", ".agents"}


def _default_repo_root() -> Path:
    cwd = Path.cwd()
    if (cwd / "configs" / "body_systems_10yr.yaml").exists():
        return cwd
    return Path(__file__).resolve().parents[2]


def _default_store_dir() -> Path:
    return _default_repo_root() / "data" / "private" / "twin_store"


def _store_exists(store_dir: Path) -> bool:
    return (store_dir / "twin_state.json").exists() or (store_dir / "twin_store.sqlite").exists()


def _validate_out_file_path(raw_out: str) -> Path:
    """Validate a CLI ``--out`` JSON file path before running simulations."""
    if not isinstance(raw_out, str) or not raw_out.strip():
        raise ValueError("output path (--out) must be a non-empty file path.")
    if "\x00" in raw_out:
        raise ValueError("output path (--out) contains an invalid NUL byte.")
    seps = (os.sep,) if os.altsep is None else (os.sep, os.altsep)
    if raw_out in (".", "..") or any(
        raw_out.endswith(s) or raw_out.endswith(f"{s}.") or raw_out.endswith(f"{s}..")
        for s in seps
    ):
        raise ValueError(
            f"output path '{raw_out}' refers to a directory; specify a file path."
        )

    out_path = Path(raw_out)
    if out_path.is_symlink() and not out_path.exists():
        raise ValueError(f"output path '{out_path}' is a broken symlink.")
    if out_path.exists() and out_path.is_dir():
        raise ValueError(f"output path '{out_path}' is an existing directory; specify a file path.")

    for ancestor in out_path.parents:
        if ancestor.exists() and not ancestor.is_dir():
            raise ValueError(
                f"invalid output path '{out_path}': ancestor '{ancestor}' exists and is not a directory."
            )
        if ancestor.is_symlink() and not ancestor.exists():
            raise ValueError(
                f"invalid output path '{out_path}': ancestor '{ancestor}' is a broken symlink."
            )
    return out_path


def _write_json_out(out_path: Path, payload_text: str) -> None:
    """Create parent directories and write a UTF-8 JSON report to ``out_path``."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(payload_text, encoding="utf-8")


def cmd_status(args: argparse.Namespace) -> int:
    root = _default_repo_root()
    config_path = Path(args.config) if args.config else root / "configs" / "body_systems_10yr.yaml"
    try:
        registry = BodySystemRegistry.from_yaml(config_path)

        live_fidelities: dict[str, str] = {}
        store_dir = Path(args.store) if getattr(args, "store", None) else _default_store_dir()
        if _store_exists(store_dir):
            store = TwinStore(store_dir)
            live_fidelities = dict(store.data.get("system_fidelities", {}))
    except (FileNotFoundError, ValueError, KeyError, json.JSONDecodeError, OSError, sqlite3.Error) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    meta = registry.metadata
    print(f"=== {meta.get('name', 'human-worldmodel')} | 10-Year Full-Body Digital Twin Status ===")
    print(f"Horizon : {meta.get('start_year')} -> {meta.get('target_year')} ({meta.get('horizon_years')} years)")
    print(f"Partner : {meta.get('clinical_partner')}")
    if live_fidelities:
        print(f"Store   : {store_dir} (live assimilated fidelities loaded)\n")
    else:
        print(f"Readiness (Y10 target): {registry.readiness_ratio('y10') * 100:.1f}%\n")

    print(f"{'System':<24} {'Now':<5} {'Y1':<5} {'Y4':<5} {'Y10':<5} {'Engines'}")
    print("-" * 86)
    for sys_spec in registry.systems:
        now_lvl = live_fidelities.get(sys_spec.id, sys_spec.current_fidelity.value)
        engines = ", ".join(sys_spec.engines)
        print(
            f"{sys_spec.id:<24} "
            f"{now_lvl:<5} "
            f"{sys_spec.target_fidelity_y1.value:<5} "
            f"{sys_spec.target_fidelity_y4.value:<5} "
            f"{sys_spec.target_fidelity_y10.value:<5} "
            f"{engines}"
        )
    return 0


def cmd_plugins(args: argparse.Namespace) -> int:
    plugin_registry = BioPluginRegistry.with_builtin_pack()
    store_dir = Path(args.store) if args.store else _default_store_dir()
    if _store_exists(store_dir):
        try:
            TwinStore(store_dir).hydrate_registry(plugin_registry)
        except (FileNotFoundError, ValueError, KeyError, json.JSONDecodeError, OSError, sqlite3.Error) as exc:
            print(f"Error: failed to load TwinStore '{store_dir}': {exc}", file=sys.stderr)
            return 1

    print("=== Registered Bio-Plugins (Causal Multiscale Execution Order) ===\n")
    print(f"{'Order':<6} {'Plugin ID':<28} {'Fidelity':<9} {'Systems':<34} {'Backend Mode'}")
    print("-" * 110)
    for plugin in plugin_registry.ordered_plugins():
        systems_str = ",".join(plugin.metadata.body_system_ids[:2])
        if len(plugin.metadata.body_system_ids) > 2:
            systems_str += f"+{len(plugin.metadata.body_system_ids) - 2}"
        print(
            f"{plugin.metadata.execution_order:<6} "
            f"{plugin.metadata.plugin_id:<28} "
            f"{plugin.fidelity.value:<9} "
            f"{systems_str:<34} "
            f"{plugin.active_backend_mode()}"
        )
    return 0


def cmd_ingest(args: argparse.Namespace) -> int:
    input_path = Path(args.file)
    if not input_path.exists():
        print(f"Error: file not found: {input_path}", file=sys.stderr)
        return 1
    if not input_path.is_file():
        print(f"Error: input path is not a file: {input_path}", file=sys.stderr)
        return 1

    store_dir = Path(args.store) if args.store else _default_store_dir()
    try:
        store = TwinStore(store_dir, subject_pseudonym=args.subject)
        updater = TwinUpdater(store=store)
        force = bool(getattr(args, "force", False))
        report = updater.ingest_file(input_path, force=force)
    except (ValueError, KeyError, TypeError, json.JSONDecodeError, OSError, sqlite3.Error) as exc:
        print(f"Error: failed to ingest '{input_path}': {exc}", file=sys.stderr)
        return 1

    print(f"=== Twin Auto-Assimilation Report: {report.source_name} ===")
    print(f"SHA-256            : {report.source_sha256[:16]}...")
    if report.duplicate_source_skipped:
        print("Status             : DUPLICATE SOURCE SKIPPED (use --force to re-assimilate)")
    print(f"Observations Parsed: {report.observations_ingested}")
    print(f"VVUQ Residuals Log : {report.vvuq_residuals_logged}")
    print(f"Plugins Updated    : {', '.join(report.plugins_updated.keys()) or 'none'}")
    print("System Fidelities  :")
    for sys_id, lvl in sorted(report.system_fidelities.items()):
        print(f"  - {sys_id:<22}: {lvl}")
    print(f"Saved TwinStore    : {store.state_file}")
    return 0


def cmd_simulate_demo(args: argparse.Namespace) -> int:
    days = args.days
    if isinstance(days, bool) or not isinstance(days, int) or days < 1 or days > 3650:
        print(f"Error: --days must be an integer in [1, 3650], got {days}", file=sys.stderr)
        return 1

    plugin_registry = BioPluginRegistry.with_builtin_pack()
    subject = "SUBJ-SYNTH000001"

    store_dir = Path(args.store) if getattr(args, "store", None) else _default_store_dir()
    try:
        if _store_exists(store_dir):
            store = TwinStore(store_dir)
            store.hydrate_registry(plugin_registry)
            subject = store.subject_pseudonym

        orchestrator = plugin_registry.build_orchestrator()
        initial = WorldState(
            subject_pseudonym=subject,
            timestamp=datetime(2026, 12, 18, 0, 0, tzinfo=timezone.utc),
        )

        sedentary_plan = [
            Intervention(
                exercise_minutes=10,
                exercise_intensity=0.2,
                resistance_load_bw=0.0,
                sleep_hours=6.0,
                carbohydrate_grams=280,
                protein_grams=75,
                stress_index=0.6,
            )
            for _ in range(days)
        ]
        structured_plan = [
            Intervention(
                exercise_minutes=50 if d % 2 == 0 else 25,
                exercise_intensity=0.7 if d % 2 == 0 else 0.35,
                resistance_load_bw=0.6 if d % 2 == 0 else 0.0,
                sleep_hours=8.0,
                carbohydrate_grams=200,
                protein_grams=130,
                stress_index=0.25,
            )
            for d in range(days)
        ]

        results = orchestrator.compare_scenarios(
            initial,
            {
                "sedentary_short_sleep": sedentary_plan,
                "structured_training_recovery": structured_plan,
            },
        )
    except (FileNotFoundError, ValueError, KeyError, json.JSONDecodeError, OSError, sqlite3.Error) as exc:
        print(f"Error: simulation failed: {exc}", file=sys.stderr)
        return 1

    print(f"=== Full 9-Plugin Multiscale Human World Model Simulation ({days} days, {subject}) ===\n")
    for name, traj in results.items():
        s = traj[-1].state
        print(f"[{name}]")
        print(f"  Peak Knee JRF (BW)          : {s.get_metric(ScaleLevel.MUSCULOSKELETAL, 'peak_knee_jrf_bw')}")
        print(f"  L4-L5 Disc Stress (MPa)     : {s.get_metric(ScaleLevel.TISSUE_FEM, 'l4_l5_disc_von_mises_mpa')}")
        print(f"  Structural Injury Risk      : {s.get_metric(ScaleLevel.TISSUE_FEM, 'structural_injury_risk_index')}")
        print(f"  CNS Fatigue Index           : {s.get_metric(ScaleLevel.NEURAL, 'cns_fatigue_index')}")
        print(f"  HRV RMSSD (ms)              : {s.get_metric(ScaleLevel.PHYSIOLOGY, 'hrv_rmssd_ms')}")
        print(f"  Resting HR (bpm)            : {s.get_metric(ScaleLevel.PHYSIOLOGY, 'resting_hr_bpm')}")
        print(f"  Fasting Glucose (mg/dL)     : {s.get_metric(ScaleLevel.PHYSIOLOGY, 'fasting_glucose_mg_dl')}")
        print(f"  Systemic Inflammation (0-1) : {s.get_metric(ScaleLevel.CELLULAR, 'systemic_inflammation_index')}")
        print(f"  Whole-Body Resilience (0-100): {s.get_metric(ScaleLevel.PHYSIOLOGY, 'whole_body_resilience_score')}")
        print(f"  Biological Aging Pace       : {s.get_metric(ScaleLevel.PHYSIOLOGY, 'biological_aging_pace')}x\n")
    return 0


def cmd_evolution(args: argparse.Namespace) -> int:
    root = _default_repo_root()
    cfg_arg = getattr(args, "config", None)
    cfg = Path(cfg_arg) if cfg_arg else root / "configs" / "ai_evolution_slots.yaml"
    if not cfg.exists():
        print(f"Error: evolution config not found: {cfg}", file=sys.stderr)
        return 1
    try:
        evo = ModelEvolutionRegistry.from_yaml(cfg)
    except Exception as exc:  # noqa: BLE001
        print(f"Error: failed to load evolution config '{cfg}': {exc}", file=sys.stderr)
        return 1
    print(f"=== AI Model Evolution Slots ({evo.policy.get('horizon', '2026-2036')}) ===")
    print(f"Rule: {evo.policy.get('promotion_rule', '')}\n")
    for slot in evo.slots:
        print(f"- [{slot.slot_id}] ({slot.plugin_id})")
        print(f"    Capability : {slot.capability}")
        print(f"    Active     : {slot.active_model}")
        print(f"    VVUQ Target: {slot.benchmark_metric} -> {slot.target_threshold}")
    return 0


def _safe_resolve(path: Path) -> Path | None:
    try:
        return path.resolve(strict=False)
    except (RuntimeError, OSError):
        try:
            return Path(os.readlink(path))
        except OSError:
            return None


def cmd_audit_repo(args: argparse.Namespace) -> int:
    raw_root = Path(args.root) if args.root else _default_repo_root()
    if not raw_root.exists() and not raw_root.is_symlink():
        print(f"Error: audit root path does not exist: {raw_root}", file=sys.stderr)
        return 1
    if not raw_root.is_dir():
        resolved_root = _safe_resolve(raw_root)
        suffixes = {s.lower() for s in raw_root.suffixes}
        if resolved_root is not None:
            suffixes |= {s.lower() for s in resolved_root.suffixes}
        if suffixes & FORBIDDEN_EXTENSIONS:
            print("PHI/MEDICAL DATA GUARD FAILED! Forbidden clinical/genomic files detected:")
            print(f"  - {raw_root}")
            return 1
        print(f"Error: audit root must be a directory, got file: {raw_root}", file=sys.stderr)
        return 1

    root = raw_root.resolve()
    violations: list[Path] = []
    for path in root.rglob("*"):
        rel_parts = path.relative_to(root).parts
        if any(part in AUDIT_SKIP_DIRS for part in rel_parts):
            continue
        if path.is_file() or path.is_symlink():
            suffixes = {s.lower() for s in path.suffixes}
            if path.is_symlink():
                resolved_target = _safe_resolve(path)
                if resolved_target is not None:
                    suffixes |= {s.lower() for s in resolved_target.suffixes}
            if suffixes & FORBIDDEN_EXTENSIONS:
                violations.append(path)

    if violations:
        print("PHI/MEDICAL DATA GUARD FAILED! Forbidden clinical/genomic files detected:")
        for v in violations:
            print(f"  - {v}")
        return 1

    print("PHI/MEDICAL DATA GUARD PASSED: zero clinical/genomic raw files found in repository tree.")
    return 0


def cmd_store_inspect(args: argparse.Namespace) -> int:
    store_dir = Path(args.store) if args.store else _default_store_dir()
    try:
        store = TwinStore(store_dir)
        all_obs = store.query_observations(metric=args.metric, modality=args.modality)
        if args.limit is None:
            preview_obs = all_obs
        elif args.limit <= 0:
            preview_obs = []
        else:
            preview_obs = all_obs[-args.limit :]
        vvuq_rows = store.query_vvuq_residuals()
        state_history = store.query_state_history(limit=1000)
        meshes = store.list_mesh_assets()
        sources = store.list_ingested_sources()
        fidelities = dict(store.data.get("system_fidelities", {}))
    except (FileNotFoundError, ValueError, json.JSONDecodeError, OSError, sqlite3.Error) as exc:
        print(f"Error: failed to inspect TwinStore '{store_dir}': {exc}", file=sys.stderr)
        return 1

    summary = {
        "subject_pseudonym": store.subject_pseudonym,
        "store_dir": str(store.store_dir),
        "json_exists": store.state_file.exists(),
        "sqlite_exists": store.db_file.exists(),
        "observations_count": len(all_obs) if store.db_file.exists() else int(store.data.get("observations_count", 0)),
        "sources_count": len(sources),
        "vvuq_residuals_count": len(vvuq_rows),
        "state_snapshots_count": len(state_history),
        "anatomical_meshes_count": len(meshes),
        "system_fidelities": fidelities,
        "ingested_sources": sources,
        "observations": [
            {
                "observed_at": o.observed_at,
                "metric": o.metric,
                "value": o.value,
                "unit": o.unit,
                "modality": o.modality,
                "source": o.source,
            }
            for o in preview_obs
        ],
    }

    if args.json:
        print(json.dumps(summary, indent=2, ensure_ascii=False))
        return 0

    print(f"=== TwinStore Inspection: {summary['subject_pseudonym']} ===")
    print(f"Store Dir         : {summary['store_dir']}")
    print(f"Backends          : json={summary['json_exists']}, sqlite={summary['sqlite_exists']}")
    print(f"Observations      : {summary['observations_count']}")
    print(f"Ingested Sources  : {summary['sources_count']}")
    print(f"VVUQ Residuals    : {summary['vvuq_residuals_count']}")
    print(f"State Snapshots   : {summary['state_snapshots_count']}")
    print(f"Anatomical Meshes : {summary['anatomical_meshes_count']}")
    if sources:
        print("Sources Lineage   :")
        for src in sources:
            sha = str(src.get("sha256", ""))[:16]
            print(f"  - {src.get('source', 'unknown')} (sha256={sha}..., obs={src.get('observations', 0)})")
    if fidelities:
        print("System Fidelities :")
        for sys_id, lvl in sorted(fidelities.items()):
            print(f"  - {sys_id:<22}: {lvl}")
    if preview_obs:
        print(f"Recent Observations (showing {len(preview_obs)}):")
        for obs in preview_obs:
            print(f"  - [{obs.observed_at}] {obs.metric} = {obs.value} {obs.unit} ({obs.modality})")
    return 0


def cmd_store_export(args: argparse.Namespace) -> int:
    store_dir = Path(args.store) if args.store else _default_store_dir()
    try:
        out_path = _validate_out_file_path(args.out) if args.out else None
        store = TwinStore(store_dir)
        payload = store.export_manifest() if args.kind == "manifest" else store.export_snapshot()
        serialized = json.dumps(payload, indent=2, ensure_ascii=False, allow_nan=False)
        if out_path is not None:
            _write_json_out(out_path, serialized)
            print(f"Exported {args.kind} to {out_path}")
        else:
            print(serialized)
    except (FileNotFoundError, ValueError, json.JSONDecodeError, OSError, sqlite3.Error) as exc:
        print(f"Error: failed to export TwinStore '{store_dir}': {exc}", file=sys.stderr)
        return 1
    return 0


def cmd_store_validate(args: argparse.Namespace) -> int:
    store_dir = Path(args.store) if args.store else _default_store_dir()
    if not _store_exists(store_dir):
        errors = [f"TwinStore not found in {store_dir} (missing twin_state.json and twin_store.sqlite)"]
        if args.json:
            print(json.dumps({"valid": False, "errors": errors}, indent=2, ensure_ascii=False))
        else:
            print(f"STORE VALIDATION FAILED (1 error(s)):")
            for err in errors:
                print(f"  - {err}")
        return 1

    try:
        errors = TwinStore(store_dir).validate()
    except (json.JSONDecodeError, OSError, ValueError, sqlite3.Error) as exc:
        errors = [f"[store] failed to load TwinStore: {exc}"]
    if not errors:
        if args.json:
            print(json.dumps({"valid": True, "errors": []}, indent=2, ensure_ascii=False))
        else:
            print("STORE VALIDATION PASSED: TwinStore conforms to canonical JSON schemas.")
        return 0

    if args.json:
        print(json.dumps({"valid": False, "errors": errors}, indent=2, ensure_ascii=False))
    else:
        print(f"STORE VALIDATION FAILED ({len(errors)} error(s)):")
        for err in errors:
            print(f"  - {err}")
    return 1


def cmd_plugin_scaffold(args: argparse.Namespace) -> int:
    root = _default_repo_root()
    body_cfg = root / "configs" / "body_systems_10yr.yaml"
    try:
        result = scaffold_plugin(
            args.name,
            out_dir=args.out,
            scale=args.scale,
            body_systems=args.body_system,
            execution_order=args.order,
            temporal_tier=args.temporal_tier,
            body_systems_config=body_cfg if body_cfg.exists() else None,
            overwrite=bool(args.overwrite),
        )
    except (ValueError, FileExistsError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    print(f"=== Scaffolded BioPlugin: {result.plugin_id} ({result.class_name}) ===")
    print(f"Output Dir : {result.output_dir}")
    for path in result.files_created:
        print(f"  - {path}")
    print("\nNext steps:")
    print(f"  1. Validate : hwm plugin validate {result.output_dir}")
    print(f"  2. Test     : pytest -v {result.test_file}")
    return 0


def cmd_plugin_validate(args: argparse.Namespace) -> int:
    root = _default_repo_root()
    if args.config:
        cfg = Path(args.config)
        if not cfg.exists():
            err_msg = f"Body systems config not found: {cfg}"
            if args.json:
                print(
                    json.dumps(
                        {
                            "target": str(args.target),
                            "passed": False,
                            "checks": [],
                            "errors": [err_msg],
                        },
                        indent=2,
                        ensure_ascii=False,
                        allow_nan=False,
                    )
                )
            else:
                print(f"Error: {err_msg}", file=sys.stderr)
            return 1
        body_cfg: Path | None = cfg
    else:
        default_cfg = root / "configs" / "body_systems_10yr.yaml"
        body_cfg = default_cfg if default_cfg.exists() else None

    try:
        report = validate_plugin(args.target, body_systems_config=body_cfg)
    except Exception as exc:  # noqa: BLE001
        err_msg = f"Failed to validate plugin '{args.target}': {type(exc).__name__}: {exc}"
        if args.json:
            print(
                json.dumps(
                    {
                        "target": str(args.target),
                        "passed": False,
                        "checks": [],
                        "errors": [err_msg],
                    },
                    indent=2,
                    ensure_ascii=False,
                    allow_nan=False,
                )
            )
        else:
            print(f"Error: {err_msg}", file=sys.stderr)
        return 1

    if args.json:
        print(json.dumps(report.to_dict(), indent=2, ensure_ascii=False, allow_nan=False))
        return 0 if report.passed else 1

    status_label = "PASSED" if report.passed else "FAILED"
    print(f"=== BioPlugin SDK Validation: {status_label} ===")
    print(f"Target     : {report.target} ({report.target_kind})")
    if report.plugin_id:
        print(f"Plugin ID  : {report.plugin_id} ({report.class_name})")
    print("Checks     :")
    shown_errors: set[str] = set()
    for chk in report.checks:
        mark = "PASS" if chk.passed else "FAIL"
        print(f"  [{mark}] {chk.name:<22} - {chk.details}")
        for err in chk.errors:
            shown_errors.add(err)
            print(f"         * {err}")
    top_level_errors = [err for err in report.errors if err not in shown_errors]
    if top_level_errors:
        print("Errors     :")
        for err in top_level_errors:
            print(f"  - {err}")
    return 0 if report.passed else 1


def cmd_evolution_benchmark(args: argparse.Namespace) -> int:
    out_path: Path | None = None
    raw_out = getattr(args, "out", None)
    if raw_out is not None:
        try:
            out_path = _validate_out_file_path(raw_out)
        except (ValueError, OSError) as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 1

    root = _default_repo_root()
    cfg_arg = getattr(args, "config", None)
    cfg = Path(cfg_arg) if cfg_arg else root / "configs" / "ai_evolution_slots.yaml"
    if not cfg.exists():
        print(f"Error: evolution config not found: {cfg}", file=sys.stderr)
        return 1

    try:
        arena = EvolutionArena(config_path=cfg)
        report = arena.run_benchmark(
            slot_id=args.slot,
            store_dir=args.store,
            challenger=args.challenger,
            seed=args.seed,
        )
    except Exception as exc:  # noqa: BLE001
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    payload = report.to_dict()
    serialized = json.dumps(payload, indent=2, ensure_ascii=False, allow_nan=False)
    if out_path is not None:
        try:
            _write_json_out(out_path, serialized)
        except OSError as exc:
            print(f"Error: failed to write output file '{out_path}': {exc}", file=sys.stderr)
            return 1

    if getattr(args, "json", False):
        print(serialized)
        return 0

    print(f"=== AI Evolution Champion-Challenger Arena ({report.policy_horizon}, seed={report.seed}) ===")
    print(f"Subject : {report.subject_pseudonym} | Reproducibility SHA-256: {report.reproducibility_hash[:16]}...")
    print(
        f"{'Slot':<24} {'Metric':<30} {'Champ':>9} {'Chall':>9} {'CI90%':>7} {'Safe':<6} {'Decision'}"
    )
    print("-" * 108)
    for d in report.decisions:
        safe_str = "PASS" if d.challenger.passed_safety else "VETO"
        dec_str = "PROMOTED" if d.promoted else "REJECTED"
        print(
            f"{d.slot_id:<24} "
            f"{d.champion.slot_metric_name:<30} "
            f"{d.champion.slot_metric_value:>9.4f} "
            f"{d.challenger.slot_metric_value:>9.4f} "
            f"{d.challenger.metrics.ci90_coverage_pct:>6.1f}% "
            f"{safe_str:<6} "
            f"{dec_str}"
        )
    summary = report.summary
    print(
        f"\nSummary : {summary['promoted_count']}/{summary['total_slots']} promoted, "
        f"{summary['safety_veto_count']} safety veto(s), "
        f"{summary['slots_meeting_target']}/{summary['total_slots']} meeting target"
    )
    if args.out:
        print(f"Report  : {args.out}")
    print(f"Notice  : {report.non_diagnostic_disclaimer}")
    return 0


def cmd_optimize(args: argparse.Namespace) -> int:
    out_path: Path | None = None
    raw_out = getattr(args, "out", None)
    if raw_out is not None:
        try:
            out_path = _validate_out_file_path(raw_out)
        except (ValueError, OSError) as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 1

    try:
        constraints = SafetyConstraints(
            max_injury_risk=args.max_injury_risk,
            max_postprandial_glucose_mg_dl=args.max_postprandial,
            max_sbp_mmhg=args.max_sbp,
            min_glucose_nadir_mg_dl=args.min_glucose_nadir,
        )
        optimizer = CounterfactualParetoOptimizer(store_dir=args.store)
        report = optimizer.optimize(
            days=args.days,
            budget=args.budget,
            seed=args.seed,
            constraints=constraints,
        )
    except (ValueError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    payload = report.to_dict()
    serialized = json.dumps(payload, indent=2, ensure_ascii=False, allow_nan=False)
    if out_path is not None:
        try:
            _write_json_out(out_path, serialized)
        except OSError as exc:
            print(f"Error: failed to write output file '{out_path}': {exc}", file=sys.stderr)
            return 1

    if getattr(args, "json", False):
        print(serialized)
        return 0

    print(
        f"=== Counterfactual Multi-Objective Pareto Optimization "
        f"({report.days}d, budget={report.budget}, seed={report.seed}) ==="
    )
    print(f"Subject : {report.subject_pseudonym} | Status: {report.status}")
    print(f"Feasible: {report.feasible_count}/{report.evaluations_completed} | Front Size: {len(report.pareto_front)}")
    print(f"SHA-256 : {report.reproducibility_hash}")
    if not report.pareto_front:
        print("Result  : 0 feasible solutions under current safety constraints (no solutions fabricated).")
        top_viol = sorted(
            ((k, v) for k, v in report.infeasibility_summary.items() if v > 0),
            key=lambda kv: -kv[1],
        )
        if top_viol:
            print("Violated constraints: " + ", ".join(f"{k}={v}" for k, v in top_viol))
    else:
        print(
            f"\n{'#':<3} {'Resil':>7} {'Aging':>7} {'InjRisk':>8} "
            f"{'ExMin':>6} {'ResBW':>6} {'Sleep':>6} {'Carb':>6} {'Prot':>6}"
        )
        print("-" * 68)
        for idx, sol in enumerate(report.pareto_front[:10], start=1):
            p = sol.protocol
            o = sol.objectives
            print(
                f"{idx:<3} "
                f"{o['whole_body_resilience_score']:>7.2f} "
                f"{o['biological_aging_pace']:>7.4f} "
                f"{o['structural_injury_risk_index']:>8.4f} "
                f"{p['exercise_minutes']:>6.1f} "
                f"{p['resistance_load_bw']:>6.2f} "
                f"{p['sleep_hours']:>6.2f} "
                f"{p['carbohydrate_grams']:>6.1f} "
                f"{p['protein_grams']:>6.1f}"
            )
    if args.out:
        print(f"\nReport  : {args.out}")
    print(f"ALARA   : {report.alara_note}")
    print(f"Notice  : {report.disclaimer}")
    return 0


def cmd_cohort(args: argparse.Namespace) -> int:
    """Synthetic recruitment only. Never opens a personal store."""
    try:
        from human_worldmodel.trials.report import cohort, describe
    except ModuleNotFoundError as exc:
        if exc.name != "numpy":
            raise
        print("Install human-worldmodel[forecast] for synthetic trials", file=sys.stderr)
        return 1
    try:
        report = cohort(
            n=args.n, seed=args.seed, low=args.min_age, high=args.max_age,
            female_share=args.female_share, mix=args.mix or args.group, mode=args.mode,
            mg=args.mg, weeks=args.weeks, background=args.background, smoking=args.smoking,
            variable=not args.fixed_effects, measured=args.direct_fpg, arms=args.arms,
            scheme=args.scheme, sd=args.sd, draw=args.draw,
            preset=args.screen, reported=args.reported, open_bmi=args.open_bmi,
            intersections=args.intersections, target=args.target, drift=args.drift,
            filters={
                k: v for k in ("age", "bmi", "egfr", "a1c", "fpg", "duration")
                if (v := getattr(args, "screen_" + k)) is not None
            } or None,
        )
    except (TypeError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(report, allow_nan=False, indent=2) if args.json else describe(report))
    return 0


def cmd_trial(args: argparse.Namespace) -> int:
    out_path: Path | None = None
    raw_out = getattr(args, "out", None)
    if raw_out is not None:
        try:
            out_path = _validate_out_file_path(raw_out)
        except (ValueError, OSError) as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 1

    try:
        arms_arg = str(args.arms).strip()
        arm_path = Path(arms_arg)
        if arms_arg.lower().endswith(".json") or arm_path.is_file():
            arm_specs: list[object] = list(load_custom_arms_json(arm_path))
        else:
            arm_specs = [part.strip() for part in arms_arg.split(",") if part.strip()]

        engine = VirtualNof1TrialEngine(store_dir=args.store)
        report = engine.run_trial(
            arm_specs,  # type: ignore[arg-type]
            days=args.days,
            n_draws=args.draws,
            design=args.design,
            seed=args.seed,
        )
    except (ValueError, KeyError, TypeError, FileNotFoundError, json.JSONDecodeError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    payload = report.to_dict()
    serialized = json.dumps(payload, indent=2, ensure_ascii=False, allow_nan=False)
    if out_path is not None:
        try:
            _write_json_out(out_path, serialized)
        except OSError as exc:
            print(f"Error: failed to write output file '{out_path}': {exc}", file=sys.stderr)
            return 1

    if getattr(args, "json", False):
        print(serialized)
        return 0

    print(
        f"=== Virtual N-of-1 Clinical Trial ({report.design.upper()}, "
        f"{report.days}d, {report.n_draws} posterior draws, seed={report.seed}) ==="
    )
    print(f"Subject  : {report.subject_pseudonym} | Reference Arm: {report.reference_arm_id}")
    print(f"Primary  : {report.primary_endpoint} | SHA-256: {report.reproducibility_hash[:16]}...\n")
    print(f"{'Arm':<28} {'Primary Mean':>13} {'90% CI':>21} {'AE Rate':>9}")
    print("-" * 76)
    for arm_id in report.arm_ids:
        arm_data = report.arms[arm_id]
        ep = arm_data["endpoints"][report.primary_endpoint]
        ci_lo, ci_hi = ep["window_ci90"]
        print(
            f"{arm_id:<28} {ep['window_mean']:>13.3f} "
            f"[{ci_lo:>8.3f}, {ci_hi:>8.3f}] "
            f"{arm_data['adverse_event_rate'] * 100:>8.1f}%"
        )

    print("\nPaired Comparisons vs Reference:")
    for comp in report.comparisons:
        print(
            f"  - {comp.arm_id} vs {comp.reference_arm_id}: "
            f"ATE={comp.ate_mean:+.3f} (90% CI [{comp.ate_ci90[0]:+.3f}, {comp.ate_ci90[1]:+.3f}]), "
            f"P(superiority)={comp.prob_superiority * 100:.1f}%"
        )
        if comp.crossover_periods:
            periods_str = ", ".join(
                f"{k}={v['post_washout_mean']:.2f}" for k, v in comp.crossover_periods.items()
            )
            print(f"    ABAB Periods (post-washout): {periods_str}")

    if args.out:
        print(f"\nReport   : {args.out}")
    print(f"ALARA    : {report.alara_note}")
    print(f"Notice   : {report.disclaimer}")
    return 0


def _validate_dir_arg(raw_dir: str | None, *, flag_name: str = "--dir") -> Path | None:
    """Validate an optional CLI directory path argument before passing to backend."""
    if raw_dir is None:
        return None
    if not isinstance(raw_dir, str) or not raw_dir.strip():
        raise ValueError(f"{flag_name} must be a non-empty directory path.")
    if "\x00" in raw_dir:
        raise ValueError(f"{flag_name} contains an invalid NUL byte.")
    path = Path(raw_dir)
    try:
        resolved = path.expanduser().resolve()
    except (OSError, RuntimeError) as exc:
        raise ValueError(f"{flag_name} contains a symlink loop or unreadable path.") from exc
    if resolved.exists() and not resolved.is_dir():
        raise ValueError(f"{flag_name} '{path}' exists and is not a directory.")
    return path


def cmd_studio(args: argparse.Namespace) -> int:
    try:
        host = validate_loopback_host(args.host)
        atlas_dir = _validate_dir_arg(getattr(args, "atlas_dir", None), flag_name="--atlas-dir")
    except (ValueError, OSError, RuntimeError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    if isinstance(args.port, bool) or not isinstance(args.port, int) or args.port < 0 or args.port > 65535:
        print(f"Error: --port must be an integer in [0, 65535], got {args.port!r}", file=sys.stderr)
        return 1

    store_dir = Path(args.store) if args.store else _default_store_dir()
    try:
        serve_studio(
            store_dir=store_dir,
            host=host,
            port=args.port,
            open_browser=not bool(args.no_browser),
            atlas_dir=atlas_dir,
        )
    except (ValueError, OSError, RuntimeError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


def cmd_atlas_status(args: argparse.Namespace) -> int:
    try:
        atlas_dir = _validate_dir_arg(getattr(args, "dir", None), flag_name="--dir")
        status = inspect_atlas_status(atlas_dir)
    except (ValueError, OSError, RuntimeError, KeyError, json.JSONDecodeError) as exc:
        if getattr(args, "json", False):
            print(json.dumps({"available": False, "error": str(exc)}, indent=2, ensure_ascii=False, allow_nan=False))
        else:
            print(f"Error: {exc}", file=sys.stderr)
        return 1

    if getattr(args, "json", False):
        print(json.dumps(status, indent=2, ensure_ascii=False, allow_nan=False))
        return 0

    print("=== BodyParts3D 4.0 Reference Anatomy Atlas Status ===")
    print(f"Available   : {status.get('available', False)} (complete={status.get('complete', False)})")
    print(f"Atlas Dir   : {status.get('atlas_dir_name', 'bodyparts3d')}")
    print(f"Manifest    : {status.get('manifest_exists', False)}")
    print(f"Chunks      : {status.get('chunks_present', 0)}/{status.get('chunks_expected', 15)}")
    print(f"Total Bytes : {status.get('total_bytes', 0):,}")
    print(
        f"Inventory   : {status.get('mesh_count', 0)} meshes, "
        f"{status.get('concept_count', 0)} FMA concepts, "
        f"{status.get('systems_count', 0)} systems"
    )
    print(f"License     : {status.get('license', 'CC BY 4.0')}")
    print(f"Attribution : {status.get('attribution_summary', '')}")
    if not status.get("available"):
        print("Install     : hwm atlas fetch")
    return 0


def cmd_atlas_verify(args: argparse.Namespace) -> int:
    try:
        atlas_dir = _validate_dir_arg(getattr(args, "dir", None), flag_name="--dir")
        report = verify_atlas_pack(atlas_dir)
    except (ValueError, OSError, RuntimeError, KeyError, json.JSONDecodeError) as exc:
        if getattr(args, "json", False):
            print(json.dumps({"valid": False, "errors": [str(exc)]}, indent=2, ensure_ascii=False, allow_nan=False))
        else:
            print(f"Error: {exc}", file=sys.stderr)
        return 1

    valid = bool(report.get("valid", False))
    if getattr(args, "json", False):
        print(json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False))
        return 0 if valid else 1

    if valid:
        print(
            "ATLAS VERIFICATION PASSED: "
            f"{report.get('chunks_verified', 0)} chunk(s), "
            f"{report.get('mesh_count', 0)} meshes, "
            f"{report.get('concept_count', 0)} FMA concepts verified."
        )
        return 0

    errors = list(report.get("errors", []))
    print(f"ATLAS VERIFICATION FAILED ({len(errors)} error(s)):")
    for err in errors:
        print(f"  - {err}")
    print(f"Error: atlas verification failed ({len(errors)} error(s)).", file=sys.stderr)
    return 1


def cmd_atlas_fetch(args: argparse.Namespace) -> int:
    try:
        atlas_dir = _validate_dir_arg(getattr(args, "dir", None), flag_name="--dir")
        source_url = getattr(args, "source_url", None)
        if source_url is not None:
            if not isinstance(source_url, str) or not source_url.strip():
                raise ValueError("--source-url must be a non-empty http(s) URL.")
            low_url = source_url.strip().lower()
            if not low_url.startswith(("http://", "https://")) or any(c in source_url for c in ("\x00", "\r", "\n")):
                raise ValueError("--source-url must start with http:// or https:// and contain no control characters.")
        result = fetch_atlas_pack(
            atlas_dir,
            base_url=source_url.strip() if isinstance(source_url, str) else None,
            force=bool(getattr(args, "force", False)),
        )
    except (ValueError, OSError, KeyError, json.JSONDecodeError, URLError, HTTPError, TimeoutError, RuntimeError) as exc:
        if getattr(args, "json", False):
            print(json.dumps({"ok": False, "error": str(exc)}, indent=2, ensure_ascii=False, allow_nan=False))
        else:
            print(f"Error: failed to fetch atlas pack: {exc}", file=sys.stderr)
        return 1

    if getattr(args, "json", False):
        print(json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False))
        return 0

    print("=== BodyParts3D 4.0 Reference Anatomy Atlas Fetch Complete ===")
    print(f"Atlas Dir   : {result.get('atlas_dir_name', 'bodyparts3d')}")
    print(f"Downloaded  : {result.get('downloaded_count', 0)} | Skipped (cached): {result.get('skipped_count', 0)}")
    print(f"Total Bytes : {result.get('total_bytes', 0):,}")
    print(f"Meshes      : {result.get('mesh_count', 0)} | FMA Concepts: {result.get('concept_count', 0)}")
    print(f"Checksums   : {result.get('checksums_file', 'checksums.sha256.json')}")
    print(f"Attribution : {result.get('attribution_summary', '')}")
    return 0


def cmd_dashboard(args: argparse.Namespace) -> int:
    try:
        out_path = _validate_out_file_path(args.out)
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    if isinstance(args.days, bool) or not isinstance(args.days, int) or args.days < 1 or args.days > 90:
        print(f"Error: --days must be an integer in [1, 90], got {args.days!r}", file=sys.stderr)
        return 1

    store_dir = Path(args.store) if args.store else _default_store_dir()
    try:
        dest, payload = write_dashboard_html(
            out_path,
            store_dir=store_dir,
            mode=args.mode,
            days=args.days,
            optimize=bool(args.optimize),
            scenarios_json=args.scenarios_json,
            pareto_json=args.pareto_json,
            benchmark_json=args.benchmark_json,
        )
    except (
        ValueError,
        KeyError,
        TypeError,
        FileNotFoundError,
        json.JSONDecodeError,
        OSError,
        sqlite3.Error,
        RuntimeError,
    ) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    subj = payload.get("subject", {})
    safety = payload.get("safety", {})
    trajectories = payload.get("trajectories", {})
    pareto_front = payload.get("pareto_frontier", [])
    print("=== Live Twin Dashboard Generated (Zero-CDN Standalone HTML) ===")
    print(f"Output    : {dest}")
    print(f"Mode      : {args.mode}")
    print(f"Subject   : {subj.get('subject_pseudonym', 'SUBJ-LOCAL000001')} (store_loaded={subj.get('has_store', False)})")
    print(f"Horizon   : {args.days} days | Scenarios: {len(trajectories)} | Pareto Solutions: {len(pareto_front)}")
    print(f"Drift     : {safety.get('drift_status', 'OK')}")
    print(f"ALARA     : {safety.get('alara_notice', '')}")
    print(f"Notice    : {safety.get('non_diagnostic_notice', '')}")
    return 0


def _build_bio_model_from_store(store_arg: str | None) -> tuple[Any, str]:
    from human_worldmodel.biology.world_model import BiologicalWorldModel

    plugin_registry = BioPluginRegistry.with_builtin_pack(discover_external=False)
    subject = "SUBJ-LOCAL000001"
    store_dir = Path(store_arg) if store_arg else _default_store_dir()
    if (store_dir / "twin_state.json").exists() or (store_dir / "twin_store.sqlite").exists():
        store = TwinStore(store_dir)
        store.hydrate_registry(plugin_registry)
        subject = store.subject_pseudonym
        store.close()
    return BiologicalWorldModel(registry=plugin_registry), subject


def cmd_bio_inspect(args: argparse.Namespace) -> int:
    bio_model, subject = _build_bio_model_from_store(args.store)
    snap = bio_model.evaluate(
        subject_pseudonym=subject,
        days=max(1, int(args.days)),
        chronological_age=float(args.age),
    )
    if args.json:
        print(json.dumps(snap.to_dict(), indent=2, ensure_ascii=False))
        return 0
    print(f"=== Biological World Model Snapshot ({subject}, {args.days}d, age={args.age:.1f}) ===")
    print(f"Dominant Crosstalk Axis : {snap.crosstalk.dominant_axis} ({len(snap.crosstalk.edges)} pathways)")
    print(f"Circadian Alignment     : {snap.circadian.circadian_alignment_score:.3f} (DLMO {snap.circadian.dlmo_hour:.1f}h, CAR {snap.circadian.peak_car_cortisol_ug_dl:.1f} ug/dL)")
    print(f"Endocrine Anabolic/Catab: {snap.endocrine.anabolic_catabolic_ratio:.2f} (HPA gain {snap.endocrine.hpa_feedback_gain:.2f}, RAAS {snap.endocrine.raas_activity_index:.2f})")
    print(f"Mito Bioenergetics      : {snap.hallmarks_aging.mitochondrial_bioenergetics:.3f} | Autophagy: {snap.hallmarks_aging.autophagy_mitophagy_flux:.3f} | Inflammaging: {snap.hallmarks_aging.inflammaging_index:.3f}")
    last_proj = snap.aging_projection_10yr[-1]
    print(f"10-Year Bio-Age Forecast: {last_proj.biological_age_mean:.2f} yr [90% CI {last_proj.biological_age_ci90_low:.2f}..{last_proj.biological_age_ci90_high:.2f}] (chronological {last_proj.chronological_age:.1f})")
    print(f"Notice                  : {snap.safety_notice}")
    return 0


def cmd_bio_crosstalk(args: argparse.Namespace) -> int:
    bio_model, subject = _build_bio_model_from_store(args.store)
    snap = bio_model.evaluate(subject_pseudonym=subject, days=3)
    if args.json:
        print(json.dumps(snap.crosstalk.to_dict(), indent=2, ensure_ascii=False))
        return 0
    print(f"=== Inter-Organ Crosstalk Graph ({len(snap.crosstalk.edges)} pathways, dominant={snap.crosstalk.dominant_axis}) ===")
    for edge in sorted(snap.crosstalk.edges, key=lambda e: e.intensity, reverse=True):
        print(f"  {edge.flux:+.3f} | {edge.source_system:<20} -> {edge.target_system:<20} | {edge.mediator}")
    return 0


def cmd_bio_circadian(args: argparse.Namespace) -> int:
    from human_worldmodel.biology.circadian import CircadianClockEngine

    engine = CircadianClockEngine(habitual_wake_hour=float(args.wake_hour))
    prof = engine.evaluate_day(
        sleep_hours=float(args.sleep_hours),
        stress_index=float(args.stress),
        social_jetlag_hours=float(args.jetlag),
        last_meal_hour=float(args.last_meal_hour),
    )
    if args.json:
        print(json.dumps(prof.to_dict(), indent=2, ensure_ascii=False))
        return 0
    print(f"=== 24-Hour Circadian Master Clock (Wake {prof.wake_hour:.1f}h, DLMO {prof.dlmo_hour:.1f}h) ===")
    print(f"Alignment Score          : {prof.circadian_alignment_score:.3f} (Desynchrony {prof.peripheral_desynchrony_index:.3f})")
    print(f"Peak CAR Cortisol        : {prof.peak_car_cortisol_ug_dl:.2f} ug/dL | Peak Melatonin: {prof.peak_melatonin_pg_ml:.1f} pg/mL")
    print(f"Meal-Timing Glucose Pen. : +{prof.meal_timing_glucose_penalty_mg_dl:.2f} mg/dL")
    return 0


def cmd_bio_pkpd(args: argparse.Namespace) -> int:
    from human_worldmodel.biology.pkpd import PharmacokineticsEngine

    pgx_map: dict[str, str] = {}
    for entry in args.pgx or []:
        if "=" not in entry:
            print(f"Error: --pgx entry must be GENE=PHENOTYPE, got {entry!r}", file=sys.stderr)
            return 1
        gene, pheno = entry.split("=", 1)
        pgx_map[gene.strip().upper()] = pheno.strip().lower()
    engine = PharmacokineticsEngine()
    try:
        res = engine.simulate_dose(
            str(args.compound),
            dose_mg=args.dose_mg,
            dose_hour=float(args.dose_hour),
            body_mass_kg=float(args.mass_kg),
            egfr_ml_min_173m2=float(args.egfr),
            pgx_phenotypes=pgx_map,
        )
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    if args.json:
        print(json.dumps(res.to_dict(), indent=2, ensure_ascii=False))
        return 0
    print(f"=== Research PK/PD Simulation: {res.compound_id} ({res.dose_mg} mg at {res.dose_hour:.1f}h) ===")
    print(f"PGx Gene / Phenotype   : {res.pgx_gene} ({res.pgx_phenotype})")
    print(f"Effective Half-Life    : {res.effective_half_life_hr:.2f} hr")
    print(f"Cmax / Tmax / AUC24    : {res.cmax_mg_l:.4f} mg/L @ {res.tmax_hr:.1f}h | AUC={res.auc_24h_mg_hr_l:.3f} mg*hr/L")
    print(f"Bedtime Residual Effect: {res.bedtime_residual_effect * 100:.1f}% ({res.emax_label})")
    print(f"Notice                 : {res.safety_notice}")
    return 0


def cmd_bio_aging(args: argparse.Namespace) -> int:
    bio_model, subject = _build_bio_model_from_store(args.store)
    snap = bio_model.evaluate(subject_pseudonym=subject, days=7, chronological_age=float(args.age))
    proj = bio_model.aging.project_multi_year(
        chronological_age=float(args.age),
        hallmarks=snap.hallmarks_aging,
        years=int(args.years),
    )
    if args.json:
        print(
            json.dumps(
                {
                    "hallmarks_aging": snap.hallmarks_aging.to_dict(),
                    "projection": [p.to_dict() for p in proj],
                    "safety_notice": snap.safety_notice,
                },
                indent=2,
                ensure_ascii=False,
            )
        )
        return 0
    h = snap.hallmarks_aging
    print(f"=== Hallmarks of Aging & {args.years}-Year Projection ({subject}, {h.fidelity_label}) ===")
    print(f"Aging Pace   : {h.biological_aging_pace:.3f}x | Mito: {h.mitochondrial_bioenergetics:.3f} | Autophagy: {h.autophagy_mitophagy_flux:.3f} | SASP: {h.senescent_sasp_burden:.3f}")
    end_pt = proj[-1]
    print(f"Year +{end_pt.year_offset:<2} BioAge: {end_pt.biological_age_mean:.2f} yr [90% CI {end_pt.biological_age_ci90_low:.2f}..{end_pt.biological_age_ci90_high:.2f}] vs Chronological {end_pt.chronological_age:.1f} yr")
    return 0


def cmd_bio_clinical(args: argparse.Namespace) -> int:
    from human_worldmodel.biology.clinical_indices import ClinicalBiomarkerEngine

    engine = ClinicalBiomarkerEngine()
    snap = engine.evaluate(
        age_years=float(args.age),
        sex=str(args.sex),
        height_cm=float(args.height_cm),
        body_mass_kg=float(args.mass_kg),
        waist_cm=float(args.waist_cm),
        fasting_glucose_mg_dl=float(args.glucose),
        fasting_insulin_uu_ml=float(args.insulin),
        hba1c_pct=float(args.hba1c),
        systolic_bp_mmhg=float(args.sbp),
        diastolic_bp_mmhg=float(args.dbp),
        liver_pdff_pct=float(args.pdff),
        serum_creatinine_mg_dl=float(args.creatinine),
        serum_cystatin_c_mg_l=args.cystatin_c,
        ast_u_l=float(args.ast),
        alt_u_l=float(args.alt),
        platelets_10e9_l=float(args.platelets),
        asmi_kg_m2=float(args.asmi),
        handgrip_kg=float(args.handgrip),
        gait_speed_m_s=float(args.gait_speed),
    )
    if args.json:
        print(json.dumps(snap.to_dict(), indent=2, ensure_ascii=False))
        return 0
    print(f"=== Peer-Reviewed Clinical & Korean/SNUH Indices (age={args.age:.1f}, sex={args.sex}) ===")
    print(f"Renal (CKD-EPI 2021) : eGFR={snap.renal.egfr_ml_min_173m2:.1f} mL/min/1.73m^2 ({snap.renal.equation_used}, KDIGO {snap.renal.kdigo_g_stage})")
    print(f"Hepatic (EASL 2024)  : MRI-PDFF={snap.hepatic_masld.liver_pdff_pct:.1f}% ({snap.hepatic_masld.steatosis_grade}) | FIB-4={snap.hepatic_masld.fib4_score:.2f} ({snap.hepatic_masld.fib4_risk_tier})")
    print(f"Metabolic (HOMA)     : HOMA-IR={snap.metabolic_homa.homa_ir:.2f} ({snap.metabolic_homa.insulin_resistance_tier}) | HOMA-%B={snap.metabolic_homa.homa_beta_pct:.1f}%")
    print(f"KSSO / AWGS 2019     : BMI={snap.korean_body_sarcopenia.bmi_kg_m2:.1f} ({snap.korean_body_sarcopenia.ksso_bmi_category}) | AbdObesity={snap.korean_body_sarcopenia.ksso_abdominal_obesity} | Sarcopenia={snap.korean_body_sarcopenia.awgs_sarcopenia_status}")
    print(f"AHA CKM Stage        : {snap.aha_ckm.stage_label}")
    print(f"Notice               : {snap.safety_notice}")
    return 0


def cmd_bio_evidence(args: argparse.Namespace) -> int:
    from human_worldmodel.biology.evidence import list_medical_references

    refs = list_medical_references(domain=args.domain)
    if args.json:
        print(json.dumps([r.to_dict() for r in refs], indent=2, ensure_ascii=False))
        return 0
    print(f"=== Curated Medical Literature Registry ({len(refs)} primary references) ===")
    for r in refs:
        print(f"  [{r.ref_id}] {r.authors} ({r.year}) — {r.journal} | {r.identifier}")
    return 0


def cmd_bio_train(args: argparse.Namespace) -> int:
    from human_worldmodel.learning import (
        WorldModelTrainer,
        build_dataset_from_twin_store,
        generate_synthetic_subject_episodes,
    )

    trainer = WorldModelTrainer()
    if args.store:
        from human_worldmodel.twin.store import TwinStore

        try:
            with TwinStore(args.store) as store:
                dataset = build_dataset_from_twin_store(store)
        except (OSError, sqlite3.Error, ValueError) as exc:
            print(f"Unable to read observations: {exc}", file=sys.stderr)
            return 2
    else:
        dataset = generate_synthetic_subject_episodes(
            trainer.orchestrator,
            days=max(12, int(args.days)),
            phenotype=str(args.phenotype),
            seed=int(args.seed),
        )

    try:
        predictor, report = trainer.train(
            dataset,
            backend=str(args.backend),
            epochs=int(args.epochs),
            seed=int(args.seed),
        )
    except ValueError as exc:
        print(f"Training unavailable: {exc}", file=sys.stderr)
        return 2
    saved_path: str | None = None
    if args.out:
        saved_path = str(predictor.save(args.out))

    if args.json:
        payload = report.to_dict()
        if saved_path:
            payload["checkpoint_path"] = saved_path
        print(json.dumps(payload, indent=2, ensure_ascii=False))
        return 0

    print(
        f"=== Hybrid World Model Training Report ({report.backend}, {report.phenotype_label}) ==="
    )
    print(
        f"Chronological Split : train={report.train_count} | cal={report.calibration_count} | test={report.test_count}"
    )
    if args.store:
        print("TwinStore measurements only. Daily actions use assumed defaults.")
    if limited := report.fit_diagnostics.get("limited_calibration"):
        print("Limited calibration (empirical maximum only): " + ", ".join(limited))
    if report.mean_mae_improvement_pct is not None:
        print(f"Held-out MAE Gain   : {report.mean_mae_improvement_pct:+.1f}% vs. population physics baseline")
    if report.mean_empirical_coverage_90 is None:
        print("No observed test targets for calibrated metrics.")
    else:
        print(f"Conformal 90% Cov.  : {report.mean_empirical_coverage_90 * 100:.1f}% on observed future days")
    for name, m in report.metrics.items():
        counts = report.observation_counts[name]
        print(f"  Observations (train/cal/test): {counts['train']}/{counts['calibration']}/{counts['test']}")
        print(
            f"  {name:<33} base MAE={m.baseline_mae:5.2f} -> learned MAE={m.hybrid_mae:5.2f} ({m.mae_improvement_pct:+5.1f}%) | cov90={m.empirical_coverage_90*100:4.0f}%"
        )
    if saved_path:
        print(f"Checkpoint Saved    : {saved_path}")
    print(f"Notice              : {report.safety_notice}")
    return 0


def cmd_bio_predict(args: argparse.Namespace) -> int:
    from datetime import datetime, timezone
    from human_worldmodel.core.state import Intervention, WorldState
    from human_worldmodel.learning import (
        HybridWorldModelPredictor,
        WorldModelTrainer,
        generate_synthetic_subject_episodes,
    )

    if args.checkpoint:
        predictor = HybridWorldModelPredictor.load(args.checkpoint)
    else:
        trainer = WorldModelTrainer()
        ds = generate_synthetic_subject_episodes(
            trainer.orchestrator,
            days=60,
            phenotype=str(args.phenotype),
            seed=42,
        )
        predictor, _ = trainer.train(ds, backend=str(args.backend))

    iv = Intervention(
        exercise_minutes=float(args.exercise_min),
        exercise_intensity=0.62,
        resistance_load_bw=0.45,
        sleep_hours=float(args.sleep_hours),
        carbohydrate_grams=float(args.carbs),
        protein_grams=125.0,
        stress_index=float(args.stress),
    )
    seed_state = WorldState(
        subject_pseudonym=predictor.subject_pseudonym,
        timestamp=datetime.now(timezone.utc),
    )
    steps = predictor.rollout(seed_state, [iv] * max(1, min(30, int(args.horizon))))
    if args.json:
        print(
            json.dumps(
                {
                    "backend": predictor.learner.backend_name,
                    "training_summary": predictor.training_summary,
                    "initial_state": "model_defaults",
                    "steps": [s.to_dict() for s in steps],
                },
                indent=2,
                ensure_ascii=False,
            )
        )
        return 0
    last = steps[-1]
    print(f"=== Learned Hybrid World Model {len(steps)}-Day Forecast ({predictor.learner.backend_name}) ===")
    print(f"Epistemic OOD Score : {last.epistemic_ood_score:.3f} (warning={last.ood_warning})")
    print("Forecast starts from the model default state.")
    if limited := predictor.training_summary.get("limited_calibration"):
        print("Limited calibration (empirical maximum only): " + ", ".join(limited))
    for name, d in last.predictions.items():
        print(
            f"  Day {last.day} {name:<32}: {d.hybrid_mean:6.2f} [90% CI {d.ci90_low:6.2f}..{d.ci90_high:6.2f}] (phys={d.physics_mean:.2f}, res={d.learned_residual:+.2f})"
        )
    return 0


def cmd_bio_cardiorenal(args: argparse.Namespace) -> int:
    from human_worldmodel.biology.cardiorenal import CardiorenalODEEngine

    res = CardiorenalODEEngine().simulate(
        days=int(args.days),
        sodium_intake_g_day=float(args.sodium_g),
        potassium_intake_g_day=float(args.potassium_g),
        egfr_ml_min_173m2=float(args.egfr),
        stress_sns_index=float(args.stress),
        salt_sensitivity_index=float(args.salt_sensitivity),
    )
    if args.json:
        print(json.dumps(res.to_dict(), indent=2, ensure_ascii=False))
        return 0
    print(
        f"=== Guyton Cardiorenal ODE ({args.days}d | Na={res.sodium_intake_g_day:.1f}g/d, K={res.potassium_intake_g_day:.1f}g/d, eGFR={res.egfr_ml_min_173m2:.0f}) ==="
    )
    print(
        f"Baseline -> Steady BP : {res.baseline_sbp_mmhg:.1f} -> {res.steady_state_sbp_mmhg:.1f}/{res.steady_state_dbp_mmhg:.1f} mmHg (delta {res.delta_sbp_mmhg:+.1f} mmHg)"
    )
    print(
        f"P-N Curve Shift       : {res.pressure_natriuresis_shift_mmhg:+.2f} mmHg | Eff. Salt Sensitivity: {res.salt_sensitivity_index:.2f}"
    )
    print(f"Notice                : {res.safety_notice}")
    return 0


def cmd_bio_ode(args: argparse.Namespace) -> int:
    from human_worldmodel.simulation import (
        CardiacHemodynamicsParameters,
        DallaManGlucoseInsulinODE,
        GlucoseInsulinParameters,
        ImmuneMicrobiomeODE,
        WindkesselCardiacPVODE,
    )

    model = str(args.model)
    if model == "cgm":
        res = DallaManGlucoseInsulinODE().simulate_day(
            params=GlucoseInsulinParameters(si_per_min_per_uu=float(args.si))
        )
        out = res.to_dict()
        if args.json:
            print(json.dumps(out, indent=2, ensure_ascii=False))
            return 0
        print(f"=== Dalla Man 24h RK45 CGM ODE (steps={res.rk45_steps}) ===")
        print(f"Mean / Peak / Nadir : {res.mean_glucose_mg_dl:.1f} / {res.peak_glucose_mg_dl:.1f} / {res.nadir_glucose_mg_dl:.1f} mg/dL")
        print(f"TIR (70-180) / TITR : {res.tir_70_180_pct:.1f}% / {res.titr_70_140_pct:.1f}% | CV={res.cv_pct:.1f}% | GMI={res.gmi_pct:.2f}% | MAGE={res.mage_mg_dl:.1f}")
        return 0
    if model == "cardiac":
        res_cv = WindkesselCardiacPVODE().simulate_pv_loop(
            params=CardiacHemodynamicsParameters(
                heart_rate_bpm=float(args.hr),
                r_p_mmhg_s_per_ml=float(args.rp),
            )
        )
        out = res_cv.to_dict()
        if args.json:
            print(json.dumps(out, indent=2, ensure_ascii=False))
            return 0
        print(f"=== Suga-Sagawa 3-Element Windkessel LV PV-Loop ODE (steps={res_cv.rk45_steps}) ===")
        print(f"EDV / ESV / SV      : {res_cv.edv_ml:.1f} / {res_cv.esv_ml:.1f} / {res_cv.stroke_volume_ml:.1f} mL | LVEF={res_cv.lvef_pct:.1f}% | CO={res_cv.cardiac_output_l_min:.2f} L/min")
        print(f"SBP / DBP / MAP     : {res_cv.sbp_mmhg:.1f} / {res_cv.dbp_mmhg:.1f} / {res_cv.map_mmhg:.1f} mmHg | Ea/Ees={res_cv.ea_ees_coupling_ratio:.3f} | SW={res_cv.stroke_work_mmhg_ml:.0f} mmHg*mL")
        return 0
    res_im = ImmuneMicrobiomeODE().simulate(
        dietary_fiber_g_day=float(args.fiber_g),
        chronic_stress=float(args.stress),
    )
    out = res_im.to_dict()
    if args.json:
        print(json.dumps(out, indent=2, ensure_ascii=False))
        return 0
    print(f"=== Gut-Microbiome-Immune 7d RK45 ODE (steps={res_im.rk45_steps}) ===")
    print(f"SCFA / Barrier / LPS: {out['final_scfa_index']:.3f} / {out['final_barrier_integrity']:.3f} / {out['final_portal_lps']:.3f}")
    print(f"IL-10 / TNF-a Ratio : {out['il10_to_tnf_ratio']:.2f} | Inflammaging Risk={out['final_inflammaging_risk']:.3f}")
    return 0


def cmd_bio_sensitivity(args: argparse.Namespace) -> int:
    from human_worldmodel.simulation import (
        optimal_experimental_design_snuh,
        run_builtin_glucose_sobol_and_identifiability,
    )

    sens = run_builtin_glucose_sobol_and_identifiability(n_base=max(16, int(args.n_base)))
    oed = optimal_experimental_design_snuh()
    combined = {**sens, "snuh_oed": oed}
    if args.json:
        print(json.dumps(combined, indent=2, ensure_ascii=False))
        return 0
    print("=== Saltelli-Sobol Global Sensitivity (Dalla Man Peak Glucose) ===")
    for item in sens["sobol"]["indices"]:
        print(f"  #{item['rank']} {item['parameter']:<22} S_i={item['first_order_si']:.3f} | S_Ti={item['total_effect_sti']:.3f} | inter={item['interaction_index']:.3f}")
    print(f"=== Fisher Identifiability (cond={sens['fisher_identifiability']['condition_number']:.2e}) ===")
    for p in sens["fisher_identifiability"]["parameters"]:
        print(f"  {p['parameter']:<22} CR-CV={p['cramer_rao_rel_std_pct']:6.1f}% ({p['status']})")
    print("=== Bayesian D-Optimal Non-Ionizing SNUH Assay Priority (ALARA) ===")
    for a in oed["ranked_assays"]:
        print(f"  {a['d_optimal_info_gain_nats']:6.3f} nats | {a['label']} ({a['modality']})")
    return 0


def cmd_bio_vv40(args: argparse.Namespace) -> int:
    from human_worldmodel.simulation import run_asme_vv40_credibility_suite

    rep = run_asme_vv40_credibility_suite(fast=bool(args.fast))
    if args.latex_out:
        out_p = Path(args.latex_out)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(rep["latex_table"], encoding="utf-8")
    if args.json:
        print(json.dumps(rep, indent=2, ensure_ascii=False))
        return 0
    cv = rep["code_verification"]
    pv = rep["physiological_validation"]
    print(f"=== ASME V&V 40-2018 Credibility Assessment (OVERALL PASS={rep['overall_passed']}) ===")
    print(f"1. Code Verification : PASS={cv['passed']} | RK45 Order={cv['empirical_convergence_order']} | Mass Drift={cv['max_mass_conservation_drift']:.2e}")
    print(f"2. Domain Validation : PASS={pv['passed']} (CGM={pv['glucose_cgm']['passed']}, CardiacPV={pv['cardiac_pv_loop']['passed']}, Immune={pv['immune_microbiome']['passed']})")
    print("3. Predictive UQ Benchmark (CRPS & Winkler90):")
    for row in rep["predictive_uq_benchmark"]["rows"]:
        print(
            f"  {row['phenotype']:<26} {row['backend']:<13} MAE Gain={row['mean_mae_gain_pct']:+5.1f}% | CRPS={row['mean_crps']:.2f} | Cov90={row['empirical_cov90_pct']:.1f}%"
        )
    if args.latex_out:
        print(f"LaTeX Table Saved    : {args.latex_out}")
    return 0



def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="hwm",
        description="human-worldmodel: 10-year multiscale human digital twin CLI",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_status = sub.add_parser("status", help="Show full-body 10-system coverage and roadmap status")
    p_status.add_argument("--config", type=str, default=None, help="Path to body_systems_10yr.yaml")
    p_status.add_argument("--store", type=str, default=None, help="Path to local TwinStore directory")
    p_status.set_defaults(func=cmd_status)

    p_plugins = sub.add_parser("plugins", help="List all registered bio-plugins and native backend availability")
    p_plugins.add_argument("--store", type=str, default=None, help="Path to local TwinStore directory")
    p_plugins.set_defaults(func=cmd_plugins)

    p_plugin = sub.add_parser("plugin", help="Scaffold or validate extensible BioPlugins")
    plugin_sub = p_plugin.add_subparsers(dest="plugin_action", required=True)

    p_plugin_scaffold = plugin_sub.add_parser(
        "scaffold", help="Generate a starter BioPlugin package, entry point, and pytest suite"
    )
    p_plugin_scaffold.add_argument("name", type=str, help="Safe plugin slug (e.g. gut_microbiome)")
    p_plugin_scaffold.add_argument(
        "--out", type=str, default=None, help="Output directory (defaults to ./hwm_plugin_<slug>)"
    )
    p_plugin_scaffold.add_argument(
        "--scale",
        choices=tuple(s.value for s in ScaleLevel),
        default=ScaleLevel.PHYSIOLOGY.value,
        help="Target ScaleLevel",
    )
    p_plugin_scaffold.add_argument(
        "--body-system",
        type=str,
        default="endocrine_metabolic",
        help="Body system ID(s) from body_systems_10yr.yaml (comma-separated)",
    )
    p_plugin_scaffold.add_argument("--order", type=int, default=85, help="Causal execution order (int >= 0)")
    p_plugin_scaffold.add_argument(
        "--temporal-tier",
        type=int,
        choices=(1, 2, 3, 4),
        default=3,
        help="Multi-rate temporal tier (1-4)",
    )
    p_plugin_scaffold.add_argument(
        "--overwrite", action="store_true", help="Overwrite existing scaffolded files"
    )
    p_plugin_scaffold.set_defaults(func=cmd_plugin_scaffold)

    p_plugin_validate = plugin_sub.add_parser(
        "validate", help="Run 5-point contract & Zero-PHI validation on a BioPlugin"
    )
    p_plugin_validate.add_argument(
        "target",
        type=str,
        help="Path to .py file, scaffolded directory, dotted module:ClassName, or registered plugin_id",
    )
    p_plugin_validate.add_argument("--json", action="store_true", help="Output structured JSON validation report")
    p_plugin_validate.add_argument(
        "--config", type=str, default=None, help="Optional path to body_systems_10yr.yaml"
    )
    p_plugin_validate.set_defaults(func=cmd_plugin_validate)

    p_ingest = sub.add_parser("ingest", help="Ingest any clinical/MRI/wearable/WGS file and update the twin")
    p_ingest.add_argument("file", type=str, help="Path to CSV, JSON (FHIR/OMOP/MRI/Wearables/MoCap), NIfTI, MoCap, or VCF file")
    p_ingest.add_argument("--store", type=str, default=None, help="Path to local TwinStore directory")
    p_ingest.add_argument("--subject", type=str, default="SUBJ-LOCAL000001", help="De-identified subject pseudonym")
    p_ingest.add_argument(
        "--force",
        action="store_true",
        default=False,
        help="Force re-assimilation even if file SHA-256 was already ingested",
    )
    p_ingest.set_defaults(func=cmd_ingest)

    p_demo = sub.add_parser("simulate-demo", help="Run full 9-plugin multiscale counterfactual simulation")
    p_demo.add_argument("--days", type=int, default=7, help="Number of days to simulate")
    p_demo.add_argument("--store", type=str, default=None, help="Optional TwinStore directory to load calibrated twin")
    p_demo.set_defaults(func=cmd_simulate_demo)

    p_sim = sub.add_parser("simulate", help="Alias for full 9-plugin multiscale simulation on your twin")
    p_sim.add_argument("--days", type=int, default=14, help="Number of days to simulate")
    p_sim.add_argument("--store", type=str, default=None, help="Optional TwinStore directory to load calibrated twin")
    p_sim.set_defaults(func=cmd_simulate_demo)

    p_evo = sub.add_parser(
        "evolution",
        help="Show 10-year AI foundation model evolution slots or run Champion-Challenger benchmarks",
    )
    p_evo.add_argument("--config", type=str, default=None, help="Path to ai_evolution_slots.yaml")
    p_evo.set_defaults(func=cmd_evolution)

    evo_sub = p_evo.add_subparsers(dest="evolution_action", required=False)
    p_evo_bench = evo_sub.add_parser(
        "benchmark",
        help="Run Champion-Challenger prospective VVUQ benchmark across evolution slots",
    )
    p_evo_bench.add_argument("--slot", type=str, default="all", help="Evolution slot ID or 'all'")
    p_evo_bench.add_argument(
        "--store", type=str, default=None, help="Optional TwinStore directory for longitudinal splits"
    )
    p_evo_bench.add_argument(
        "--config",
        type=str,
        default=argparse.SUPPRESS,
        help="Path to ai_evolution_slots.yaml",
    )
    p_evo_bench.add_argument(
        "--challenger",
        type=str,
        default=None,
        help="Optional challenger plugin as dotted module:ClassName",
    )
    p_evo_bench.add_argument("--seed", type=int, default=42, help="Deterministic random seed")
    p_evo_bench.add_argument("--out", type=str, default=None, help="Optional JSON report output path")
    p_evo_bench.add_argument("--json", action="store_true", help="Print full benchmark report as JSON")
    p_evo_bench.set_defaults(func=cmd_evolution_benchmark)

    p_opt = sub.add_parser(
        "optimize", help="Run safety-constrained multi-objective Pareto counterfactual optimization"
    )
    p_opt.add_argument("--days", type=int, default=28, help="Simulation horizon in days")
    p_opt.add_argument("--budget", type=int, default=48, help="Candidate protocol evaluation budget")
    p_opt.add_argument(
        "--store", type=str, default=None, help="Optional TwinStore directory to hydrate subject twin"
    )
    p_opt.add_argument("--max-injury-risk", type=float, default=0.45, help="Hard FEM structural injury risk cap")
    p_opt.add_argument(
        "--max-postprandial", type=float, default=165.0, help="Hard postprandial peak glucose cap (mg/dL)"
    )
    p_opt.add_argument("--max-sbp", type=float, default=145.0, help="Hard systolic BP cap (mmHg)")
    p_opt.add_argument(
        "--min-glucose-nadir", type=float, default=70.0, help="Hard minimum glucose nadir floor (mg/dL)"
    )
    p_opt.add_argument("--seed", type=int, default=42, help="Deterministic random seed")
    p_opt.add_argument("--out", type=str, default=None, help="Optional JSON output file path")
    p_opt.add_argument("--json", action="store_true", help="Print full Pareto report as JSON")
    p_opt.set_defaults(func=cmd_optimize)

    p_cohort = sub.add_parser(
        "cohort", help="Simulate synthetic adults and randomized empagliflozin research arms",
        description="No patient input. Not validated for clinical decisions. Requires the forecast extra.",
    )
    p_cohort.add_argument("--n", type=int, default=500, help="Candidates before screening, 1–250000 paired or up to 5000 with --arms")
    screen = p_cohort.add_argument_group("Optional numerical screening before assignment")
    screen.add_argument("--screen", metavar="NCT", help="Approximate numerical filters only, e.g. NCT01734785")
    for key, unit in (
        ("age", "years, after recruitment"), ("bmi", "kg/m²"), ("egfr", "mL/min/1.73 m²"),
        ("a1c", "%%"), ("fpg", "mg/dL"), ("duration", "years since diagnosis"),
    ):
        screen.add_argument("--screen-" + key, type=float, nargs=2, metavar=("LOW", "HIGH"),
                            help=f"Replace this screening range ({unit})")
    screen.add_argument("--open-bmi", action=argparse.BooleanOptionalAction, default=None,
                        help="Strict lower BMI bound, defaults to the chosen screen")
    screen.add_argument("--reported", action="store_true",
                        help="Round BMI and HbA1c to tenths and FPG to whole mg/dL for screening only")
    p_cohort.add_argument("--seed", type=int, default=1245)
    p_cohort.add_argument("--min-age", type=int, default=20)
    p_cohort.add_argument("--max-age", type=int, default=79)
    p_cohort.add_argument("--female-share", type=float, help="Recruitment probability from 0 to 1")
    mix = p_cohort.add_mutually_exclusive_group()
    mix.add_argument("--group", choices=("hispanic", "white", "black", "asian", "other"),
                     help="One US survey category. All but the first exclude Hispanic origin.")
    mix.add_argument("--mix", nargs=5, type=float, metavar=("H", "W", "B", "A", "O"),
                     help="Relative survey shares in the same order as --group")
    p_cohort.add_argument("--mode", choices=("joint", "pooled", "independent"), default="joint")
    p_cohort.add_argument("--mg", type=int, choices=(10, 25), default=10,
                          help="Historical active arm for paired and two-arm comparisons")
    p_cohort.add_argument("--weeks", type=int, default=24, help="Follow-up, 0–52 weeks")
    p_cohort.add_argument("--background", default="none",
                          choices=("none", "metformin", "metformin+su", "pioglitazone"))
    p_cohort.add_argument("--smoking", choices=("never", "former", "current"), default="never")
    p_cohort.add_argument("--fixed-effects", action="store_true", help="Disable latent PK and response effects")
    p_cohort.add_argument("--direct-fpg", action="store_true", help="Use simulated FPG directly")
    p_cohort.add_argument("--intersections", action="store_true",
                          help="Compare joint subgroups and decompose modeled mean differences")
    p_cohort.add_argument("--arms", type=int, choices=(2, 3), help="Also assign placebo and one or both study arms")
    p_cohort.add_argument("--scheme", choices=("simple", "age-sex", "renal-glucose"), default="simple")
    p_cohort.add_argument("--target", type=float, help="Paired response rates strictly below this HbA1c (6–9%%)")
    p_cohort.add_argument("--drift", type=float, default=0, help="With --target only, hypothetical background change in pp, -1 to 1")
    p_cohort.add_argument("--sd", type=float, default=0.6, help="Background HbA1c change SD in pp, 0–2. With --target use 0 or at least 0.05")
    p_cohort.add_argument("--draw", type=int, default=1, help="Allocation 1–400 of the same cohort")
    p_cohort.add_argument("--json", action="store_true", help="Print synthetic summaries as JSON")
    p_cohort.set_defaults(func=cmd_cohort)

    p_trial = sub.add_parser(
        "trial", help="Run Virtual N-of-1 clinical trial across Kalman posterior draws"
    )
    p_trial.add_argument(
        "--arms",
        type=str,
        default="baseline,structured_hypertrophy,metabolic_zone2",
        help="Comma-separated arm names or JSON arm-spec file path",
    )
    p_trial.add_argument(
        "--days",
        type=int,
        default=28,
        help="Trial duration in days (per arm or total across ABAB blocks)",
    )
    p_trial.add_argument(
        "--draws", type=int, default=25, help="Number of Kalman posterior Monte Carlo draws"
    )
    p_trial.add_argument(
        "--design", choices=("parallel", "abab"), default="parallel", help="Virtual trial design"
    )
    p_trial.add_argument(
        "--store", type=str, default=None, help="Optional TwinStore directory to hydrate subject posterior"
    )
    p_trial.add_argument("--seed", type=int, default=42, help="Deterministic random seed")
    p_trial.add_argument("--out", type=str, default=None, help="Optional JSON output file path")
    p_trial.add_argument("--json", action="store_true", help="Print full trial report as JSON")
    p_trial.set_defaults(func=cmd_trial)

    p_audit = sub.add_parser("audit-repo", help="Verify zero raw medical/genomic files exist in repo")
    p_audit.add_argument("--root", type=str, default=None, help="Repository root path")
    p_audit.set_defaults(func=cmd_audit_repo)

    p_store = sub.add_parser("store", help="Inspect, export, or schema-validate a local TwinStore")
    store_sub = p_store.add_subparsers(dest="store_action", required=True)

    p_store_inspect = store_sub.add_parser(
        "inspect", help="Show TwinStore summary, fidelities, lineage, and observations"
    )
    p_store_inspect.add_argument("--store", type=str, default=None, help="Path to local TwinStore directory")
    p_store_inspect.add_argument("--metric", type=str, default=None, help="Filter observations by canonical metric")
    p_store_inspect.add_argument("--modality", type=str, default=None, help="Filter observations by modality")
    p_store_inspect.add_argument("--limit", type=int, default=10, help="Max recent observations to preview")
    p_store_inspect.add_argument("--json", action="store_true", help="Output summary as JSON")
    p_store_inspect.set_defaults(func=cmd_store_inspect)

    p_store_export = store_sub.add_parser("export", help="Export TwinStore snapshot or manifest as JSON")
    p_store_export.add_argument("--store", type=str, default=None, help="Path to local TwinStore directory")
    p_store_export.add_argument(
        "--out", type=str, default=None, help="Output JSON file path (prints to stdout if omitted)"
    )
    p_store_export.add_argument(
        "--kind", choices=("snapshot", "manifest"), default="snapshot", help="Export payload kind"
    )
    p_store_export.set_defaults(func=cmd_store_export)

    p_store_validate = store_sub.add_parser(
        "validate", help="Validate TwinStore against canonical JSON schemas"
    )
    p_store_validate.add_argument("--store", type=str, default=None, help="Path to local TwinStore directory")
    p_store_validate.add_argument("--json", action="store_true", help="Output validation result as JSON")
    p_store_validate.set_defaults(func=cmd_store_validate)

    p_studio = sub.add_parser(
        "studio",
        help="Launch local-only 5-scale photorealistic 3D Multiscale Human World Model Studio",
    )
    p_studio.add_argument("--store", type=str, default=None, help="Path to local TwinStore directory")
    p_studio.add_argument(
        "--host",
        type=str,
        default="127.0.0.1",
        help="Loopback bind host (127.0.0.1, localhost, or ::1)",
    )
    p_studio.add_argument("--port", type=int, default=8765, help="Local HTTP port (0 for ephemeral)")
    p_studio.add_argument(
        "--no-browser",
        action="store_true",
        default=False,
        help="Do not automatically open the system web browser",
    )
    p_studio.add_argument(
        "--atlas-dir",
        type=str,
        default=None,
        help="Optional local BodyParts3D 4.0 atlas cache directory (defaults to data/atlas/bodyparts3d)",
    )
    p_studio.set_defaults(func=cmd_studio)

    p_atlas = sub.add_parser(
        "atlas",
        help="Fetch, inspect, or verify the local CC BY 4.0 BodyParts3D 4.0 3D anatomy atlas pack",
    )
    atlas_sub = p_atlas.add_subparsers(dest="atlas_action", required=True)

    p_atlas_status = atlas_sub.add_parser(
        "status",
        help="Show local BodyParts3D 4.0 atlas cache status and attribution summary",
    )
    p_atlas_status.add_argument(
        "--dir",
        type=str,
        default=None,
        help="Atlas cache directory (default: data/atlas/bodyparts3d)",
    )
    p_atlas_status.add_argument("--json", action="store_true", help="Output status report as JSON")
    p_atlas_status.set_defaults(func=cmd_atlas_status)

    p_atlas_verify = atlas_sub.add_parser(
        "verify",
        help="Verify atlas manifest, binary chunk alignment, finite geometry, checksums, and Zero-PHI hygiene",
    )
    p_atlas_verify.add_argument(
        "--dir",
        type=str,
        default=None,
        help="Atlas cache directory (default: data/atlas/bodyparts3d)",
    )
    p_atlas_verify.add_argument("--json", action="store_true", help="Output verification report as JSON")
    p_atlas_verify.set_defaults(func=cmd_atlas_verify)

    p_atlas_fetch = atlas_sub.add_parser(
        "fetch",
        help="Download and cache the CC BY 4.0 BodyParts3D 4.0 packed binary atlas locally",
    )
    p_atlas_fetch.add_argument(
        "--dir",
        type=str,
        default=None,
        help="Target atlas cache directory (default: data/atlas/bodyparts3d)",
    )
    p_atlas_fetch.add_argument(
        "--source-url",
        type=str,
        default=None,
        help="Override upstream atlas base URL (http:// or https://)",
    )
    p_atlas_fetch.add_argument(
        "--force",
        action="store_true",
        default=False,
        help="Re-download all files even if already cached",
    )
    p_atlas_fetch.add_argument("--json", action="store_true", help="Output fetch summary as JSON")
    p_atlas_fetch.set_defaults(func=cmd_atlas_fetch)

    p_dash = sub.add_parser(
        "dashboard",
        help="Generate a zero-CDN interactive HTML digital twin dashboard (2D, 3D, or Hybrid)",
    )
    p_dash.add_argument(
        "--store",
        type=str,
        default=None,
        help="Path to local TwinStore directory (defaults to data/private/twin_store)",
    )
    p_dash.add_argument(
        "--out",
        type=str,
        required=True,
        help="Output standalone HTML file path",
    )
    p_dash.add_argument(
        "--days",
        type=int,
        default=14,
        help="Counterfactual simulation horizon in days (1-90, default: 14)",
    )
    p_dash.add_argument(
        "--mode",
        choices=("2d", "3d", "hybrid"),
        default="hybrid",
        help="Dashboard output mode: 2d, 3d, or hybrid (default: hybrid)",
    )
    p_dash.add_argument(
        "--optimize",
        action="store_true",
        default=False,
        help="Run safety-constrained Pareto optimizer to populate the Pareto frontier",
    )
    p_dash.add_argument(
        "--scenarios-json",
        type=str,
        default=None,
        help="Optional JSON file defining custom counterfactual scenarios to compare",
    )
    p_dash.add_argument(
        "--pareto-json",
        type=str,
        default=None,
        help="Optional Pareto report JSON file (from `hwm optimize --out`)",
    )
    p_dash.add_argument(
        "--benchmark-json",
        type=str,
        default=None,
        help="Optional Evolution Arena benchmark JSON file (from `hwm evolution benchmark --out`)",
    )
    p_dash.set_defaults(func=cmd_dashboard)

    # Biological World Model Core CLI (`hwm bio`)
    p_bio = sub.add_parser(
        "bio",
        help="Inspect and simulate the internal Biological World Model (crosstalk, circadian, endocrine, PK/PD, aging)",
    )
    bio_sub = p_bio.add_subparsers(dest="bio_action", required=True)

    p_bio_inspect = bio_sub.add_parser("inspect", help="Run unified biological world-model evaluation")
    p_bio_inspect.add_argument("--store", type=str, default=None, help="Optional TwinStore directory")
    p_bio_inspect.add_argument("--days", type=int, default=7, help="Simulation horizon in days")
    p_bio_inspect.add_argument("--age", type=float, default=35.0, help="Chronological age (years)")
    p_bio_inspect.add_argument("--json", action="store_true", help="Output full biological snapshot as JSON")
    p_bio_inspect.set_defaults(func=cmd_bio_inspect)

    p_bio_xtalk = bio_sub.add_parser("crosstalk", help="Evaluate 16-pathway organ-to-organ signaling crosstalk")
    p_bio_xtalk.add_argument("--store", type=str, default=None, help="Optional TwinStore directory")
    p_bio_xtalk.add_argument("--json", action="store_true", help="Output crosstalk graph as JSON")
    p_bio_xtalk.set_defaults(func=cmd_bio_crosstalk)

    p_bio_circ = bio_sub.add_parser("circadian", help="Simulate 24-hour SCN & peripheral organ clock rhythms")
    p_bio_circ.add_argument("--wake-hour", type=float, default=7.0, help="Habitual wake hour (0-24)")
    p_bio_circ.add_argument("--sleep-hours", type=float, default=7.5, help="Sleep duration in hours")
    p_bio_circ.add_argument("--jetlag", type=float, default=0.0, help="Social jetlag shift in hours")
    p_bio_circ.add_argument("--last-meal-hour", type=float, default=19.5, help="Clock hour of last meal (0-24)")
    p_bio_circ.add_argument("--stress", type=float, default=0.3, help="Stress index (0-1)")
    p_bio_circ.add_argument("--json", action="store_true", help="Output 24-hour circadian profile as JSON")
    p_bio_circ.set_defaults(func=cmd_bio_circadian)

    p_bio_pkpd = bio_sub.add_parser("pkpd", help="Run PGx-modulated research PK/PD simulation (non-diagnostic)")
    p_bio_pkpd.add_argument("--compound", type=str, default="caffeine", help="Compound ID (e.g., caffeine, metformin, omega3_epa_dha, vitamin_d3, atorvastatin)")
    p_bio_pkpd.add_argument("--dose-mg", type=float, default=None, help="Dose in mg (defaults to compound reference)")
    p_bio_pkpd.add_argument("--dose-hour", type=float, default=8.0, help="Clock hour of intake (0-24)")
    p_bio_pkpd.add_argument("--mass-kg", type=float, default=72.0, help="Body mass in kg")
    p_bio_pkpd.add_argument("--egfr", type=float, default=100.0, help="Renal eGFR (mL/min/1.73m2)")
    p_bio_pkpd.add_argument("--pgx", action="append", default=[], help="PGx phenotype override GENE=PHENOTYPE (e.g. CYP1A2=poor)")
    p_bio_pkpd.add_argument("--json", action="store_true", help="Output PK/PD trajectory as JSON")
    p_bio_pkpd.set_defaults(func=cmd_bio_pkpd)

    p_bio_aging = bio_sub.add_parser("aging", help="Evaluate 12 Cell 2023 Hallmarks of Aging and project multi-year bio-age")
    p_bio_aging.add_argument("--age", type=float, default=35.0, help="Chronological age (years)")
    p_bio_aging.add_argument("--years", type=int, default=10, help="Projection horizon in years (1-30)")
    p_bio_aging.add_argument("--store", type=str, default=None, help="Optional TwinStore directory")
    p_bio_aging.add_argument("--json", action="store_true", help="Output aging projection as JSON")
    p_bio_aging.set_defaults(func=cmd_bio_aging)

    p_bio_clin = bio_sub.add_parser(
        "clinical",
        help="Compute peer-reviewed CKD-EPI 2021, EASL 2024 MASLD/FIB-4, HOMA-IR, KSSO, AWGS 2019, and AHA CKM indices",
    )
    p_bio_clin.add_argument("--age", type=float, default=35.0, help="Chronological age (years)")
    p_bio_clin.add_argument("--sex", type=str, default="male", help="Biological sex (male|female)")
    p_bio_clin.add_argument("--height-cm", type=float, default=175.0, help="Height in cm")
    p_bio_clin.add_argument("--mass-kg", type=float, default=72.0, help="Body mass in kg")
    p_bio_clin.add_argument("--waist-cm", type=float, default=81.0, help="Waist circumference in cm")
    p_bio_clin.add_argument("--glucose", type=float, default=90.0, help="Fasting plasma glucose (mg/dL)")
    p_bio_clin.add_argument("--insulin", type=float, default=6.5, help="Fasting serum insulin (uU/mL)")
    p_bio_clin.add_argument("--hba1c", type=float, default=5.2, help="HbA1c (%)")
    p_bio_clin.add_argument("--sbp", type=float, default=116.0, help="Systolic BP (mmHg)")
    p_bio_clin.add_argument("--dbp", type=float, default=74.0, help="Diastolic BP (mmHg)")
    p_bio_clin.add_argument("--pdff", type=float, default=4.5, help="Liver MRI-PDFF (%)")
    p_bio_clin.add_argument("--creatinine", type=float, default=0.88, help="Serum creatinine (mg/dL)")
    p_bio_clin.add_argument("--cystatin-c", type=float, default=None, help="Optional serum cystatin C (mg/L)")
    p_bio_clin.add_argument("--ast", type=float, default=22.0, help="AST (U/L)")
    p_bio_clin.add_argument("--alt", type=float, default=24.0, help="ALT (U/L)")
    p_bio_clin.add_argument("--platelets", type=float, default=250.0, help="Platelet count (10^9/L)")
    p_bio_clin.add_argument("--asmi", type=float, default=7.9, help="Appendicular skeletal muscle index (kg/m^2)")
    p_bio_clin.add_argument("--handgrip", type=float, default=41.0, help="Handgrip strength (kg)")
    p_bio_clin.add_argument("--gait-speed", type=float, default=1.35, help="6m gait speed (m/s)")
    p_bio_clin.add_argument("--json", action="store_true", help="Output clinical indices as JSON")
    p_bio_clin.set_defaults(func=cmd_bio_clinical)

    p_bio_ev = bio_sub.add_parser("evidence", help="List curated peer-reviewed medical papers and guidelines")
    p_bio_ev.add_argument("--domain", type=str, default=None, help="Optional domain filter (e.g. renal, aging, statin)")
    p_bio_ev.add_argument("--json", action="store_true", help="Output citations as JSON")
    p_bio_ev.set_defaults(func=cmd_bio_evidence)

    p_bio_train = bio_sub.add_parser(
        "train",
        help="Train a personalized Hybrid Physics + Residual World Model with Conformal Prediction",
    )
    p_bio_train.add_argument("--store", type=str, default=None, help="Optional TwinStore directory with longitudinal observations")
    p_bio_train.add_argument(
        "--backend",
        choices=("bayesian_rls", "mlp_ensemble"),
        default="bayesian_rls",
        help="Trainable residual learner backend (default: bayesian_rls)",
    )
    p_bio_train.add_argument(
        "--phenotype",
        choices=("insulin_sensitive_responder", "carb_sensitive_metabolic", "salt_stress_hypertensive", "slow_recovery_endurance"),
        default="carb_sensitive_metabolic",
        help="Synthetic N-of-1 phenotype benchmark when --store is omitted",
    )
    p_bio_train.add_argument("--days", type=int, default=90, help="Longitudinal training episode length in days")
    p_bio_train.add_argument("--epochs", type=int, default=70, help="Training epochs for mlp_ensemble backend")
    p_bio_train.add_argument("--seed", type=int, default=42, help="Deterministic random seed")
    p_bio_train.add_argument("--out", type=str, default=None, help="Local JSON checkpoint path. Keep models fitted to personal records private.")
    p_bio_train.add_argument("--json", action="store_true", help="Output full training & VVUQ evaluation report as JSON")
    p_bio_train.set_defaults(func=cmd_bio_train)

    p_bio_pred = bio_sub.add_parser(
        "predict",
        help="Run multi-day probabilistic rollout using a trained Hybrid World Model checkpoint",
    )
    p_bio_pred.add_argument("--checkpoint", type=str, default=None, help="Path to a local model checkpoint JSON")
    p_bio_pred.add_argument("--backend", choices=("bayesian_rls", "mlp_ensemble"), default="bayesian_rls")
    p_bio_pred.add_argument(
        "--phenotype",
        choices=("insulin_sensitive_responder", "carb_sensitive_metabolic", "salt_stress_hypertensive", "slow_recovery_endurance"),
        default="carb_sensitive_metabolic",
    )
    p_bio_pred.add_argument("--horizon", type=int, default=7, help="Forecast horizon in days (1-30)")
    p_bio_pred.add_argument("--exercise-min", type=float, default=45.0, help="Daily exercise minutes")
    p_bio_pred.add_argument("--sleep-hours", type=float, default=7.2, help="Daily sleep hours")
    p_bio_pred.add_argument("--carbs", type=float, default=240.0, help="Daily carbohydrate intake (g)")
    p_bio_pred.add_argument("--stress", type=float, default=0.35, help="Daily stress index (0-1)")
    p_bio_pred.add_argument("--json", action="store_true", help="Output probabilistic forecast as JSON")
    p_bio_pred.set_defaults(func=cmd_bio_predict)

    p_bio_cr = bio_sub.add_parser(
        "cardiorenal",
        help="Run Guyton Cardiorenal pressure-natriuresis Na+/K+/volume/BP ODE simulation",
    )
    p_bio_cr.add_argument("--days", type=int, default=14, help="Simulation horizon in days (1-90)")
    p_bio_cr.add_argument("--sodium-g", type=float, default=3.8, help="Daily dietary sodium intake (g/day)")
    p_bio_cr.add_argument("--potassium-g", type=float, default=2.8, help="Daily dietary potassium intake (g/day)")
    p_bio_cr.add_argument("--egfr", type=float, default=98.0, help="Renal eGFR (mL/min/1.73m^2)")
    p_bio_cr.add_argument("--stress", type=float, default=0.30, help="Sympathetic stress index (0-1)")
    p_bio_cr.add_argument("--salt-sensitivity", type=float, default=0.40, help="Salt sensitivity index (0.1-0.95)")
    p_bio_cr.add_argument("--json", action="store_true", help="Output cardiorenal ODE trajectory as JSON")
    p_bio_cr.set_defaults(func=cmd_bio_cardiorenal)

    p_bio_ode = bio_sub.add_parser(
        "ode",
        help="Run adaptive RK45 continuous-time biophysical ODEs (Dalla Man CGM, Windkessel PV-loop, Immune-Microbiome)",
    )
    p_bio_ode.add_argument("--model", choices=("cgm", "cardiac", "immune"), default="cgm", help="Continuous ODE system")
    p_bio_ode.add_argument("--si", type=float, default=0.00058, help="Insulin sensitivity S_I (cgm model)")
    p_bio_ode.add_argument("--hr", type=float, default=68.0, help="Heart rate bpm (cardiac model)")
    p_bio_ode.add_argument("--rp", type=float, default=0.98, help="Peripheral resistance Rp (cardiac model)")
    p_bio_ode.add_argument("--fiber-g", type=float, default=28.0, help="Dietary fiber g/day (immune model)")
    p_bio_ode.add_argument("--stress", type=float, default=0.25, help="Chronic stress 0-1 (immune model)")
    p_bio_ode.add_argument("--json", action="store_true", help="Output ODE metrics as JSON")
    p_bio_ode.set_defaults(func=cmd_bio_ode)

    p_bio_sens = bio_sub.add_parser(
        "sensitivity",
        help="Run Saltelli-Sobol global sensitivity, Fisher identifiability, and ALARA SNUH D-Optimal assay design",
    )
    p_bio_sens.add_argument("--n-base", type=int, default=24, help="Base Halton sample count for Saltelli-Sobol")
    p_bio_sens.add_argument("--json", action="store_true", help="Output full sensitivity, FIM, and OED report as JSON")
    p_bio_sens.set_defaults(func=cmd_bio_sensitivity)

    p_bio_vv40 = bio_sub.add_parser(
        "vv40",
        help="Run ASME V&V 40-2018 code verification, domain validation, CRPS/Winkler UQ benchmark, and LaTeX export",
    )
    p_bio_vv40.add_argument("--fast", action="store_true", default=False, help="Use compact 60-day UQ benchmark")
    p_bio_vv40.add_argument("--latex-out", type=str, default=None, help="Optional path to save LaTeX booktabs table")
    p_bio_vv40.add_argument("--json", action="store_true", help="Output full ASME V&V 40 credibility JSON")
    p_bio_vv40.set_defaults(func=cmd_bio_vv40)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    sys.exit(main())
