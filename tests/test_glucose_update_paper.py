"""Audit the bilingual oral challenge report against both locked comparisons."""

from html.parser import HTMLParser
from statistics import fmean

from tools.evidence import glucose_update_paper as p


class Article(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.languages = set()
        self.links = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        assert tag not in {"script", "iframe", "embed", "object", "img", "form"}
        if k := a.get("id"):
            assert k not in self.ids
            self.ids.add(k)
        if tag == "span" and "lang" in a:
            self.languages.add(a["lang"])
        if tag == "a":
            self.links.append(a["href"])


def test_published_glucose_forecast_provenance():
    text = p.render()
    assert text == p.PAGE.read_text(encoding="utf-8")
    assert "default-src 'none'" in text
    assert text.count("<svg ") == 2 and text.count("<table>") == 4
    page = Article()
    page.feed(text)
    assert page.languages == {"en", "ko"}
    assert {"first", "second", "limits", "sources"} <= page.ids
    assert all(v[1:] in page.ids for v in page.links if v.startswith("#"))
    for k in ("", "/change", "/update"):
        assert p.SITE + p.ROUTE + k in page.links
    for item in page.links:
        if item.startswith(p.ROOT):
            assert (p.HERE / item.removeprefix(p.ROOT)).exists()
    q, r, b, v, u = p.read()
    for sha in [q["plan"], v["plan"], r["archive"], u["archive"]]:
        assert p.BASE + "/commit/" + sha in page.links
    assert b["sha256"] == r["sha256"]
    assert len({key for _, key, *_ in p.references}) == 10
    bibliography = (p.PAGE.parents[1] / "15-source-index.md").read_text()
    for _, key, *_ in p.references:
        assert "https://doi.org/" + key in page.links
        assert key in bibliography
    index = p.PAGE.with_name("index.html").read_text()
    assert index.count('href="glucose-update.html"') == 1


def test_every_pooled_result_and_the_failure_cases_survive_rendering():
    text = p.render()
    _, r, b, _, u = p.read()
    for z in (r["level"], r["change"], r["parallel"]):
        for m in ("gamma", "equal", "straight", "hold", "damped"):
            assert p.n(p.mae(z, m)) in text
    for m, row in u["methods"].items():
        assert p.n(row["pooled"]["mae"]) in text
        assert p.delta(row["pooled"]["bias"]) in text
        if m in ("straight", "offset"):
            assert all(p.n(v["mae"]) in text for v in row["studies"].values())
    scores = [
        u["methods"]["offset"]["studies"][k]["mae"]
        - u["methods"]["straight"]["studies"][k]["mae"]
        for k in u["wins"]
    ]
    leave = [fmean(scores[:i] + scores[i + 1 :]) for i in range(len(scores))]
    assert p.span([min(leave), max(leave)]) in text
    for value in (
        "19.24",
        "7.84",
        "+24.33",
        "60.1",
        "84.4",
        "6.63",
        "−13.96",
        "−8.71",
        "12.61",
        "10.01",
        "−0.54",
        "−3.32",
        "±0.78",
        "8.88",
        "16.84",
        "0.27",
        "0.15",
        "−4.1",
        p.span(b["level"]["pooled"]),
    ):
        assert value in text
