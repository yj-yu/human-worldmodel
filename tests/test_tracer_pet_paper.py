"""Check the PET draft against both analyses and the source register."""

from html.parser import HTMLParser

from tools.evidence import tracer_pet_paper as paper


class Reader(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.links = []
        self.langs = set()
        self.count = 0
        self.inside = False

    def handle_starttag(self, tag, attrs):
        info = dict(attrs)
        assert tag not in {
            "script",
            "object",
            "img",
            "iframe",
            "video",
            "embed",
            "form",
        }
        if uid := info.get("id"):
            assert uid not in self.ids
            self.ids.add(uid)
        if tag == "a":
            self.links.append(info["href"])
        if tag == "span" and "lang" in info:
            self.langs.add(info["lang"])
        if tag == "div" and info.get("class") == "count":
            self.inside = True
        if tag == "i" and self.inside:
            self.count += 1

    def handle_endtag(self, tag):
        if tag == "div":
            self.inside = False


def test_script_free_pet_report_and_links():
    html = paper.render()
    assert html == paper.PAGE.read_text(encoding="utf-8")
    assert "default-src 'none'" in html
    article = Reader()
    article.feed(html)
    assert article.langs == {"ko", "en"}
    assert {"areas", "models", "pool", "cancellation", "sources"} <= article.ids
    assert html.count("<table>") == 6
    assert article.count == 69
    for link in article.links:
        if link.startswith("#"):
            assert link[1:] in article.ids
        if link.startswith(paper.ROOT):
            assert (paper.HERE / link.removeprefix(paper.ROOT)).is_file()
    assert paper.SITE + paper.ROUTE in article.links
    assert paper.SITE + paper.ROUTE + "/blood" in article.links
    idx = paper.PAGE.with_name("index.html").read_text()
    assert idx.count('href="tracer-pet.html"') == 1
    refs = (paper.PAGE.parents[1] / "15-source-index.md").read_text()
    for _, doi, *_ in paper.REFS:
        assert doi in refs and "https://doi.org/" + doi in article.links


def test_each_site_and_nonwinning_control_remains_visible():
    d, u, c = paper.read()
    html = paper.render()
    for plan in [d["plan"], u["plan"]]:
        assert paper.BASE + "/commit/" + plan in html
    for r, values in d["observed"].items():
        assert paper.pct(values["change_pct"]) in html
        if r != "blood":
            entry = u["error_sources"][r]
            assert f"{entry['better']} / {entry['worse']}" in html
            for k in ("blood_sq", "partition_sq", "cross", "error_sq"):
                assert paper.n(entry[k], 4, k == "cross") in html
    for metrics in d["scores"].values():
        assert paper.n(metrics["liver"]["factor"], 3) in html
        assert paper.n(metrics["tissues"]["factor"], 3) in html
        assert paper.n(metrics["liver"]["mae"]) in html
    for t in ("baseline", "given_blood"):
        for metrics in u[t]["scores"].values():
            assert paper.n(metrics["tissues"]["factor"], 5) in html
    lo = c["checks"]["urine_glucose_followup"]["sample"]["min_sd"]
    assert paper.n(lo) in html and "18 / 69" in html
