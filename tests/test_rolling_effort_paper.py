"""Both languages and the 3D simulator use the same frozen rolling study."""

from html.parser import HTMLParser

from tools.evidence import rolling_effort_paper as paper


class Article(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.links = []
        self.dots = []
        self.charts = 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if key := attrs.get("id"):
            assert key not in self.ids
            self.ids.add(key)
        if tag == "a":
            self.links.append(attrs["href"])
        if tag == "svg":
            assert attrs["role"] == "img"
            self.charts += 1
            self.dots.append(0)
        if tag == "circle":
            self.dots[-1] += 1


def test_rolling_paper_includes_every_forecast_and_the_failed_detector():
    page = paper.render()
    assert page == paper.PAGE.read_text(encoding="utf-8")
    assert "<script" not in page and "default-src 'none'" in page
    parser = Article()
    parser.feed(page)
    assert parser.charts == 5 and parser.dots == [3 * 16] * 5
    assert page.count("<table>") == 5
    record = paper.e.get("rolling_effort_results")
    assert paper.BASE + "/commit/" + record["plan"] in parser.links
    for route in ("", "/edit", "/network", "/results", "/alerts"):
        assert paper.e.SITE + "/clock" + route in parser.links
    for value in (
        "3,515",
        "138.39",
        "120.33",
        "118.66",
        "178.92",
        "182.87",
        "356.42",
        "239.16",
        "−18.06 [−20.96, −15.15]",
        "−17.64 [−21.02, −14.08]",
        "0.033746",
        "0.033415",
        "−0.000331 [−0.001494, +0.000752]",
        "22 of 133",
        "전환을 한 번도 맞히지 못했습니다",
        "every switch was missed",
    ):
        assert value in page
    assert (
        paper.PAGE.with_name("index.html")
        .read_text(encoding="utf-8")
        .count('href="rolling-effort.html"')
        == 1
    )
