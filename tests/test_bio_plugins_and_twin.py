"""Tests for the 9-plugin bio ecosystem, auto-ingestion, Bayesian twin updater, and AI evolution slots."""

from pathlib import Path

from human_worldmodel.cli import main
from human_worldmodel.core.state import FidelityLevel, ScaleLevel
from human_worldmodel.evolution.registry import ModelEvolutionRegistry
from human_worldmodel.plugins.base import bayesian_scalar_update
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.twin.store import TwinStore
from human_worldmodel.twin.updater import TwinUpdater

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_builtin_bio_plugin_pack_covers_all_ten_body_systems() -> None:
    registry = BioPluginRegistry.with_builtin_pack(discover_external=False)
    plugins = registry.ordered_plugins()
    assert len(plugins) == 9

    covered_systems: set[str] = set()
    for p in plugins:
        covered_systems.update(p.metadata.body_system_ids)
        assert isinstance(p.detect_native_backends(), dict)

    expected = {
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
    }
    assert expected.issubset(covered_systems)

    # Ensure causal ordering (cellular/genomics before musculoskeletal before FEM before surrogate)
    orders = [p.metadata.execution_order for p in plugins]
    assert orders == sorted(orders)


def test_bayesian_scalar_update_shrinks_uncertainty() -> None:
    post_mean, post_std = bayesian_scalar_update(92.0, 7.0, 88.0, 2.5)
    assert 88.0 < post_mean < 92.0
    assert post_std < 2.5


def test_universal_ingestion_and_auto_assimilation_upgrades_twin(tmp_path: Path) -> None:
    store = TwinStore(tmp_path / "twin_store", subject_pseudonym="SUBJ-TEST000001")
    updater = TwinUpdater(store=store)

    # 1. Ingest Korean SNUH checkup CSV
    r1 = updater.ingest_file(REPO_ROOT / "data" / "synthetic" / "snuh_checkup_sample.csv")
    assert r1.observations_ingested == 12
    assert "bio.metabolic_hepatic" in r1.plugins_updated
    assert "bio.cardiovascular" in r1.plugins_updated
    assert r1.system_fidelities["endocrine_metabolic"] == FidelityLevel.L1.value
    assert r1.system_fidelities["renal_urinary"] == FidelityLevel.L2.value

    # 2. Ingest MRI anatomical segmentation JSON (triggers VVUQ residual logging against prior WorldState)
    r2 = updater.ingest_file(REPO_ROOT / "data" / "synthetic" / "mri_anatomy_sample.json")
    assert r2.observations_ingested == 7
    assert r2.vvuq_residuals_logged >= 1
    assert r2.system_fidelities["musculoskeletal"] == FidelityLevel.L4.value
    assert r2.system_fidelities["nervous"] == FidelityLevel.L3.value
    assert r2.latest_world_state.get_metric(ScaleLevel.TISSUE_FEM, "l4_l5_disc_von_mises_mpa") > 0

    # 3. Ingest a synthetic local VCF file (only curated non-identifying priors extracted)
    vcf_path = tmp_path / "synthetic.vcf"
    vcf_path.write_text(
        "##fileformat=VCFv4.2\n"
        "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n"
        "11\t66560624\trs1815739\tC\tT\t99\tPASS\t.\n"
        "10\t112998590\trs7903146\tC\tT\t99\tPASS\t.\n",
        encoding="utf-8",
    )
    r3 = updater.ingest_file(vcf_path)
    assert r3.observations_ingested == 2
    assert r3.system_fidelities["cellular_genomic"] == FidelityLevel.L2.value

    # 4. Reload TwinStore from disk into a fresh registry to verify persistence
    reloaded_store = TwinStore(tmp_path / "twin_store")
    fresh_registry = BioPluginRegistry.with_builtin_pack(discover_external=False)
    reloaded_store.hydrate_registry(fresh_registry)
    assert fresh_registry.get("bio.tissue_fem").fidelity == FidelityLevel.L4
    assert fresh_registry.get("bio.genomics_virtual_cell").fidelity == FidelityLevel.L2


def test_ai_evolution_slots_and_new_cli_commands(tmp_path: Path, capsys) -> None:
    evo = ModelEvolutionRegistry.from_yaml(REPO_ROOT / "configs" / "ai_evolution_slots.yaml")
    assert len(evo.slots) == 7
    assert evo.get("virtual_cell_foundation").plugin_id == "bio.genomics_virtual_cell"

    store_dir = str(tmp_path / "cli_store")
    assert main(["plugins", "--store", store_dir]) == 0
    assert "bio.genomics_virtual_cell" in capsys.readouterr().out

    assert main(["evolution", "--config", str(REPO_ROOT / "configs" / "ai_evolution_slots.yaml")]) == 0
    assert "unified_world_model" in capsys.readouterr().out

    assert main(["ingest", str(REPO_ROOT / "data" / "synthetic" / "snuh_checkup_sample.csv"), "--store", store_dir]) == 0
    assert "Observations Parsed: 12" in capsys.readouterr().out

    assert main(["simulate", "--days", "5", "--store", store_dir]) == 0
    out = capsys.readouterr().out
    assert "Whole-Body Resilience" in out
    assert "Biological Aging Pace" in out
