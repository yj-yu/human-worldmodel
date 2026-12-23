"""Check the MRI chart reader on synthetic ink without downloading the figures."""

from __future__ import annotations

import runpy
from pathlib import Path

import pytest


@pytest.fixture
def chart(monkeypatch):
    np = pytest.importorskip("numpy")
    folder = Path(__file__).resolve().parents[1] / "tools/evidence"
    monkeypatch.syspath_prepend(str(folder))
    return runpy.run_path(str(folder / "gastric_wave.py")), np.full(
        (331, 679, 3), 255.0
    )


def test_gastric_trace_finds_both_colours_beside_a_whisker(chart):
    module, a = chart
    read = module["line_y"]
    with pytest.raises(ValueError, match="Missing line"):
        read(a, 224, 0)
    a[130:132, 210:236] = (220, 12, 18)
    a[140:141, 210:236] = (22, 24, 211)
    a[95:200, 223:225] = 0
    assert read(a, 224, 0) == pytest.approx(130.5)
    assert read(a, 224, 1) == pytest.approx(140)


def test_gastric_bar_follows_the_edge_not_the_standard_deviation(chart):
    module, a = chart
    with pytest.raises(ValueError, match="Missing bar"):
        module["bar_y"](a, 221)
    a[170:298, 218:225] = (24, 75, 198)
    a[112:179, 221] = 0
    assert module["bar_y"](a, 221) == pytest.approx(169.5)
    a[168, 218:225] = 0
    with pytest.raises(ValueError, match="Ambiguous bar"):
        module["bar_y"](a, 221)


def test_gastric_figure_rejects_unrecognised_input(chart, tmp_path):
    pytest.importorskip("PIL")
    module, _ = chart
    (tmp_path / "motility").mkdir()
    (tmp_path / "motility/gr5.jpg").write_bytes(b"changed")
    with pytest.raises(ValueError, match="published study version"):
        module["image"](tmp_path, 5)
