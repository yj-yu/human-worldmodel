"""Command-line interface (`hwm`) for human-worldmodel."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
from pathlib import Path
import sys

from human_worldmodel.core.registry import BodySystemRegistry
from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
from human_worldmodel.evolution.registry import ModelEvolutionRegistry
from human_worldmodel.plugins.registry import BioPluginRegistry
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


def _default_repo_root() -> Path:
    cwd = Path.cwd()
    if (cwd / "configs" / "body_systems_10yr.yaml").exists():
        return cwd
    return Path(__file__).resolve().parents[2]


def _default_store_dir() -> Path:
    return _default_repo_root() / "data" / "private" / "twin_store"


def cmd_status(args: argparse.Namespace) -> int:
    root = _default_repo_root()
    config_path = Path(args.config) if args.config else root / "configs" / "body_systems_10yr.yaml"
    registry = BodySystemRegistry.from_yaml(config_path)

    live_fidelities: dict[str, str] = {}
    store_dir = Path(args.store) if getattr(args, "store", None) else _default_store_dir()
    if (store_dir / "twin_state.json").exists():
        store = TwinStore(store_dir)
        live_fidelities = dict(store.data.get("system_fidelities", {}))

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
    if (store_dir / "twin_state.json").exists():
        TwinStore(store_dir).hydrate_registry(plugin_registry)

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

    store_dir = Path(args.store) if args.store else _default_store_dir()
    store = TwinStore(store_dir, subject_pseudonym=args.subject)
    updater = TwinUpdater(store=store)
    report = updater.ingest_file(input_path)

    print(f"=== Twin Auto-Assimilation Report: {report.source_name} ===")
    print(f"SHA-256            : {report.source_sha256[:16]}...")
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
    plugin_registry = BioPluginRegistry.with_builtin_pack()
    subject = "SUBJ-SYNTH000001"

    store_dir = Path(args.store) if getattr(args, "store", None) else _default_store_dir()
    if (store_dir / "twin_state.json").exists():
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
    cfg = Path(args.config) if args.config else root / "configs" / "ai_evolution_slots.yaml"
    evo = ModelEvolutionRegistry.from_yaml(cfg)
    print(f"=== AI Model Evolution Slots ({evo.policy.get('horizon', '2026-2036')}) ===")
    print(f"Rule: {evo.policy.get('promotion_rule', '')}\n")
    for slot in evo.slots:
        print(f"- [{slot.slot_id}] ({slot.plugin_id})")
        print(f"    Capability : {slot.capability}")
        print(f"    Active     : {slot.active_model}")
        print(f"    VVUQ Target: {slot.benchmark_metric} -> {slot.target_threshold}")
    return 0


def cmd_audit_repo(args: argparse.Namespace) -> int:
    root = Path(args.root) if args.root else _default_repo_root()
    violations: list[Path] = []
    for path in root.rglob("*"):
        if ".git" in path.parts or ".venv" in path.parts:
            continue
        if path.is_file():
            suffixes = {s.lower() for s in path.suffixes}
            if suffixes & FORBIDDEN_EXTENSIONS:
                violations.append(path)

    if violations:
        print("PHI/MEDICAL DATA GUARD FAILED! Forbidden clinical/genomic files detected:")
        for v in violations:
            print(f"  - {v}")
        return 1

    print("PHI/MEDICAL DATA GUARD PASSED: zero clinical/genomic raw files found in repository tree.")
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

    p_ingest = sub.add_parser("ingest", help="Ingest any clinical/MRI/wearable/WGS file and update the twin")
    p_ingest.add_argument("file", type=str, help="Path to CSV, JSON (FHIR/MRI/DEXA/MoCap), or VCF file")
    p_ingest.add_argument("--store", type=str, default=None, help="Path to local TwinStore directory")
    p_ingest.add_argument("--subject", type=str, default="SUBJ-LOCAL000001", help="De-identified subject pseudonym")
    p_ingest.set_defaults(func=cmd_ingest)

    p_demo = sub.add_parser("simulate-demo", help="Run full 9-plugin multiscale counterfactual simulation")
    p_demo.add_argument("--days", type=int, default=7, help="Number of days to simulate")
    p_demo.add_argument("--store", type=str, default=None, help="Optional TwinStore directory to load calibrated twin")
    p_demo.set_defaults(func=cmd_simulate_demo)

    p_sim = sub.add_parser("simulate", help="Alias for full 9-plugin multiscale simulation on your twin")
    p_sim.add_argument("--days", type=int, default=14, help="Number of days to simulate")
    p_sim.add_argument("--store", type=str, default=None, help="Optional TwinStore directory to load calibrated twin")
    p_sim.set_defaults(func=cmd_simulate_demo)

    p_evo = sub.add_parser("evolution", help="Show 10-year AI foundation model evolution slots")
    p_evo.add_argument("--config", type=str, default=None, help="Path to ai_evolution_slots.yaml")
    p_evo.set_defaults(func=cmd_evolution)

    p_audit = sub.add_parser("audit-repo", help="Verify zero raw medical/genomic files exist in repo")
    p_audit.add_argument("--root", type=str, default=None, help="Repository root path")
    p_audit.set_defaults(func=cmd_audit_repo)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    sys.exit(main())
