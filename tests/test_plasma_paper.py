"""Offline article audit. Only aggregates may enter the publication."""

from __future__ import annotations

import re
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

import pytest

from tools.evidence import plasma_paper as p


def test_rebuild_and_sources():
    src = p.PAPER.read_text()
    assert src == p.render(src)
    wrong = src.replace('data-label="MAE">21.40', 'data-label="MAE">909')
    assert wrong != src and p.render(wrong) == src
    with pytest.raises(ValueError, match="markers"):
        p.render(src.replace("<!-- end transfer -->", ""))
    records = p.load()
    for name, report in records.items():
        assert report["plan"] in src
        assert "challenge_" + name + ".json" in src
    for key in ["fit", "freeze", "transition", "fits"]:
        assert any(r.get(key) and r[key] in src for r in records.values())
    first = records["results"]["primary"]
    primary = records["sites_results"]["primary"]
    assert p.ci(first["interval"]) in src
    assert p.ci(primary["interval"]) in src
    assert p.fp(primary["sign_p"], 3) in src
    assert "No peer review or submission" in src and "AI assisted" in src
    assert src.count("<section id=") == 12 and src.count("<figure>") == 5


def test_no_scripts_or_broken_internal_links():
    raw = p.PAPER.read_text()
    assert "default-src 'none'" in raw and "noindex" in raw
    assert not re.search(
        r"""<(script|object|embed|form|base|iframe|link)\b|\s(?:on\w+|src|srcset)=""",
        raw,
        re.IGNORECASE,
    )
    ids = re.findall(' id="([^"]+)"', raw)
    assert len(set(ids)) == len(ids)
    for url in re.findall(' href="([^"]+)"', raw):
        if url.startswith("#"):
            assert url[1:] in ids
        else:
            v = urlsplit(url)
            assert v.scheme == "https"
            assert v.hostname in {
                "github.com",
                "yj-yu.github.io",
                "doi.org",
                "clinicaltrials.gov",
                "jmlr.org",
            }
    for i, (_, key) in enumerate(p.SOURCES, 1):
        assert f'href="#ref{i}"' in raw and key in raw


def test_two_figure_layouts_and_table_labels():
    src = p.PAPER.read_text()
    figures = re.findall(r"<svg[^>]+>.*?</svg>", src, re.DOTALL)
    assert len(figures) == 10
    for a, b in zip(figures[::2], figures[1::2], strict=True):
        wide, narrow = [ET.fromstring(x) for x in (a, b)]
        assert wide.get("role") == narrow.get("role") == "img"
        assert wide.attrib["aria-label"] == narrow.attrib["aria-label"]
        assert wide.get("class") == "wide" and narrow.get("class") == "narrow"
        for plot in (wide, narrow):
            width, height = map(float, plot.attrib["viewBox"].split()[2:])
            for node in plot.findall("text"):
                assert 0 < float(node.get("x")) < width
                assert 0 < float(node.get("y")) < height
        # Apart from compact clock wording, labels and numerical results agree.
        if "minute 90" not in wide.attrib["aria-label"]:
            assert [n.text for n in wide.findall("text")] == [
                n.text for n in narrow.findall("text")
            ]
    assert "data-label=" in src and "<td>" not in src
