"""Reproduction, linked summaries and offline navigation in both editions."""

import re
from pathlib import Path
from urllib.parse import urlsplit

import pytest

from tools.evidence import flow_paper as paper


def test_rates_and_duration_certificates_are_reproduced_in_both_languages():
    data = paper.load()
    duration = data["flow_time"]
    html = paper.PAPER.read_text()
    assert paper.render(html) == html
    assert paper.render(html.replace("45.55", "45.57")) == html
    for lang in ("ko", "en"):
        body = html.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert body.count("<section ") == 6 and body.count("<table") == 4
        assert body.count('class="range-line ') == 12
        assert sorted(re.findall(r'/commit/([0-9a-f]{40})"', body)) == sorted(
            [
                paper.REF,
                "8014206f54ba03def3df022ac757fcbf5a22fd55",
                "09317f32edddb1446100e3a55786941a0e8115c3",
                "d92e08992bd7c860c32a1d574cb9e322d04582d9",
            ]
        )
        for panel, path, field in (
            ("primary", "printed", "attained_extrema"),
            ("wide", "rounding", "quadratic"),
        ):
            scope = body.split(f'class="{panel}-panel"')[1].split('class="axis"')[0]
            stats = duration[path]["sample_sd"]
            assert paper.outward(stats[field]) in scope
            ratio = stats["ratio_of_means"]
            label = paper.n(ratio[0]) if path == "printed" else paper.outward(ratio)
            assert label in scope
        for example in duration["examples"].values():
            assert all(paper.n(y, 4) in body for y in example["equal_weight_mean"])
        for name, panel in (("avg", "average"), ("max", "peak")):
            scope = body.split(f'class="{panel}-panel"')[1].split('class="axis"')[0]
            for rule in data["flow"]["scores"][name].values():
                assert paper.outward(rule["transfer_rounding"]["rmse"]) in scope
                assert paper.n(rule["transfer"]["bias"], signed=True) in body
        assert "8.25" in body and "0.84" in body
    assert "사후 분석" in html and "Post hoc" in html
    assert "동료 심사 전" in html and "No peer review or submission" in html


def test_game_links_duration_and_uses_descriptive_rate():
    data = paper.load()
    assets = paper.PAPER.parents[2] / "src/human_worldmodel/studio3d/assets"
    rate = paper.flow_moments.JAVID["avg"]["y"]
    assert f"mean: {rate}," in (assets / "hwm_home_uroflow.js").read_text()
    panel = (assets / "hwm_home_uro_view.js").read_text()
    assert f"{rate} mL/s" in panel and "research(t, 'flow')" in panel
    assert "flow: ['flow.html'" in (assets / "hwm_world_view.js").read_text()
    for method in ("constant", "print"):
        score = data["flow"]["scores"]["avg"][method]["transfer"]["rmse"]
        assert panel.count(f"{score:.2f} mL/s") >= 2
    assert paper.outward([1.00001, 1.00999]) == "1.00–1.01"
    assert paper.outward([1, 1.01]) == "1.00–1.01"


def test_input_review_and_offline_manuscript(tmp_path: Path):
    (tmp_path / "flow_results.json").write_text("{}")
    with pytest.raises(ValueError, match="Review revised flow"):
        paper.load(tmp_path)
    with pytest.raises(ValueError, match="markers"):
        paper.render("")
    with pytest.raises(ValueError, match="scale"):
        paper.bound("invalid", [4, 5], [0, 3])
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
            assert url.hostname in {"github.com", "doi.org", "www.ics.org"}
