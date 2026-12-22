"""Check the linked analyses, source reports and accessible offline figures."""

from __future__ import annotations

import re
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

import pytest

from tools.evidence import passage_paper as p


def test_article_has_one_protocol_per_report_and_reproduces():
    src = p.PAPER.read_text()
    assert src == p.render(src)
    wrong = src.replace(
        'data-label="Visit RMSE">37.02', 'data-label="Visit RMSE">12.34'
    )
    assert wrong != src and p.render(wrong) == src
    with pytest.raises(ValueError, match="markers"):
        p.render(src.replace("<!-- end switch -->", ""))
    d = p.load()
    assert len(d) == len(p.CODES) == 8
    for (name, report), suffix in zip(d.items(), p.CODES, strict=True):
        pin = report.get("protocol") or report["plan"]
        assert f"/{pin}/tools/evidence/{suffix}_PROTOCOL.md" in src
        assert f"/{p.RELEASE}/tools/evidence/{name}.json" in src
    assert "No peer review or submission" in src and "AI assisted" in src
    assert src.count("<section id=") == 14 and src.count("<figure>") == 9
    assert src.count("<table ") == 9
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
    for i, key in enumerate(p.SOURCES, 1):
        assert f'href="#ref{i}"' in raw and (key.startswith("pmid:") or key in raw)


def test_two_figure_layouts_and_table_labels():
    src = p.PAPER.read_text()
    figures = re.findall(r"<svg[^>]+>.*?</svg>", src, re.DOTALL)
    assert len(figures) == 18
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


def test_check_numbers_on_same_population_and_separate_outcomes(monkeypatch):
    d = p.load()
    within = d["prefix_within"]
    unseen = d["prefix_unseen"]
    assert within["people"] == d["prefix_devices"]["overall"]["people"] == 34
    assert within["pairs"] == sum(unseen["repeats_by_composition"].values()) == 128
    cross = within["performance"]["cross"]
    comparisons = cross["comparisons"]
    table = "".join(p.within(d))
    for key in ("original", "matched", "direct"):
        assert p.ci(comparisons[key + "_minus_zero"]) in table
    gap = cross["decomposition"]["quarter_difference"]["change"]["delta"]
    assert gap * 4 == pytest.approx(
        unseen["pairs"]["cross"]["comparisons"]["joint_minus_meal"]["delta"]
    )
    assert cross["decomposition"]["individual"]["change"]["delta"] < 0 < gap
    for site in p.SITES:
        data = d["passage_results"][site]["rise20"]
        assert p.number(data["models"]["full"]["score"], 5) in "".join(p.origin(d))
    for site in p.SITES:
        x = d["passage_gaps"][site]
        assert x["starts"] == d["passage_results"][site]["rise20"]["starts"]
        gap = x["masks"]["middle"]
        assert (
            gap["models"]["integrate"]["hidden_rmse"]
            < gap["models"]["fill"]["hidden_rmse"]
        )
        assert (
            gap["recover_minus_integrate"]["delta"]
            < 0
            < gap["integrate_minus_fill"]["delta"]
        )
        for k in ("fill", "integrate", "recover"):
            assert p.number(gap["models"][k]["score"], 5) in "".join(p.gaps(d))
    monkeypatch.setitem(p.FILES, "prefix_unseen", "0" * 64)
    with pytest.raises(ValueError, match="Review changed aggregate"):
        p.render(p.PAPER.read_text())
