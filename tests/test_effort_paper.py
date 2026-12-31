"""The hosted study must be reproducible using group data alone."""

from html.parser import HTMLParser

from tools.evidence import effort_paper as paper


class UniqueIds(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.rows = 0
        self.cells = 0
        self.links = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if key := attrs.get("id"):
            assert key not in self.ids
            self.ids.add(key)
        if attrs.get("class") == "row":
            self.rows += 1
        if tag == "i" and "title" in attrs:
            self.cells += 1
        if tag == "a":
            self.links.append(attrs["href"])


def test_effort_paper_uses_complete_group_records_and_identifies_the_two_windows():
    page = paper.render()
    assert page == paper.PAGE.read_text(encoding="utf-8")
    assert "<script" not in page and "default-src 'none'" in page
    parser = UniqueIds()
    parser.feed(page)
    assert parser.rows == 8 and parser.cells == 120
    assert page.count('class="curve"') == 5 and page.count('role="img"') == 5
    assert page.count("<circle ") == 20 and page.count("<table>") == 8
    for stub in ("effort_results", "early_results", "effort_timing"):
        result = paper.get(stub)
        assert any(path.endswith("/commit/" + result["plan"]) for path in parser.links)
    for route in ("", "/study", "/pulse", "/emg", "/motion", "/edit", "/blind"):
        assert paper.SITE + route in parser.links
    for value in (
        "84.70",
        "87.17",
        "60.02",
        "92.61",
        "65.28",
        "176.21",
        "332.80",
        "+4.00 [+1.15, +7.29]",
        "−3.18 [−10.51, +4.16]",
        "−156.59 [−186.91, −124.74]",
        "3.04×",
        "0–120 s",
        "60–120 s",
    ):
        assert value in page
    assert (
        paper.PAGE.with_name("index.html")
        .read_text(encoding="utf-8")
        .count('href="effort.html"')
        == 1
    )
