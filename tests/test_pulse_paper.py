"""The public manuscript contains fixed aggregate comparisons and no active content."""

import re
from html.parser import HTMLParser
from urllib.parse import urlparse

from tools.evidence import pulse_paper as paper


class Inspect(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids, self.anchors, self.tags = set(), set(), []
        self.figures = 0

    def handle_starttag(self, tag, attrs):
        self.tags.append(tag)
        props = dict(attrs)
        assert not any(key.startswith("on") for key in props)
        assert "src" not in props and "srcset" not in props
        if "id" in props:
            assert props["id"] not in self.ids
            self.ids.add(props["id"])
        if tag == "svg":
            assert props["role"] == "img" and props["aria-label"]
            self.figures += 1
        if "href" in props:
            assert tag == "a"
            url = props["href"]
            if url.startswith("#"):
                self.anchors.add(url[1:])
            else:
                ref = urlparse(url)
                assert ref.scheme == "https"
                assert ref.hostname in {
                    "doi.org",
                    "github.com",
                    "yj-yu.github.io",
                    "www.kaggle.com",
                    "opendatacommons.org",
                    "creativecommons.org",
                }


def test_draft_is_static_and_cited():
    html = paper.PAPER.read_text(encoding="utf8")
    assert "default-src 'none'" in html and "noindex" in html
    parser = Inspect()
    parser.feed(html)
    assert not set(parser.tags).intersection(
        {"script", "object", "form", "embed", "iframe", "base", "link"}
    )
    assert parser.figures == 3 and parser.tags.count("table") == 5
    assert parser.anchors <= parser.ids
    assert {k for k in parser.anchors if re.fullmatch(r"ref\d+", k)} == {
        f"ref{i + 1}" for i in range(len(paper.SOURCES))
    }
    assert "Open Database License" in html and "CC BY 4.0" in html
    assert "Pending author review" in html
    assert not re.search(r"\b(?:participant|subject|patient|user)_?id\b", html, re.IGNORECASE)


def test_tables_and_charts_match_the_study_outputs():
    html = paper.PAPER.read_text(encoding="utf8")
    assert paper.render(html) == html
    activity, cue = paper.load()
    watch = activity["survey"]["60"]["matched"]
    assert watch["all"]["people"] == 9 and watch["high"]["origins"] == 258
    assert "91.2%" in html and "24.9%" in html
    assert paper.interval(watch["gap_pp"]["scale"], 1) in html
    assert cue["italy"]["60"]["eligible"] == 2
    assert "Withheld" in next(x for x in paper.quantiles(cue) if "Italy" in x)
    assert "Italy" not in "".join(paper.cues(cue))
    assert "6.89%" in html and "0.86%" in html
