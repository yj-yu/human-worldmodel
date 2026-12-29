"""Independent numerical and geometric checks for the expiration controls."""

from __future__ import annotations
import csv
import json
from pathlib import Path
import shutil
import subprocess
import sys

import numpy as np
import pytest

from tools.evidence import expiration_browser as browser
from tools.evidence import expiration_models as model
from tools.evidence import expiration_predict as portable
from tools.evidence import expiration_update as update

TESTS = Path(__file__).parent
ROOT = TESTS.parent


def node(script):
    if not (executable := shutil.which("node")):
        pytest.skip("Node required for browser estimator and geometric checks")
    return subprocess.check_output([executable, TESTS / script], timeout=100)


def test_only_cohort_aggregates_ship_with_the_browser():
    d = browser.load()
    assert d["schema"] == "hwm.expiration.1" and d["units"] == "L"
    assert d["landmarks"] == list(update.LANDMARKS)
    assert d["penalties"] == list(model.PENALTIES)
    assert d["evidence"] == browser.evidence(json.loads(browser.study.RESULTS.read_text()))
    assert d["evidence"]["history"]["passed"] and not d["evidence"]["replay"]["passed"]
    assert len(d["profiles"]) == 7
    assert sum(p["n"] for p in d["profiles"]) == 3527
    assert all(set(p) == {"n", "x", "priorX", "priorY"} and p["n"] >= 100 for p in d["profiles"])
    for k, n in portable.WIDTH.items():
        row = d["training"][k]
        assert set(row) == {"penalty", "gram", "cross", "scale", "mean", "bias"}
        assert len(row["gram"]) == n * (n + 1) // 2 and np.shape(row["cross"]) == (n, 50)
        assert len(row["bias"]) == 50 and len(row["scale"]) == len(row["mean"]) == n
        assert min(row["scale"]) > 0 and row["penalty"] in d["penalties"]


def calibrated(d, penalty=None):
    fitted = {}
    for k, n in portable.WIDTH.items():
        m = d["training"][k]
        g = np.zeros((n, n))
        ij = np.tril_indices(n)
        g[ij] = m["gram"]
        g[ij[1], ij[0]] = m["gram"]
        stats = model.Moments(
            k, np.arange(n), *[np.asarray(m[a]) for a in ("mean", "scale", "bias")], g, np.array(m["cross"])
        )
        fitted[k] = stats.fit(penalty or m["penalty"])
    return model.Calibration(fitted, d["alpha"], d["blend"], {})


def compare(fit, sample, outputs):
    a, b, c = (np.asarray(sample[k])[None, :] for k in ("x", "priorX", "priorY"))
    expected = model.forecasts(fit, a, b, c)
    expected.update({k: update.predict(fit.models[k], a, b, c) for k in update.UPDATES})
    for key, v in outputs.items():
        assert len(v) == 50
        assert np.allclose(expected[key][0], v, atol=2e-9, rtol=0), key


def test_cholesky_in_browser_and_portable_python_matches_numpy():
    d = browser.load()
    raw = json.loads(node("expiration_model.cjs"))
    fit = calibrated(d)
    for row in raw["all"]:
        assert set(row["outputs"]) == set(portable.METHODS)
        compare(fit, row["c"], row["outputs"])
        if row["i"] == 3:
            for method, v in row["outputs"].items():
                y = portable.predict(d, row["c"], method, {})
                assert np.allclose(v, y, atol=2e-12, rtol=0)
    assert len(raw["all"]) == 14
    p = d["profiles"][3]
    for penalty, outputs in zip(d["penalties"], raw["penalties"], strict=True):
        compare(calibrated(d, penalty), p, outputs)
        for key, v in outputs.items():
            y = portable.predict(d, p, key, {"penalty": {key: penalty}})
            assert np.allclose(v, y, atol=2e-10, rtol=0)


def test_portable_exported_session_has_no_python_dependencies(tmp_path):
    d = browser.load()
    p = d["profiles"][2]
    config = {"penalty": {"history": 0.01}, "alpha": 0.25}
    d["demo"] = dict(inputs=p, method="memory", config=config)
    file = tmp_path / "example.json"
    file.write_text(json.dumps(d))

    def call(*options, check=True):
        return subprocess.run(
            [sys.executable, "-I", "-S", portable.__file__, file, *options],
            check=check,
            capture_output=True,
            text=True,
            cwd=tmp_path,
        )

    rows = list(csv.reader(call().stdout.splitlines()))
    assert rows == [list(row) for row in portable.rows(p, portable.predict(d, p, "memory", config))]
    assert len(rows) == 62 and rows[11][1] == "input" and rows[12][1] == "forecast"
    alt = call(
        "--current-ml", "250,820,600,420,340,250,200,150,120,90", "--method", "joint", "--penalty", "0.1"
    )
    assert float(list(csv.reader(alt.stdout.splitlines()))[11][2]) == pytest.approx(3.24)
    assert call("--current-ml", "1,2,3", check=False).returncode == 2
    assert call("--method", "replay", "--penalty", ".1", check=False).returncode == 2


def test_chart_updates_only_the_reading_during_playback():
    assert b"plot cache" in node("expiration_chart.cjs")


def test_airway_tree_matches_both_mesh_calibrations():
    record = json.loads((ROOT / "tools/atlas/airway_check.json").read_text())
    assert (record["nodes"], record["terminals"], record["byLobe"]) == (2010, 91, [21, 8, 22, 20, 20])
    for prefix in ["coarse", "fine"]:
        s = record[prefix]
        assert s["inside"] == s["samples"] == 40200
        assert s["bronchialEntries"] == s["trachealExits"] == 2
        assert min(s["sealOverlapMM"]) > 0
    assert b"both resolutions" in node("airway_routes.cjs")
