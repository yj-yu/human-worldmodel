"""The on-screen challenge must use exactly the archived walk comparison."""

from pathlib import Path
import shutil
import subprocess

import pytest

from tools.evidence import pace_pair_assets


def test_screen_summary_contains_only_public_groups_and_aggregate_results():
    assert pace_pair_assets.script() == pace_pair_assets.ASSET.read_text(encoding="utf-8")
    data = pace_pair_assets.aggregates()
    assert set(data) == {"primary", "secondary"}
    for key, pair in data.items():
        assert set(pair) == {"middle", "older", "mph"}
        assert pair["mph"] == [2, 3 if key == "primary" else 3.5]
        for band in ("middle", "older"):
            assert set(pair[band]) == {"hr", "cadence", "oxygen"}
            for name, stats in pair[band].items():
                allowed = {"observed", "default"}
                if name == "hr":
                    allowed.add("mae")
                    assert set(stats["mae"]) == {"constant", "base", "augmented"}
                assert set(stats) == allowed
                assert set(stats["observed"]) == {"n", "mean", "p10_p50_p90"}
                assert set(stats["default"]) == {"mae", "bias", "mean"}
                assert stats["observed"]["n"] >= 36
                assert stats["default"]["mean"] - stats["observed"]["mean"] == pytest.approx(
                    stats["default"]["bias"], abs=2e-9
                )


@pytest.mark.skipif(shutil.which("node") is None, reason="Node is required for the browser comparison")
def test_interactive_profile_matches_frozen_solver_and_is_invariant_to_recorded_results():
    subprocess.run(["node", str(Path(__file__).with_name("world_pace_pair.cjs"))], check=True, timeout=50)
