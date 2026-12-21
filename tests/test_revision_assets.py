"""Rebuild small aggregate tables without local data or neural libraries."""

import json
import subprocess
from pathlib import Path

import pytest

from tools.evidence import revision_assets as a


def test_summary_fit_exports_only_weights_and_same_history_rule():
    assert a.render() == a.ASSET.read_text()
    data = a.stored()
    model = data["model"]
    fits = json.loads((a.old.HERE / "state_fits.json").read_text())
    assert model["protocol"] == fits["plan"]
    assert model["source_fit_sha256"] == fits["fits"]["summary"][7]
    window = a.old.stored()["models"]["window"]
    assert set(model) == set(window)
    for key in ("train", "channels", "moments", "seeds", "baseline_sha256"):
        assert model[key] == window[key]
    assert model["history_bins"] == 24
    assert model["net"] != window["net"]
    assert "Duke" not in str(model) and "Glucdict" not in str(model)
    assert "CC BY 4.0" in model["credit"]
    assert "ODC-By" in data["credit"] and "Pikulin" in data["credit"]


def test_group_comparisons_are_matched_and_independent_of_user_input():
    tables = a.stored()["study"]
    assert set(tables) == {"brno", "duke", "local"}
    for key, n, m, l in [
        ("brno", 56, 19088, 21659),
        ("duke", 15, 3524, 3759),
        ("local", 13, 1759, 2035),
    ]:
        study = tables[key]
        recovery = study["recovery"]
        assert all(
            r["issued"] == m and r["n"] == n
            for c, r in recovery.items()
            if c != "natural"
        )
        assert study["state"]["ordinary"]["issued"] == l
        assert study["personal"]["ordinary"]["issued"] == l
        for base in ("summary", "stream", "window"):
            assert study["state"]["ordinary"]["mae"][base] == pytest.approx(
                study["personal"]["ordinary"]["mae"][base + "_raw"], abs=2e-6
            )
        for sector in study.values():
            for row in sector.values():
                for k, change in row["changes"].items():
                    first, last = k.split("_minus_")
                    assert change["change"] == pytest.approx(
                        row["mae"][first] - row["mae"][last], abs=2e-6
                    )
                    assert change["improved"] <= row["n"]
    first = tables["brno"]["personal"]["first_day"]
    assert first["changes"]["fixed_linear_minus_fixed_raw"]["change"] > 0
    lo, hi = tables["local"]["recovery"]["none"]["changes"]["restart_minus_archive"][
        "limits"
    ]
    assert lo < 0 < hi


def test_recovery_and_personal_learning_in_browser():
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_revision.cjs"))],
        check=True,
        timeout=60,
    )
