"""Check the linked analyses, source reports and accessible offline figures."""

from __future__ import annotations

import re
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

import pytest

from tools.evidence import rhythm_paper as p


def test_article_has_one_protocol_per_report_and_reproduces():
    src = p.PAPER.read_text()
    assert src == p.render(src)
    wrong = src.replace(
        'data-label="Direction">77.50%', 'data-label="Direction">91.11%'
    )
    assert wrong != src and p.render(wrong) == src
    with pytest.raises(ValueError, match="markers"):
        p.render(src.replace("<!-- end long -->", ""))
    d = p.load()
    for name, report in d.items():
        assert report["protocol"] in src
        suffix = "" if name == "mean" else "_" + name
        assert "rhythm" + suffix + "_results.json" in src
    assert len(d) == 6
    for r in d["motion"]["all"]["sensors"].values():
        assert f"{r['agreement']:.2%}" in src
    for r in d["mean"]["joint"].values():
        assert p.ci(r["initial"]["changes"]["command-context"]) in src
    assert "No peer review or submission" in src and "AI assisted" in src
    assert src.count("<section id=") == 10 and src.count("<figure>") == 6
    assert src.count("<table ") == 6
    assert not re.search(r"\bS\d\d(?:_|\b)", src)
    assert not re.search("file://|/workspace/|/tmp/", src)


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
                "creativecommons.org",
            }
    for i, (_, key) in enumerate(p.SOURCES, 1):
        assert f'href="#ref{i}"' in raw and key in raw


def test_two_figure_layouts_and_table_labels():
    src = p.PAPER.read_text()
    figures = re.findall(r"<svg[^>]+>.*?</svg>", src, re.DOTALL)
    assert len(figures) == 12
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
        assert [n.text for n in wide.findall("text")] == [
            n.text for n in narrow.findall("text")
        ]
    assert "data-label=" in src and "<td>" not in src
