"""Command-line interface (`hwm`) for human-worldmodel."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
from pathlib import Path
import sys

from human_worldmodel.core.registry import BodySystemRegistry
from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
from human_worldmodel.coupling.orchestrator import MultiscaleOrchestrator
from human_worldmodel.engines.musculoskeletal import MusculoskeletalEngine
from human_worldmodel.engines.physiology import PhysiologyEngine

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


def cmd_status(args: argparse.Namespace) -> int:
    config_path = Path(args.config) if args.config else _default_repo_root() / "configs" / "body_systems_10yr.yaml"
    registry = BodySystemRegistry.from_yaml(config_path)

    meta = registry.metadata
    print(f"=== {meta.get('name', 'human-worldmodel')} | 10-Year Full-Body Digital Twin Status ===")
    print(f"Horizon : {meta.get('start_year')} -> {meta.get('target_year')} ({meta.get('horizon_years')} years)")
    print(f"Partner : {meta.get('clinical_partner')}")
    print(f"Readiness (Y10 target): {registry.readiness_ratio('y10') * 100:.1f}%\n")
    print(f"{'System':<24} {'Now':<5} {'Y1':<5} {'Y4':<5} {'Y10':<5} {'Engines'}")
    print("-" * 80)
    for sys_spec in registry.systems:
        engines = ", ".join(sys_spec.engines)
        print(
            f"{sys_spec.id:<24} "
            f"{sys_spec.current_fidelity.value:<5} "
            f"{sys_spec.target_fidelity_y1.value:<5} "
            f"{sys_spec.target_fidelity_y4.value:<5} "
            f"{sys_spec.target_fidelity_y10.value:<5} "
            f"{engines}"
        )
    return 0


def cmd_simulate_demo(args: argparse.Namespace) -> int:
    days = args.days
    initial = WorldState(
        subject_pseudonym="SUBJ-SYNTH000001",
        timestamp=datetime(2026, 12, 18, 0, 0, tzinfo=timezone.utc),
    )

    orchestrator = MultiscaleOrchestrator(
        engines=[
            MusculoskeletalEngine(body_mass_kg=72.0, muscle_capacity_index=1.0),
            PhysiologyEngine(baseline_rhr_bpm=58.0, baseline_hrv_ms=65.0, baseline_fasting_glucose_mg_dl=92.0),
        ]
    )

    sedentary_plan = [
        Intervention(exercise_minutes=10, exercise_intensity=0.2, resistance_load_bw=0.0, sleep_hours=6.0, carbohydrate_grams=280, protein_grams=75, stress_index=0.6)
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

    print(f"=== Multiscale Counterfactual Demo ({days} days, synthetic subject) ===\n")
    for name, traj in results.items():
        final_state = traj[-1].state
        print(f"[{name}]")
        print(f"  Peak Knee JRF (BW)      : {final_state.get_metric(ScaleLevel.MUSCULOSKELETAL, 'peak_knee_jrf_bw')}")
        print(f"  Muscle Fatigue (0-1)    : {final_state.get_metric(ScaleLevel.MUSCULOSKELETAL, 'muscle_fatigue')}")
        print(f"  HRV RMSSD (ms)          : {final_state.get_metric(ScaleLevel.PHYSIOLOGY, 'hrv_rmssd_ms')}")
        print(f"  Resting HR (bpm)        : {final_state.get_metric(ScaleLevel.PHYSIOLOGY, 'resting_hr_bpm')}")
        print(f"  Fasting Glucose (mg/dL) : {final_state.get_metric(ScaleLevel.PHYSIOLOGY, 'fasting_glucose_mg_dl')}")
        print(f"  Recovery Score (0-100)  : {final_state.get_metric(ScaleLevel.PHYSIOLOGY, 'recovery_score')}\n")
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
    p_status.set_defaults(func=cmd_status)

    p_demo = sub.add_parser("simulate-demo", help="Run coupled musculoskeletal + physiology demo")
    p_demo.add_argument("--days", type=int, default=7, help="Number of days to simulate")
    p_demo.set_defaults(func=cmd_simulate_demo)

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
