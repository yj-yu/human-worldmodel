"""The interactive history controls retain only frozen public parameters."""

from __future__ import annotations

import json
import shutil

import pytest

from tools.evidence import history_assets as assets


def test_frozen_history_exports_have_no_records_or_secondary_device_data():
    raw = assets.render()
    assert raw == assets.ASSET.read_text()
    assert "macro.zip" not in raw and "CGMacros" not in raw
    for key in assets.LOCK:
        exported = assets.model(key)
        assert (
            exported["source_fit_sha256"]
            != assets.paired.LOCK
            == exported["baseline_sha256"]
        )
        assert exported["glucose_bins"][-1] == 23
        assert exported["train"] == {"people": 56, "windows": 22006}
        assert exported["version"] == f"hwm-history-{key}-gru/1"
        assert len(exported["net"]) == 2
        assert not {
            "origins",
            "readings",
            "logs",
            "records",
            "linear",
            "loss",
        }.intersection(exported)
        assert "CC BY 4.0" in exported["credit"]
    assert assets.model("last")["glucose_bins"] == [23]
    fits = json.loads((assets.HERE / "cadence_fits.json").read_bytes())
    for name in ("spaced", "recent"):
        assert assets.model(name)["glucose_bins"] == fits["fits"][name]["keep"]
    test = assets.evidence()
    assert test["minutes"] == 60 and test["policy"] == "H"
    assert test["duke"]["mae"]["last"] == pytest.approx(13.218, abs=0.001)
    assert test["duke"]["mae"]["masked"] == pytest.approx(15.499, abs=0.001)
    assert test["duke"]["mae"]["hold"] == pytest.approx(14.08, abs=0.001)
    assert test["duke"]["original_minus_last"] == [-0.61418, 0.077735]
    with pytest.raises(ValueError):
        assets.model("masked")
    with pytest.raises(ValueError):
        assets.render(None, assets.HERE)


@pytest.mark.skipif(not shutil.which("node"), reason="Node required")
def test_javascript_and_python_agree_on_masking_across_midnight():
    np = pytest.importorskip("numpy")
    from tools.evidence import history_verify as verify

    ids = np.arange(4)
    values = np.zeros((4, 48, 2))
    values[:, :24, :] = np.random.default_rng(723).uniform(
        [74, 52], [219, 129], (4, 24, 2)
    )
    values[0, ::5, 1] = np.nan
    values[1, 5:8, 0] = np.nan
    values[2, 11, 0] = np.nan
    values[3, 24:] = 321
    logs = np.zeros((4, 48, 16), dtype=np.float32)
    phase = (np.arange(48) + 277) / 288 * 2 * np.pi
    logs[:, :, 0] = np.sin(phase)
    logs[:, :, 1] = np.cos(phase)
    logs[:, :, 12:] = 1
    logs[:2, 21, 2:6] = [1, 0.38, 0.29, 0.15]
    logs[1, 24, 2] = 1
    logs[1, 24, 13] = 0
    logs[2, 27:31, 6] = 0.8
    logs[3, :, 14:] = 0
    logs[3, 41, 2:6] = [1, 1, 0.34, 0.08]
    w = verify.d.Windows(ids, logs, values)
    assert verify.compare(w, verify.weights(), torch=False)["numpy"] < 0.00001
