"""Both languages and both graphics follow the signed aggregate contrasts."""

import re
from pathlib import Path
from urllib.parse import urlsplit

import pytest

from tools.evidence import pupil_paper as paper


def test_both_editions_use_the_same_predictions_and_plot_the_exact_offsets():
    source = paper.PAPER.read_text()
    assert paper.render(source) == source
    assert paper.render(source.replace("−0.064 mm²", "−1.992 mm²")) == source
    with pytest.raises(ValueError, match="markers"):
        paper.render(source.replace("<!-- begin study -->", ""))
    data = paper.load()
    for lang in ("ko", "en"):
        doc = source.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert doc.count("<section ") == 10 and doc.count("<table") == 9
        for phase in ("Field", "Lab"):
            delta = data["score"][phase]["all"]["delta_mse"]["history"]
            assert paper.num(delta["mean"], True) + " mm²" in doc
            assert paper.interval(delta) in doc
            lines = re.findall(f'<polyline data-series="{phase}" points="(.*?)"', doc)
            assert len(lines) == 2
            for line, key in zip(lines, ("changes", "levels"), strict=True):
                points = [tuple(map(float, v.split(","))) for v in line.split()]
                expected = data["timing"][phase]["common"][key]["by_light_offset"]
                assert len(points) == 13
                for i, (x, y) in enumerate(points):
                    assert x == 54 + i * 42
                    r = expected[str(i - 6)]["mean_r"]
                    assert (140 - y) / 118 == pytest.approx(r, abs=5e-6)
                    assert f"{phase} · {(i - 6) * 10} s · r = {paper.num(r)}" in doc
        for trial in data["screen"]["trials"].values():
            assert paper.num(trial["all"]["history_minus_current"]["mse"], True) in doc
        for name, d in data["forecast"]["all"].items():
            assert paper.num(d["all"]["four_minus_hold"]["mae"], True) in doc
            start, stop = name.split("_to_")
            if start == stop:
                for method in ("current", "hold", "offset", "last", "alone", "four"):
                    assert paper.num(d["all"][method]["mae"]) in doc
        for key in ("de92184", "ffb647f", "c1012eb", "5cae8b5"):
            assert key in doc
    assert "동료 심사 전" in source and "No peer review or submission" in source


def test_review_gate_and_self_contained_html(tmp_path: Path):
    (tmp_path / "pupil_alignment.json").write_text("{}")
    with pytest.raises(ValueError, match="Review revised alignment"):
        paper.load(tmp_path)
    doc = paper.PAPER.read_text()
    assert "default-src 'none'" in doc and "noindex" in doc
    assert not re.search(
        r"""<(script|object|embed|link|iframe|base|form)\b|\s(?:on\w+|src|srcset)=|url\(""",
        doc,
        re.IGNORECASE,
    )
    ids = re.findall(' id="([^"]+)"', doc)
    assert len(ids) == len(set(ids))
    assert set(re.findall(' for="([^"]+)"', doc)) <= set(ids)
    for href in re.findall(' href="([^"]+)"', doc):
        if href.startswith("#"):
            assert href[1:] in ids
        elif href not in ("./", "../#world/home"):
            url = urlsplit(href)
            assert url.scheme == "https"
            assert url.hostname in {"github.com", "doi.org", "creativecommons.org"}
