"""Browser conditionals against a separate, block linear solve."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from tools.evidence import condition_assets as a


def test_linked_sensor_parameters_and_held_person_evidence():
    data = a.stored()
    assert a.ASSET.read_text() == a.render()
    stats = json.loads(a.FITS.read_bytes())
    assert data["weights"] == stats["weights"]
    assert data["participants"] == 56
    assert data["bins"] == 3074
    source = json.loads(a.REPORT.read_bytes())
    for site, policies in data["sites"].items():
        for k, groups in policies.items():
            t = source["sites"][site][k]["groups"]
            assert set(groups) == set(t).intersection(a.GROUPS)
            for key, record in groups.items():
                assert record["people"] == t[key]["people"]
                if record["people"] < 10:
                    assert set(record) == {"bins", "people"}
                    continue
                for mask in a.MASKS:
                    assert record["mae"][mask] == t[key]["mae"][mask]
                    if mask in record["intervals"]:
                        for name, value in record["intervals"][mask].items():
                            assert t[key]["intervals"][mask][name] == value
    assert "activity" not in data["sites"]["duke"]["recorded"]
    assert data["sites"]["brno"]["index"]["activity"]["people"] == 51


def test_conditioned_sampler_and_exact_cross_channel_moments():
    if not shutil.which("node"):
        pytest.skip("Node required")
    result = subprocess.run(
        ["node", str(Path(__file__).with_name("world_condition.cjs")), "--return"],
        capture_output=True,
        check=False,
        text=True,
        timeout=45,
    )
    assert result.returncode == 0, result.stderr
    np = pytest.importorskip("numpy")
    from tools.evidence import condition_model as m

    stats = json.loads(a.FITS.read_bytes())
    checks = json.loads(result.stdout)
    assert len(checks) == 6
    for case in checks:
        fit = stats["fits"][case["policy"]]
        curve = m.Curve(np.array(fit["mean"]), np.array(fit["cov"]))
        starts = np.array([case["first"]])
        early = np.array([case["early"]], float)
        delta = ((early - starts[:, :6]) / m.SCALE).flatten()
        shown = np.flatnonzero(np.isfinite(delta))
        post = curve.update(shown, delta[shown])
        np.testing.assert_allclose(case["cov"], post.cov, atol=1e-11, rtol=0)
        mean = starts + post.mean.reshape(-1, 2) * m.SCALE
        low = mean - m.Z * np.sqrt(post.cov.diagonal().reshape(-1, 2)) * m.SCALE
        np.testing.assert_allclose(case["mean"], mean.flatten(), atol=1e-10, rtol=0)
        np.testing.assert_allclose(case["low"], low.flatten(), atol=3e-8, rtol=0)
