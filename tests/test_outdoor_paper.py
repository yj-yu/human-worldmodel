"""The two print editions and all selectable charts use the same held-out scores."""

import re
from pathlib import Path
from urllib.parse import urlsplit

import pytest

from tools.evidence import outdoor_paper as paper


def test_article_from_locked_analyses():
    source = paper.PAPER.read_text()
    assert paper.render(source) == source
    assert paper.render(source.replace("84.89%", "100.00%")) == source
    data = paper.load()
    for lang in ("ko", "en"):
        text = source.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert text.count("<section ") == 6 and text.count("<table") == 3
        assert text.count('class="rank"') == 3 + 11 * 3
        for name in ("score", "width", "coverage"):
            assert f'id="{lang}-{name}"' in text
        for m in data["calendar"]["monthly"].values():
            old, new = (m[k]["spread"] for k in ("original", "january"))
            assert paper.n(new["score"] - old["score"], 3, True) in text
            for key, fmt in [("coverage", paper.pc), ("width", paper.n)]:
                d = 1 if key == "coverage" else 2
                assert f"{fmt(old[key], d)} / {fmt(new[key], d)}" in text
        assert "−0.132459, +0.000004" in text
        for k in ("a1d6e76", "db2a8d1", "19a1bcb", "b0063f6"):
            assert k in text
    assert "동료 심사 전" in source and "No peer review or submission" in source


def test_review_gate_and_local_controls(tmp_path: Path):
    (tmp_path / "outdoor_interval_results.json").write_text("{}")
    with pytest.raises(ValueError, match="Review revised interval"):
        paper.load(tmp_path)
    with pytest.raises(ValueError, match="markers"):
        paper.render("")
    with pytest.raises(ValueError, match="scale"):
        paper.pair("unsuitable", 0.4, 0.6, "coverage")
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
            assert url.hostname in {"github.com", "doi.org", "www.airkorea.or.kr"}
