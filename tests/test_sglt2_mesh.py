"""Properties of the coordinate-only, offline renal inset."""

import base64
import gzip
import json

import numpy as np
import pytest
from tools.evidence import sglt2_mesh as m


def test_fit_preserves_handedness_and_rejects_mirror_images():
    s = np.array([[0, 0, 0], [1, 0, 0], [0, 2, 0], [0, 0, 3], [1, 2, 3]], float)
    moved = s[:, [1, 2, 0]] + [4, 8, 9]
    rotation, offset, rms = m.fit(moved, s)
    assert rms < 1e-12
    assert np.linalg.det(rotation) == pytest.approx(1)
    assert np.allclose(moved @ rotation + offset, s)
    rotation, _, rms = m.fit(-moved, s)
    assert np.linalg.det(rotation) == pytest.approx(1)
    assert rms > 0.25


def test_record_and_gap_guards(tmp_path):
    (tmp_path / "9KKQ.cif.gz").write_bytes(gzip.compress(b"incorrect version"))
    with pytest.raises(ValueError, match="archived"):
        m.read(tmp_path, "9KKQ")
    d = {10: np.zeros(3), 11: np.array([3.83, 0, 0]), 16: np.array([3.0, 1, 0])}
    assert m.segments(d) == [[10, 2], [16, 1]]
    d[12] = np.array([-5.0, 0, 0])
    with pytest.raises(ValueError, match="gap"):
        m.segments(d)


def test_coordinate_round_trip_has_no_invented_atoms():
    text = m.ASSET.read_text(encoding="utf-8")
    payload = json.loads(text.split("Sglt2Data = ")[1].strip().removesuffix(";"))
    assert m.render(payload) == text
    assert payload["nmPerUnit"] == 0.001
    assert [r["pdb"] for r in payload["structures"]] == list(m.SOURCES)
    records = {}
    for row in payload["structures"]:
        pdb = row["pdb"]
        _, resolution, na, nb, ligand, ion = m.SOURCES[pdb]
        assert row["resolution"] == resolution
        markers = (["NA"] if ion else []) + (list(m.SUGAR) if ligand else [])
        assert row["markers"] == markers
        pos = np.frombuffer(base64.b64decode(row["xyz"], validate=True), dtype="<i2").reshape(-1, 3) * 0.001
        assert pos.shape == (na + nb + len(markers), 3)
        assert np.max(abs(pos)) < 4
        assert np.mean(pos[na : na + nb], axis=0)[0] > 2.9
        cursor = 0
        records[pdb] = {}
        for chain, n in zip(("A", "B"), (na, nb), strict=True):
            resolved = set()
            for start, length in row["segments"][chain]:
                xyz = pos[cursor : cursor + length]
                assert length > 1
                bonds = np.linalg.norm(np.diff(xyz, axis=0), axis=1)
                assert np.all((bonds > 0.26) & (bonds < 0.4))
                for i, x in enumerate(xyz, start):
                    assert i not in resolved
                    resolved.add(i)
                    if chain == "A":
                        records[pdb][i] = x
                cursor += length
            assert len(resolved) == n
            for a, b in row["helix"][chain]:
                assert set(range(a, b + 1)).issubset(resolved)
        if ligand:
            assert np.linalg.norm(pos[-12:].mean(axis=0)) < 0.8
    common = sorted(set.intersection(*(set(c) for c in records.values())))
    assert len(common) == payload["common"] == 502
    x = np.stack([[v[i] for i in common] for v in records.values()])
    rmsd = np.sqrt(((x - x[0]) ** 2).sum(axis=2).mean(axis=1)) * 10
    assert np.allclose(rmsd, [r["rmsd"] for r in payload["structures"]], atol=0.001)
