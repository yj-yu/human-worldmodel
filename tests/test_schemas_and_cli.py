"""Tests for JSON schema validity and CLI smoke commands."""

import json
from pathlib import Path

from human_worldmodel.cli import main


REPO_ROOT = Path(__file__).resolve().parents[1]


def test_all_json_schemas_are_valid_json() -> None:
    schema_dir = REPO_ROOT / "schemas"
    schema_files = list(schema_dir.glob("*.schema.json"))
    assert len(schema_files) == 3
    for path in schema_files:
        doc = json.loads(path.read_text(encoding="utf-8"))
        assert "$schema" in doc
        assert "properties" in doc


def test_cli_status_demo_and_audit(capsys) -> None:
    assert main(["status", "--config", str(REPO_ROOT / "configs" / "body_systems_10yr.yaml")]) == 0
    out = capsys.readouterr().out
    assert "musculoskeletal" in out
    assert "cellular_genomic" in out

    assert main(["simulate-demo", "--days", "3"]) == 0
    out = capsys.readouterr().out
    assert "structured_training_recovery" in out

    assert main(["audit-repo", "--root", str(REPO_ROOT)]) == 0
    out = capsys.readouterr().out
    assert "PASSED" in out
