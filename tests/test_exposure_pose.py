"""Check the offline 7VSI geometry independent of data downloads."""

import base64
import gzip
import json
from collections import Counter

import numpy as np
import pytest

from tools.evidence import exposure_pose as p


def test_locked_archive(tmp_path):
    (tmp_path / "7VSI.cif.gz").write_bytes(gzip.compress(b"unknown revision"))
    with pytest.raises(ValueError, match="source changed"):
        p.generate(tmp_path)


def test_drug_coordinates():
    r = json.loads(
        p.TARGET.read_text().split("ExposurePose = ")[1].strip().removesuffix(";")
    )
    assert r["pdb"] == "7VSI" and r["resolution"] == 2.95
    assert r["segments"] == {"A": [[21, 554], [641, 32]], "B": [[26, 30]]}
    a = (
        np.frombuffer(base64.b64decode(r["xyz"], validate=True), "<i2").reshape(-1, 3)
        / 1000
    )
    assert a.shape == (647, 3)
    for seg in [a[:554], a[554:586], a[586:616]]:
        d = np.linalg.norm(np.diff(seg, axis=0), axis=1)
        assert (d > 0.37).all() and (d < 0.39).all()
    pos = dict(zip(r["markers"], a[-31:], strict=True))
    assert set(pos) == set(r["elements"])
    assert Counter(r["elements"].values()) == {"C": 23, "O": 7, "CL": 1}
    assert Counter(c for x, y, c in r["bonds"]) == {1: 28, 2: 6}
    assert len({frozenset([x, y]) for x, y, _ in r["bonds"]}) == 34
    assert {a for x, y, _ in r["bonds"] for a in [x, y]} == set(pos)
    for x, y, _ in r["bonds"]:
        assert 0.12 < np.linalg.norm(pos[x] - pos[y]) < 0.18
    assert pos["CL1"] == pytest.approx([-0.057, 0.784, 0.251])
