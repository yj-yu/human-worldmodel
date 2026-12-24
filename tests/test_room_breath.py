"""Numerical time-integration check on the same spatial grid as the browser."""

import shutil

import pytest


@pytest.mark.skipif(
    not shutil.which("node"), reason="requires Node for apartment fluxes"
)
def test_room_breath_minute_samples_agree_with_augmented_exponential():
    pytest.importorskip("scipy")
    from tools.evidence.room_breath import audit

    checks = audit()
    assert {(r["diffusion"], r["inlet"]) for r in checks} == {
        (d, inlet) for d in (0.004, 0.012, 0.036) for inlet in ("lower", "upper")
    }
    for row in checks:
        # Numerical regression envelopes for this demonstration. These
        # thresholds do not specify real-world sensor or model accuracy.
        assert row["max_abs_pm_ug_m3"] < 0.36
        assert row["max_abs_fixed_ug"] < 0.017
        assert row["max_abs_step_ug"] < 0.0007
        base, half, quarter = row["max_abs_route_ug"]
        assert base < 0.002
        assert max(row["max_abs_face_ug"]) < 0.002
        assert max(row["face_ug"]) < row["window_ref_ug"]
        assert 0.48 < half / base < 0.52
        assert 0.48 < quarter / half < 0.52
        assert row["route_ref_ug"] < row["window_ref_ug"]
