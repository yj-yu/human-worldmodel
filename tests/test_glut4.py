"""Offline consistency and rigid-frame checks for the two static human traces."""

import hashlib

import numpy as np
import pytest

from tools.atlas import build_glut4 as glut


def test_archived_frame_order_orientation_and_angular_distances():
    data = glut.read()
    assert data["scale"] == 100 and data["common"] == 463 and data["start"] == 21
    assert len(data["spans"]) == 12
    pts = []
    for model, (name, count, res) in zip(
        data["models"], [("7WSM", 464, 3.25), ("7WSN", 463, 3.31)], strict=True
    ):
        assert model["name"] == name and model["resolution"] == res
        p = np.array(model["xyz"], float).reshape(count, 3) / 100
        d = np.linalg.norm(np.diff(p, axis=0), axis=1)
        assert np.all((d > 3.6) & (d < 3.9))
        for i, (a, b) in enumerate(data["spans"]):
            assert 24 < (p[b - 21, 1] - p[a - 21, 1]) * (-1) ** i < 33
        pts.append(p)
    a, b = pts
    resid = np.linalg.norm(a[:463] - b, axis=1)
    assert np.sqrt(np.mean(resid**2)) == pytest.approx(data["rms"], abs=0.001)
    # Spin the second structure, add an arbitrary translation, and recover the frame.
    basis = np.array([[0, 1, 0], [0, 0, -1], [-1, 0, 0]])
    left, right, rms = glut.orient(a, b @ basis + [11, -8, 3], data["spans"])
    np.testing.assert_allclose(a, left, atol=0.012)
    np.testing.assert_allclose(b, right, atol=0.012)
    assert rms == pytest.approx(0.5196, abs=0.001)
    assert (
        hashlib.sha256(glut.DEST.read_bytes()).hexdigest()
        == "78ce8814fc09e71a27401341dc3d2c5587cac97282bd45099074a133e2dfccdc"
    )


def test_body_cutaway_meshes_and_reference_controls():
    import shutil
    import subprocess
    from pathlib import Path

    if not shutil.which("node"):
        pytest.skip("Requires Node")
    test = Path(__file__).with_name("world_meal_ride_mesh.cjs")
    subprocess.run(["node", str(test)], check=True, timeout=60)
