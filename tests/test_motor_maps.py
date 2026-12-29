"""No source images or network access are needed for the group map checks."""

import base64
import gzip
import json
import struct
import shutil
import subprocess
from pathlib import Path
import zlib

import numpy as np
import pytest

from tools.atlas import ibc_motor as ibc
from tools.atlas import motor_transfer as trx

ASSET = ibc.ROOT / "src/human_worldmodel/studio3d/assets/hwm_motor_data.js"


def test_ibc_training_masks_and_labels_are_rebuilt_without_the_query_person():
    # A query mask and scores can change arbitrarily without changing this fold.
    data = np.ones((4, 5, 1, 1, 14), dtype=float)
    for t in range(5):
        data[:, t, 0, 0, 1 + t] = 4
    data[3, ..., 0] = 0
    retained, bank = ibc.training(data, [0, 1, 2])
    assert len(retained) == 14
    data[3, ...] = 16
    data[3, ..., 4] = 0
    indices, other = ibc.training(data, [0, 1, 2])
    np.testing.assert_array_equal(retained, indices)
    np.testing.assert_array_equal(bank, other)
    assert 4 not in ibc.training(data, [0, 1, 3])[0]
    a = ibc.selections(bank)
    left = ibc.score(bank[[4, 1, 1]], bank, a)
    for method in ibc.METHODS:
        assert ibc.decide(left[method]).tolist() == [4, 1, 1]
    # No constraint requiring every label to be assigned. A tie is a miss.
    assert ibc.decide(np.array([[0.5, 1, 1], [1, 0, 0]])).tolist() == [3, 0]
    empty = ibc.score(np.ones((2, 5)), np.ones((5, 5)), ibc.selections(np.ones((5, 5))))
    assert not np.any(empty["region"]) and not np.any(empty["full"])


def test_source_guards_and_nifti_orientation():
    assert len(ibc.sources()) == 60 and len(trx.sources()) == 80
    with pytest.raises(ValueError, match="outside"):
        ibc.load(ibc.ROOT)
    with pytest.raises(ValueError, match="outside"):
        next(trx.fetch(ibc.ROOT))
    raw = bytearray(352)
    for i, s, a in [
        (0, "i", (348,)),
        (40, "8h", (3, 105, 126, 91, 1, 1, 1, 1)),
        (70, "2h", (64, 64)),
        (76, "4f", (-1, 1.5, 1.5, 1.5)),
        (108, "3f", (352, 1, 0)),
        (252, "2h", (0, 2)),
        (280, "12f", (-1.5, 0, 0, 78, 0, 1.5, 0, -112, 0, 0, 1.5, -50)),
        (344, "4s", (b"n+1\0",)),
    ]:
        struct.pack_into("<" + s, raw, i, *a)
    # Check sform and X reflection without reading any actual image.
    a = np.zeros((91, 126, 105), dtype="<f8")
    a[11, 26, 0] = 4.5
    packed = gzip.compress(raw + a.tobytes(), compresslevel=1)
    assert ibc.read_volume(packed)[11, 26, -1] == 4.5
    with pytest.raises(ValueError):
        trx.read_t(packed)
    struct.pack_into("<f", raw, 280, 1.5)
    with pytest.raises(ValueError):
        ibc.read_volume(gzip.compress(raw))


