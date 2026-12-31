"""Keep the held-person results in sync across two activity studies."""

from html.parser import HTMLParser

from tools.evidence import motion_forecast_paper as paper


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


def test_forecast_report_reproduces_frozen_activity_studies():
    page = paper.render()
    assert page == paper.PAGE.read_text(encoding="utf-8")
    assert "default-src 'none'" in page
    parser = Report()
    parser.feed(page)
    assert parser.languages == {"ko", "en"}
    assert {"recognition", "forecast", "confidence", "methods"} <= parser.ids
    for name in ("daily_posture", "daily_context"):
        body = paper.a.verified(name)
        assert paper.BASE + "/commit/" + body["plan"] in parser.links
    assert paper.BASE + "/commit/" + body["freeze"] in parser.links
    for route in (
        "/daily/context",
        "/daily/forecast",
        "/daily/down",
        "/daily/manual",
        "/daily/online",
    ):
        assert paper.SITE + route in parser.links
    assert page.count('class="met"') == 5
    assert page.count("<table>") == 3
    for value in (
        "90.9%",
        "80.9%",
        "13.0%",
        "63.9%",
        "−0.21062",
        "−0.04213 [−0.05441, −0.02812]",
        "−0.01968",
        "+0.00429 [−0.00200, +0.01043]",
        "0 / 241",
        "0 / 233",
        "0 / 148",
        "0 / 237",
        "9.8%",
        "61.6%",
        "1.7%",
        "38,848",
        "13,776",
        "0.00626",
    ):
        assert value in page
    index = paper.PAGE.with_name("index.html").read_text(encoding="utf-8")
    assert index.count('href="motion-forecast.html"') == 1
