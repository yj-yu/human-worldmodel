"""Link the published stance figures to the pre-specified numerical tests."""

import re
from pathlib import Path
from urllib.parse import urlsplit

import pytest

from tools.evidence import sway_paper as paper


def test_both_editions_use_the_same_frozen_results_and_comparators():
    source = paper.PAPER.read_text()
    assert paper.render(source) == source
    assert paper.render(source.replace("−0.467", "−4.622")) == source
    with pytest.raises(ValueError, match="markers"):
        paper.render(source.replace("<!-- begin study -->", ""))

    data = paper.load()
    report = data["prefix"]
    for lang in ("ko", "en"):
        doc = source.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert doc.count("<section ") == 7 and doc.count("<table") == 5
        for mode, key in (("recent", "delay_0_ms"), ("early", "delay_100_ms")):
            panel = doc.split(f'<div class="{mode}-panel">')[1].split("<figcaption>")[0]
            if mode == "recent":
                panel = panel.split('<div class="early-panel">')[0]
            expected = []
            for study, tasks in (
                ("transfer", ("OR", "transfer")),
                ("external", ("V", "NV")),
            ):
                for task in tasks:
                    result = data[study][key][task]["joint_minus_dense_head"]
                    expected.append((paper.effect(result), paper.bounds(result)))
            assert (
                re.findall(r"<strong>(.*?)</strong> <span>(.*?)</span>", panel)
                == expected
            )
            assert panel.count('class="rule"') == 4
        for key, angle in paper.ANGLES.items():
            row = report["by_level"][key]
            assert angle in doc and paper.num(row["prefix_minus_half_mm"], True) in doc
        for pair in report["primary"]["prefix_minus"].values():
            assert paper.effect(pair) in doc and paper.bounds(pair) in doc
        assert "614bb51" in doc and "308a1c9" in doc and "9df5463" in doc
    assert "동료 심사 전" in source and "No peer review or submission" in source


def test_review_gate_and_self_contained_html(tmp_path: Path):
    (tmp_path / "sway_fit.json").write_text("{}")
    with pytest.raises(ValueError, match="Review revised fit"):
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
