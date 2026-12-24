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
        assert row["max_abs_co2_ppm"] < 0.60
        assert row["max_abs_pm_ug_m3"] < 0.013
        assert row["max_abs_fixed_ug"] < 0.0018
        assert row["max_abs_step_ug"] < 1.4e-6
        base, half, quarter = row["max_abs_route_ug"]
        assert base < 5.5e-6
        assert base < row["max_abs_euler_ug"] / 250
        assert max(row["max_abs_face_ug"]) < 5.5e-6
        assert max(row["face_ug"]) < row["window_ref_ug"]
        assert 0.24 < half / base < 0.26
        assert 0.24 < quarter / half < 0.26
        assert row["route_ref_ug"] < row["window_ref_ug"]
