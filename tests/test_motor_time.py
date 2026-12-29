"""Small invariants for the public motor sequence assay. No source scans needed."""

import json
from pathlib import Path
import shutil
import struct
import subprocess

import numpy as np
import pytest

from tools.atlas import motor_time as mt
from tools.atlas import motor_time_io as io


def test_pinned_masks_and_scan_space():
    assert len(io.hashes()) == 40
    assert [len(r) for r in io.regions()] == [310, 308, 414, 214]
    raw = bytearray(352)
    struct.pack_into("<i", raw, 0, 348)
    struct.pack_into("<8h", raw, 40, 4, 97, 115, 97, 184, 1, 1, 1)
    struct.pack_into("<2h", raw, 70, 4, 16)
    struct.pack_into("<5f", raw, 76, 1, 2, 2, 2, 2.5)
    struct.pack_into("<3f", raw, 108, 352, 0.125, 350)
    struct.pack_into("<2h", raw, 252, 4, 4)
    x, y, z = io.tr.ORIGIN
    struct.pack_into("<12f", raw, 280, 2, 0, 0, x, 0, 2, 0, y, 0, 0, 2, z)
    raw[344:348] = b"n+1\0"
    assert io.check_header(raw, True) == (0.125, 350)
    for offset, value in [(92, 3), (112, 0), (116, float("nan")), (280, -2)]:
        bad = raw.copy()
        struct.pack_into("<f", bad, offset, value)
        with pytest.raises(ValueError):
            io.check_header(bad, True)

    mask = np.zeros(io.tr.SHAPE[::-1], dtype=bool)
    mask[6, 5, 4] = True
    xyz = np.array([[4, 5, 6], [4.25, 5, 6], [4, 4, 6]]).T
    ix, w, valid = io.corners(xyz, mask)
    assert valid.tolist() == [True, False, False]
    mask[6, 5, 5] = True
    ix, w, valid = io.corners(xyz, mask)
    assert valid.tolist() == [True, True, False]
    intensities = np.zeros(mask.shape)
    intensities[6, 5, 4:6] = [10, 18]
    np.testing.assert_allclose((intensities.ravel()[ix] * w).sum(axis=0), [10, 12, 0])


def test_censoring_preserves_acquisition_clock_and_within_scan_scaling(tmp_path):
    path = tmp_path / "confounds.tsv"
    fields = [*io.MOTION, "cosine00", "non_steady_state_outlier00", "framewise_displacement"]
    rows = ["\t".join(fields)]
    for i in range(io.N):
        fd = {0: "n/a", 1: "0.500", 2: "0.501"}.get(i, "0")
        rows.append("\t".join([*["0"] * 6, str(i), str(int(i == 0)), fd]))
    path.write_text("\n".join(rows))
    keep, cos, rigid = io.confounds(path)
    assert np.flatnonzero(~keep).tolist() == [0, 2]
    y = 200 + 0.25 * cos + np.sin(cos)
    y[~keep] = np.nan
    z = mt.adjust(y, keep, cos)
    assert np.isnan(z[~keep]).all()
    np.testing.assert_allclose(cos[keep].T @ z[keep], 0, atol=1e-8)
    np.testing.assert_allclose(mt.adjust(y * 5, keep, cos)[keep], z[keep], atol=1e-10)
    with pytest.raises(ValueError):
        mt.adjust(y * 0, keep, cos)
    cues = np.zeros((io.N, 3))
    cues[1, 0] = cues[-1, 1] = 1
    x = mt.inputs(cues, "learned")
    assert x[0].sum() == 0 and x[3, 6] == 1 and x[3, 3] == 0
    assert mt.inputs(cues, "fixed")[3, 0] == pytest.approx(mt.reference()[2])
    assert mt.reference().sum() == pytest.approx(1)


def test_region_average_precedes_scaling_and_small_groups_stay_hidden():
    t = np.arange(io.N)[:, None]
    curves = 100 + np.sin(t) * np.arange(1, 7)[None, :]
    curves[:, 1] += 200
    curves[:, 3] = np.nan
    keep = np.ones(io.N, dtype=bool)
    nuisance = np.empty((io.N, 0))
    run = mt.summarize(curves, keep, nuisance, nuisance, [2, 2, 1, 1])
    assert run.sizes == [2, 1, 1, 1]
    assert not np.allclose(run.observed[:, 0], run.sites[:, :2].mean(axis=1))
    np.testing.assert_allclose(
        run.observed[:, 0], mt.adjust(curves[:, :2].mean(axis=1, keepdims=True), keep, nuisance)[:, 0]
    )
    run.observed[0] = np.nan
    five = mt.display([(run, run)] * 5)[1]
    assert five["median"][0] == [None] * 7
    assert five["median"][1][6] is not None
    four = mt.display([(run, run)] * 4)[0]
    assert four["q1"] == [None] * io.N and four["median"][1] == [None] * 7
    with pytest.raises(ValueError):
        mt.summarize(curves, keep, nuisance, nuisance, [2, 1, 1, 2])


def test_paired_visits_never_leak_into_training_and_pooled_system_reproduces_fit(monkeypatch):
    rng = np.random.default_rng(161)

    def run():
        keep = rng.random(io.N) > 0.1
        y = rng.normal(size=(io.N, 4)) + [2, 6, 4, 1]
        y[~keep] = np.nan
        return mt.Visit(y, y.copy(), keep, [1] * 4, y)

    pairs = [(run(), run()) for _ in range(5)]
    cues = np.eye(4)[rng.integers(0, 4, size=io.N), :3]
    actual = mt.fit
    calls = []

    def fit(cues, method, training, target):
        calls.append([id(r) for r in training])
        return actual(cues, method, training, target)

    monkeypatch.setattr(mt, "fit", fit)
    metrics = mt.evaluate(pairs, cues)
    for i in range(len(pairs)):
        expected = [id(v[0]) for j, v in enumerate(pairs) if i != j]
        assert calls[3 * i : 3 * i + 3] == [expected] * 3
    for _, v in pairs:
        v.observed[:, 0] += 42
    updated = mt.evaluate(pairs, cues)
    assert metrics[0] == updated[0] and metrics[1] != updated[1]

    training = [pair[0] for pair in pairs]
    pooled = mt.pooled(cues, training)
    gram = np.array(pooled["gram"])
    reg = np.eye(31) * mt.RIDGE
    reg[0, 0] = 0
    rebuilt = np.linalg.solve(gram + reg, pooled["cross"])
    np.testing.assert_allclose(actual(cues, "learned", training), rebuilt, atol=1e-10)


def test_locked_results_match_the_browser_archive():
    checked = json.loads((io.HERE / "motor_time_results.json").read_text())
    source = (io.ASSETS / "hwm_motor_time_data.js").read_text().split("Object.freeze(", 1)[1]
    data = json.loads(source.removesuffix(");\n"))
    assert data["summary"] == checked
    assert [row["included"] for row in checked["quality"]] == [1771, 1799]
    hold = checked["adjusted"][1]
    assert hold["rmse"]["learned"][1] == 0.628627
    assert hold["paired"]["fixed"]["improved"] == 5
    assert hold["paired"]["fixed"]["difference"][1] < 0
    assert data["visits"][1]["median"][8][6] == pytest.approx(0.68419)
    assert np.asarray(data["indicators"]).sum(axis=0).tolist() == [30] * 3
    assert "sub-" not in source


def test_browser_motor_time_model_and_edits_in_node():
    if not shutil.which("node"):
        pytest.skip("Install Node for studio rendering tests")
    subprocess.run(["node", str(Path(__file__).with_name("world_motor_time.cjs"))], timeout=90, check=True)
