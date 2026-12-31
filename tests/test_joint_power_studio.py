"""Public grid shape, provenance, phase losses, and rig contact checks."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import joint_power_export as x


def grid():
    raw = x.ASSET.read_bytes()
    data = json.loads(raw.decode().removeprefix(x.HEADER).removesuffix(";\n"))
    assert raw == x.render(data)
    return data


def test_only_pooled_profiles_and_bounded_external_model():
    data = grid()
    assert data["people"] == 10 and data["overground"]["people"] == 19
    assert data["plans"] == [x.d.PLAN, x.rt.PLAN]
    assert data["b"] == json.loads(x.rt.d.FROZEN.read_bytes())["b"]
    assert data["footAudit"]["over90"] == 696
    assert data["angleSeries"] == ["Hip", "Knee", "Ankle", "Pelvis"]
    assert np.asarray(data["overground"]["power"]).shape == (3, 3, 100)
    assert data["overground"]["shift"] == x.rt.m.FIXED
    assert data["overground"]["localShift"] == 35
    for band in data["grid"]:
        assert len(band) == 5
        for c in band:
            assert set(c) == {
                "seconds",
                "support",
                "supportPeople",
                "angle",
                "power",
                "p10",
                "p90",
                "moment",
            }
            assert 0.9 < c["seconds"] < 1.5 and 53 < c["support"] < 74
            assert 9 <= c["supportPeople"] <= 10
            for k in ("angle", "power", "p10", "p90", "moment"):
                p = np.array(c[k])
                assert np.isfinite(p).all() and p.shape == (
                    4 if k == "angle" else 3,
                    150,
                )
            assert np.all(np.array(c["p90"]) >= c["p10"])
    assert sum(c["supportPeople"] for a in data["grid"] for c in a) == 146


def test_error_profiles_are_held_out_subject_losses():
    validation = grid()["validation"]
    primary = json.loads(x.d.RESULT.read_bytes())["primary"]
    ramp = json.loads(x.rt.d.RESULT.read_bytes())["primary"]
    for name, ref in [
        ("treadmill", primary),
        ("local", ramp["local"]),
        ("direct", ramp["direct"][1]),
    ]:
        keys = ("midpoint", "learned") if name == "treadmill" else ("group", "frozen")
        curves = np.array(validation["phaseMAE"][name])
        assert curves.shape == (
            (2, 3, 2, 3, 150) if name == "treadmill" else (2, 2, 3, 100)
        )
        for key, profile in zip(keys, curves, strict=True):
            mae = ref["metrics"][key]["mae"]
            assert mae == pytest.approx(profile.mean(), abs=0.00005)
            assert mae == pytest.approx(validation[name][key]["mae"], abs=5.1e-7)
        assert validation[name]["vsGroup"]["high"] < 0


@pytest.mark.skipif(
    not shutil.which("node"), reason="Requires Node for the Studio model"
)
def test_model_csv_signed_work_tread_contacts_and_knee_angles():
    subprocess.run(
        ["node", Path(__file__).with_name("world_joint_power.cjs")],
        timeout=150,
        check=True,
    )
