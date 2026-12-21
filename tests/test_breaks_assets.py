"""Check what the offline demo actually loads against the fitted model."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from tools.evidence import breaks_assets as export
from tools.evidence import breaks_figure as figure

NODE = Path(__file__).with_name("world_breaks.cjs")


def test_offline_study_matches_results():
    assert export.ASSET.read_text("utf-8") == export.render()
    assert figure.FIGURE.read_text("utf-8") == figure.render()


def test_walking_comparison_simulator():
    subprocess.run(["node", str(NODE)], check=True, timeout=30)


@pytest.mark.skipif(shutil.which("node") is None, reason="requires Node")
def test_all_model_channels_against_direct_convolution():
    np = pytest.importorskip("numpy")
    from tools.evidence import breaks_study as study

    rng = np.random.default_rng(771)
    # The model never saw these timings or fractional combinations of paces.
    speed = np.zeros(180)
    for start, end in [(0, 4), (21, 48), (54, 63), (88, 91), (117, 141), (151, 180)]:
        speed[start:end] = rng.uniform(1.6, 6.5, end - start)
    archive = json.loads(study.OUTPUT.read_bytes())
    got = json.loads(
        subprocess.check_output(
            ["node", str(NODE), "--records"],
            input=json.dumps(speed.tolist()).encode(),
            timeout=30,
        )
    )
    cases = [
        (m, t)
        for m in ("light", "both", "duration", "moderate")
        for t in ("raw", "change")
    ]
    assert len(got) == len(cases)
    for (method, target), actual in zip(cases, got, strict=True):
        drives = np.where(speed > 0, 3.2, 0) if method == "duration" else speed
        x = np.zeros((181, 2))
        for i, tau in enumerate((10, 90)):
            decay = np.exp(-np.arange(len(speed)) / tau)
            x[1:, i] = np.convolve(drives / 3.2, decay)[: len(speed)] / sum(decay[:5])
        np.testing.assert_allclose(actual["state"], x, rtol=1e-12, atol=1e-12)
        assert set(actual["series"]) == set(archive["channels"])
        for k, record in archive["channels"].items():
            window = "closing" if k == "hr" else "point"
            coeff = record[window][target]["coefficients"][method]
            expected = x @ coeff
            if k == "hr":
                expected = np.convolve(expected, np.ones(5) / 5)[: len(expected)]
            np.testing.assert_allclose(
                actual["series"][k], expected, rtol=1e-11, atol=1e-12
            )
