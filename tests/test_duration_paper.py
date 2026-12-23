"""Links and both translations accompany the published time-use follow-up."""

import re
from urllib.parse import urlsplit

import pytest

from tools.evidence import prior_duration_paper as draft


def test_manuscript_matches_audited_aggregates_in_both_languages():
    src = draft.PAPER.read_text()
    assert draft.render(src) == src
    assert draft.render(src.replace("0.532608", "0.345")) == src
    with pytest.raises(ValueError, match="markers"):
        draft.render(src.replace("<!-- end study -->", ""))
    report, fit = draft.load()
    m = report["transfer"]
    assert src.count("<section ") == 10
    assert src.count("<table") == 8
    for lang in ("ko", "en"):
        version = src.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        for value in (
            f"{m['primary']['changes']:,}",
            f"{m['primary']['observed']:.2%}",
            f"{sum(r['diaries'] for r in fit['train']):,}",
            draft.number(draft.difference(m["primary"])),
            *[draft.number(x, False) for x in m["interval"]],
            "562e6f6",
            "d4617d6",
            "aa631f6",
        ):
            assert value in version
        for k in ("previous", "length"):
            for row in m[k].values():
                assert draft.number(draft.difference(row)) in version
    assert "No peer review or submission" in src and "동료 심사 전" in src


def test_research_index_lists_every_draft_and_does_not_request_external_assets():
    base = draft.PAPER.parent
    index = base / "index.html"
    links = re.findall('class="study" href="([^"]+)"', index.read_text())
    assert set(links) == {f.name for f in base.glob("*.html") if f != index}
    assert len(links) == len(set(links))
    for document in (draft.PAPER, index):
        src = document.read_text()
        assert "default-src 'none'" in src and "noindex" in src
        assert not re.search(
            r"""<(script|object|embed|form|base|iframe|link)\b|\s(?:on\w+|src|srcset)=""",
            src,
            re.IGNORECASE,
        )
        ids = re.findall(' id="([^"]+)"', src)
        assert len(ids) == len(set(ids))
        for href in re.findall(' href="([^"]+)"', src):
            if href.startswith("#"):
                assert href[1:] in ids
            elif href in ("./", "../#world", "../#world/home"):
                continue
            elif href in links:
                assert (base / href).is_file()
            else:
                url = urlsplit(href)
                assert url.scheme == "https"
                assert url.hostname in {"github.com", "doi.org", "www.bls.gov"}
