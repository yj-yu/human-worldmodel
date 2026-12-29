"""Reproduction tests for the synthetic detector and the published material rows."""

from __future__ import annotations

import shutil
import subprocess
from decimal import Decimal
from pathlib import Path

import pytest

from tools.atlas import projection_nist as source


@pytest.mark.parametrize("script", ["projection_scan.cjs", "projection_body.cjs"])
def test_oriented_atlas_and_phantoms(script):
    node = shutil.which("node")
    if not node:
        pytest.skip("Node.js required to execute studio math")
    subprocess.run([node, str(Path(__file__).with_name(script))], check=True)


def test_material_table_requires_unique_rows_and_left_coefficient_column():
    title = "Water, Liquid"
    density = "<td> Water, Liquid </td><td>0.5</td><td>75</td><td width='66'>1.00E+00</td>"
    lines = [f"  {e * 0.001:.5E}  {3 / e:.4E}   2.030E-02 " for e in (30, 40, 50, 60, 80, 100, 150)]
    text = "\n".join(reversed(lines))
    found = source.table(density, title, text)
    assert found == [Decimal(x) for x in ("1.00", "0.075", "0.06", "0.05", "0.0375", "0.03")]
    with pytest.raises(ValueError, match="Duplicate energy"):
        source.table(density, title, text + "\n" + lines[2])
    with pytest.raises(ValueError, match="Missing"):
        source.table(density, title, "\n".join(lines[2:]))
    with pytest.raises(ValueError):
        source.table(density * 2, title, text)


def test_changed_source_never_replaces_a_valid_file(tmp_path, monkeypatch):
    import io

    key = "tissue"
    data = b"tampered"
    monkeypatch.setattr(source, "urlopen", lambda *a, **kw: io.BytesIO(data))
    path = tmp_path / (key + ".html")
    path.write_bytes(b"local copy")
    for download in (False, True):
        with pytest.raises(ValueError, match="SHA-256"):
            source.source(tmp_path, key, download)
        assert path.read_bytes() == b"local copy"
