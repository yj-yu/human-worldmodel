"""Offline article audit. Only aggregates may enter the publication."""

from __future__ import annotations

import re
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

import pytest

from tools.evidence import intake_paper as p


def test_rebuild_and_sources():
    src = p.PAPER.read_text()
    assert src == p.render(src)
    wrong = src.replace('data-label="Brno MAE">15.595', 'data-label="Brno MAE">909')
    assert wrong != src and p.render(wrong) == src
    with pytest.raises(ValueError, match="markers"):
        p.render(src.replace("<!-- end sequences -->", ""))
    records = p.load()
    for name, report in records.items():
        assert report["plan"] in src
        assert "intake_" + name + ".json" in src
    assert records["results"]["frozen"] in src
    for site in p.SITES:
        r = records["results"][site]
        assert p.ci(r["timed_minus_merged"]["percentile95"]) in src
        estimate = records["update_results"][site]["estimates"][
            "30/diff/revised_logged-revised_first"
        ]
        assert p.ci(estimate["interval"]) in src and p.sg(estimate["average"]) in src
    assert "No peer review or submission" in src and "AI assisted" in src
    assert src.count("<section id=") == 12 and src.count("<figure>") == 5
    assert src.count("<table ") == 7


def test_published_example_matches_state_model_and_corrected_curve():
    np = pytest.importorskip("numpy")
    pytest.importorskip("scipy")
    from tools.evidence import intake_state as model

    d = p.load()
    fit = d["fit"]
    t = np.arange(1, 121, dtype=float)
    actions = (model.Intake(0, 15, (45, 0, 0)), model.Intake(60, 15, (30, 0, 0)))
    curves = list(p.revised(d, False))
    for arm, mode in (("logged", "timed"), ("first", "first"), ("merged", "merged")):
        y = model.forecast(
            fit["readout"], np.full(24, 100.0), 480, model.schedule(actions, mode), at=t
        )
        assert (
            np.max(np.abs(np.array([p.illustration(fit, arm, i) for i in t]) - y))
            < 1e-10
        )
        if arm == "merged":
            continue
        path = [s for s in curves if s.startswith("<polyline")][
            1 if arm == "logged" else 2
        ]
        coords = ET.fromstring(path).attrib["points"].split()
        assert len(coords) == 61
        for i in range(61):
            value = y[59 + i] + (132 - y[59]) * np.exp(-i / 30)
            assert float(coords[i].split(",")[1]) == pytest.approx(
                197 - 150 * (value - 95) / 45, abs=0.0051
            )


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
        assert [n.text for n in wide.findall("text")] == [
            n.text for n in narrow.findall("text")
        ]
    assert "data-label=" in src and "<td>" not in src
