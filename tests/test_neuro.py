"""MRI geometry and display fields use the same affine and source template."""

import json
from pathlib import Path
import shutil
import subprocess
import zlib
import numpy as np
import pytest

from tools.atlas import build_brain as brain


def test_cropping_and_quantization_preserve_voxel_centres_and_padding():
    raw = np.zeros((9, 12, 11), np.int16)
    mask = np.zeros_like(raw, np.uint8)
    mask[2:7, 4:9, 1:7] = 1
    raw[3, 6, 2] = 12345
    raw[3, 7, 2] = 32767
    display, meta = brain.prepare(raw, mask)
    assert meta["size"] == [8, 7, 7]
    assert meta["origin"] == [-96, -129, -77]
    assert display[2, 3, 2] == 96 and display[2, 4, 2] == 255
    assert display.min() == 0 and np.count_nonzero(display) == mask.sum()
    packed = np.frombuffer(zlib.decompress(brain.encode(display)), "u1")
    assert packed.size == display.size
    for axis in range(3):
        assert not display.take([0, -1], axis=axis).any()
    mask[0, 0, 0] = 1
    with pytest.raises(ValueError):
        brain.prepare(raw, mask)


def test_rebuild_only_accepts_pinned_reference_sources(tmp_path):
    (tmp_path / "LICENSE").write_text("other template", encoding="utf8")
    with pytest.raises(ValueError, match="pinned"):
        brain.build(tmp_path)
    code = brain.OUT.read_text(encoding="utf8")
    assert "Copyright (C) 1993-2004 Louis Collins" in code
    meta = json.JSONDecoder().raw_decode(code.split("meta:", 1)[1])[0]
    assert meta["support"] == 1886574
    assert meta["halfCounts"] == [1007894, 707205, 94524]
    assert meta["id"] == brain.TEMPLATE


def test_whole_brain_and_slices_share_landmarks_and_pick_only_real_surfaces():
    node = shutil.which("node")
    if not node:
        pytest.skip("Install Node for studio rendering tests")
    subprocess.run([node, str(Path(__file__).with_name("world_neuro.cjs"))], check=True, timeout=90)