def test_all_six_group_fields_restore_in_the_exact_grid():
    import re

    payload = (ibc.HERE / "motor_results.json").read_text()
    results = json.loads(payload)
    g = results["grid"]
    contents = ASSET.read_text()
    chunks = json.loads(re.search(r"fields:(\[.*\]),", contents).group(1))
    assert len(chunks) == 6 and ibc.group_script(g, chunks, results["test"]) == contents
    mask = np.frombuffer(zlib.decompress(base64.b64decode(chunks[0])), dtype="u1")
    n = np.array([mask & 15, mask >> 4]).T.ravel()
    assert len(n) == np.prod(ibc.SHAPE) and n.max() == 12
    assert int(np.sum(n == 12)) == g["support"] == 461984
    union = set()
    for task, raw in zip(g["tasks"], chunks[1:], strict=True):
        buf = zlib.decompress(base64.b64decode(raw))
        length = task["count"]
        assert len(buf) == 7 * length
        ix = np.frombuffer(buf, dtype="<u4", count=length)
        z = np.frombuffer(buf, dtype="<u2", count=length, offset=4 * length)
        support = np.frombuffer(buf, dtype="u1", offset=6 * length)
        assert np.all(n[ix] == 12) and np.all(ix[1:] > ix[:-1])
        assert np.all(support >> 4 <= support & 15) and np.all(support & 15 <= 12)
        assert np.all((support & 15) >= 6)
        assert z.min() >= g["minimum"] == 100
        assert np.sum(z >= 200) == task["region"]
        union.update(ix[z >= 200].tolist())
        assert z[ix == task["peak"]].item() == int(task["median"] * 100) == z.max()
        coords = np.unravel_index(task["peak"], ibc.SHAPE[::-1])[::-1]
        assert (np.asarray(coords) * 1.5 + ibc.ORIGIN).tolist() == task["peakMM"]
    assert len(union) == g["union"] == 2164
    test = results["test"]
    for condition, values in zip(("original", "reflected"), ((49, 60, 60), (14, 12, 12)), strict=True):
        for method, hits in zip(ibc.METHODS, values, strict=True):
            mat = np.array(test["confusion"][condition][method])
            assert mat.shape == (5, 6) and np.trace(mat) == hits
            assert (mat.sum(axis=1) == 12).all()
            assert mat[:, 5].sum() == 0
    assert test["winsTiesLosses"]["region_peak"] == [8, 4, 0]


def test_transfer_uses_the_declared_mm_grid_and_interpolates_before_scoring():
    ids = np.array([0, 1, 105, 105 * 126, np.prod(ibc.SHAPE) - 1])
    p = trx.locator(ids)
    np.testing.assert_allclose(p[:, 0], [9.25, 10.25, 14.25])
    np.testing.assert_allclose(p[:, -1], [87.25, 104, 81.75])
    z, y, x = np.ogrid[:97, :115, :97]
    field = (x + 2 * y + 3 * z).astype(float)
    f = trx.sampler(p)
    values, known = f(field)
    np.testing.assert_allclose(values, p[0] + 2 * p[1] + 3 * p[2])
    assert known.all()
    field[14, 10, 9] = np.nan
    values, known = f(field)
    assert np.isfinite(values).all() and not known[0]
    np.testing.assert_allclose(trx.bilateral(np.array([[1, 5, -2, 0]])), [[3, -1]])


def test_external_visits_keep_repeatability_separate_from_correctness():
    # A wrong repetition is still agreement. Two ties are never an agreement.
    predictions = np.array([[[0, 1], [0, 1]], [[0, 0], [0, 0]], [[2, 1], [2, 0]]])
    s = trx.summarize(dict.fromkeys(ibc.METHODS, predictions))["scores"]["region"]
    assert s["bothVisits"] == [2, 1] and s["repeat"] == [2, 2]
    assert s["correct"] == 7 and s["ties"] == 2 and s["allFour"] == 1
    z = json.loads((ibc.HERE / "motor_transfer.json").read_text())
    assert (ASSET.parent / "hwm_motor_repeat_data.js").read_text() == trx.browser(z)
    assert z["participants"] == 10 and z["designs"] == 20
    assert z["winsTiesLosses"] == {"region_peak": [1, 9, 0], "full_region": [0, 10, 0]}
    assert [z["scores"][m]["correct"] for m in ibc.METHODS] == [38, 40, 40]
    assert z["coverage"]["peak"][-1] == [34, 40]
    for m in ibc.METHODS:
        row = z["scores"][m]
        assert np.sum(row["byVisitAndMovement"]) == row["correct"]
        assert row["allFour"] == min(row["bothVisits"])
        assert row["ties"] == 0


def test_browser_uses_the_native_grid_for_picking_and_exports():
    if not shutil.which("node"):
        pytest.skip("Install Node for studio rendering tests")
    subprocess.run(["node", str(Path(__file__).with_name("world_motor.cjs"))], timeout=90, check=True)
