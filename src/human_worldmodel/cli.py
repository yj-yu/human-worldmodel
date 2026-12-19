"""Command-line interface (`hwm`) for human-worldmodel."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sqlite3
import sys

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


def cmd_studio(args: argparse.Namespace) -> int:
    try:
        host = validate_loopback_host(args.host)
    except ValueError as exc:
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
        )
    except (ValueError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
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
    p_studio.set_defaults(func=cmd_studio)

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

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    sys.exit(main())
