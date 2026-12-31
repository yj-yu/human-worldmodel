"""Keep the public alert counts separate from probability error."""

from html.parser import HTMLParser

from tools.evidence import activity_change_paper as paper


class Report(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.links = []
        self.languages = set()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if key := a.get("id"):
            assert key not in self.ids
            self.ids.add(key)
        if tag == "a":
            self.links.append(a["href"])
        if tag == "span" and "lang" in a:
            self.languages.add(a["lang"])
        assert tag not in {"script", "iframe", "embed", "object"}


def test_activity_change_paper_matches_locked_studies():
    page = paper.render()
    assert page == paper.PAGE.read_text(encoding="utf-8")
    assert "default-src 'none'" in page
    parser = Report()
    parser.feed(page)
    assert parser.languages == {"ko", "en"}
    assert {"exercise", "daily", "methods", "calibration"} <= parser.ids
    for name in ("effort_onset", "everyday"):
        body = paper.verified(name)
        assert paper.BASE + "/commit/" + body["plan"] in parser.links
    for route in ["/daily/change", "/effort/clock/onset", "/daily/return"]:
        assert paper.SITE + route in parser.links
    assert page.count('class="tracks"') == 6
    assert page.count("<table>") == 3
    for value in (
        "0.033415",
        "0.020082",
        "54 / 123",
        "−0.013333",
        "−0.012065",
        "−0.04576",
        "0.23893",
        "0.19316",
        "0.11467",
        "401 / 715",
        "5.16",
        "33.8%",
        "68.1%",
        "11.04",
        "25.84",
        "−0.00619 [−0.01880, +0.00337]",
        "7/18",
    ):
        assert value in page
    index = paper.PAGE.with_name("index.html").read_text(encoding="utf8")
    assert index.count('href="activity-change.html"') == 1
