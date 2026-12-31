"""Keep the two-laboratory joint power report reproducible."""

from html.parser import HTMLParser

from tools.evidence import joint_power_paper as paper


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


def test_joint_power_report_uses_held_out_errors_and_pooled_examples():
    page = paper.render()
    assert page == paper.PAGE.read_text(encoding="utf-8")
    assert "default-src 'none'" in page
    parser = Report()
    parser.feed(page)
    assert parser.languages == {"ko", "en"}
    assert {"learn", "local", "direct", "methods"} <= parser.ids
    dev, ramp, grid = paper.read()
    for data in (dev, ramp):
        assert paper.BASE + "/commit/" + data["plan"] in parser.links
    for key in grid["source"]:
        assert "https://doi.org/" + key in parser.links
    for route in (
        "/power",
        "/power/up",
        "/power/work",
        "/power/direct",
        "/power/overlay",
        "/power/file",
        "/power/test",
    ):
        assert paper.SITE + route in parser.links
    assert page.count("<svg ") == 2
    assert page.count("<polyline ") == 5
    assert page.count("<table>") == 5
    for value in (
        "20.0%",
        "7.6%",
        "14.5%",
        "−2.03",
        "+2.24",
        "55.7%",
        "52.3%",
        "0.17208",
        "0.39542",
        "0.45393",
        "0.36623",
        "0.16366",
        "−0.00264 [−0.00677, +0.00247]",
        "−0.01763 [−0.02878, −0.00675]",
        "0.25318",
        "1.228",
        "0.21569",
        "0.27104",
        "0.5418",
        "0.5603",
        "−0.04605 [−0.05954, −0.03187]",
        "1,190",
        "7,449",
        "0.0541",
        "0.0461",
    ):
        assert value in page
    index = paper.PAGE.with_name("index.html").read_text(encoding="utf-8")
    assert index.count('href="joint-power.html"') == 1
