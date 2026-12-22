"""The activity paper uses two frozen group reports and no individual diaries."""

from __future__ import annotations

import re
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

import pytest

from tools.evidence import destination_paper as paper


def test_destination_draft_reproduces_and_identifies_both_sources():
    src = paper.PAPER.read_text(encoding="utf-8")
    assert paper.render(src) == src
    altered = src.replace(
        'data-label="Change top 1">48.63%', 'data-label="Change top 1">92.25%'
    )
    assert altered != src and paper.render(altered) == src
    with pytest.raises(ValueError, match="markers"):
        paper.render(src.replace("<!-- end outcomes -->", ""))
    d, r = paper.load()
    x = d["transfer"]
    assert f"{x['diaries']:,}" in src and f"{x['conditional']['changes']:,}" in src
    assert f"{x['switch']['frequency']:.2%}" in src
    assert (
        "[" + ", ".join(map(paper.s, x["history_minus_elapsed_interval"])) + "]" in src
    )
    assert r["exploratory"] and "After reviewing the primary results" in src
    for k in paper.REPORTS:
        assert f"destination_{k}.json" in src
    for k in (
        "a5b0c43",
        "774eb9d",
        "99fd569",
        "No peer review or submission",
        "AI assisted",
    ):
        assert k in src
    assert src.count("<section id=") == 8 and src.count("<figure>") == 3
    assert src.count("<table ") == 4 and "<td>" not in src
    assert not re.search("file://|/workspace/|/tmp/|TUCASEID", src)
    r["transfer"]["history"]["bins"][0]["observed"] += 0.02
    with pytest.raises(ValueError, match="identities"):
        paper.verify(d, r)


def test_destination_links_and_static_content():
    src = paper.PAPER.read_text()
    assert "default-src 'none'" in src and "noindex" in src
    assert not re.search(
        r"""<(script|object|embed|form|base|iframe|link)\b|\s(?:on\w+|src|srcset)=""",
        src,
        re.IGNORECASE,
    )
    ids = re.findall(' id="([^"]+)"', src)
    assert len(set(ids)) == len(ids)
    for i in range(1, 10):
        assert f'href="#ref-{i}"' in src
    for url in re.findall(' href="([^"]+)"', src):
        if url.startswith("#"):
            assert url[1:] in ids
        else:
            part = urlsplit(url)
            assert part.scheme == "https"
            assert part.hostname in {
                "github.com",
                "yj-yu.github.io",
                "doi.org",
                "www.bls.gov",
            }


def test_destination_plot_layouts_include_the_same_observations():
    plots = re.findall(r"<svg[^>]+>.*?</svg>", paper.PAPER.read_text(), re.DOTALL)
    assert len(plots) == 6
    for a, b in zip(plots[::2], plots[1::2], strict=True):
        wide, narrow = map(ET.fromstring, (a, b))
        assert [wide.get("class"), narrow.get("class")] == ["wide", "narrow"]
        assert [t.text for t in wide.iter("title")] == [
            t.text for t in narrow.iter("title")
        ]
        assert len(wide.findall("circle")) == len(narrow.findall("circle")) > 0
        for plot in [wide, narrow]:
            assert plot.get("role") == "img"
            assert plot.find("title").get("id") == plot.get("aria-labelledby")
            w, h = map(float, plot.attrib["viewBox"].split()[2:])
            for node in plot.findall("text"):
                assert 0 < float(node.get("x")) < w
                assert 0 < float(node.get("y")) < h
            for node in plot.findall("circle"):
                x, y, r = (float(node.get(k)) for k in ("cx", "cy", "r"))
                assert r < x < w - r and r < y < h - r
