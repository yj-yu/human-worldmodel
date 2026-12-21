"""Only a self-contained, aggregate manuscript goes into the public build."""

from __future__ import annotations

import re
from collections import Counter
from html.parser import HTMLParser
from urllib.parse import urlsplit

import pytest

from tools.evidence import meal_paper as paper
from tools.evidence import memory_paper


class Document(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.hrefs = set()
        self.tags = Counter()
        self.figures = Counter()

    def handle_starttag(self, tag, attrs):
        self.tags[tag] += 1
        p = dict(attrs)
        assert not any(
            k.startswith("on") or k in {"src", "srcset", "data", "action", "style"}
            for k in p
        )
        if "id" in p:
            assert p["id"] not in self.ids
            self.ids.add(p["id"])
        if tag == "svg":
            assert p["role"] == "img" and p["aria-label"]
            self.figures[p["aria-label"]] += 1
            assert p["class"] in {"narrow", "wide"}
        if tag == "td":
            assert p["data-label"]
        if "href" in p:
            assert tag == "a"
            url = p["href"]
            if url.startswith("#"):
                self.hrefs.add(url[1:])
            else:
                loc = urlsplit(url)
                assert loc.scheme == "https" and loc.hostname in {
                    "github.com",
                    "yj-yu.github.io",
                    "doi.org",
                    "opendatacommons.org",
                    "creativecommons.org",
                    "cgmdb.stanford.edu",
                }
                if loc.hostname == "github.com":
                    assert loc.path.startswith("/yj-yu/human-worldmodel/blob/")


@pytest.mark.parametrize(
    "article,license_name,pages,tables",
    [(paper, "CC BY-NC-SA 4.0", 14, 7), (memory_paper, "CC BY 4.0", 17, 11)],
    ids=("meals", "memory"),
)
def test_print_and_screen_article_has_no_external_load(
    article, license_name, pages, tables
):
    raw = article.PAPER.read_text(encoding="utf8")
    assert (
        "default-src 'none'" in raw
        and "noindex" in raw
        and "Pending author review" in raw
    )
    assert license_name in raw and "AI assisted" in raw
    assert "url(" not in raw and "@import" not in raw
    assert not re.search(
        r"\b(?:participant|subject|patient|user)_?id\b", raw, re.IGNORECASE
    )
    check = Document()
    check.feed(raw)
    assert not set(check.tags).intersection(
        {"script", "embed", "object", "video", "iframe", "link", "form", "img", "base"}
    )
    assert check.hrefs <= check.ids
    assert {v for v in check.hrefs if re.fullmatch(r"ref\d+", v)} == {
        f"ref{i + 1}" for i in range(len(article.SOURCES))
    }
    assert len(check.figures) == 4 and set(check.figures.values()) == {2}
    assert check.tags["section"] == check.tags["footer"] == pages
    assert check.tags["table"] == tables
    assert {
        int(v) for v in re.findall(rf"(\d+) of {pages}</span></footer>", raw)
    } == set(range(1, pages + 1))


def test_regenerate_and_reconcile_outcomes():
    raw = paper.PAPER.read_text(encoding="utf8")
    assert raw == paper.render(raw)
    broken = raw.replace('data-label="Meal MAE">18.12', 'data-label="Meal MAE">1000')
    assert broken != raw and paper.render(broken) == raw
    reports = paper.load()
    comp = reports["meal_objective"]["panels"]["switched"]
    assert comp["objectiveReversal"] == 11 and comp["copyReversal"] == 9
    assert paper.interval(comp["objective"]["contrast"]["limits"]) in raw
    assert "50.88%" in raw and "23.16%" in raw and "−0.003 mg/dL" in raw
    for key, r in reports.items():
        assert r.get("plan", r.get("protocol")) in raw, key
    assert reports["meal_common"]["primary"]["people"] == 21
    assert "17 of 90" in raw
