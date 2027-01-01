"""The public draft is generated only from verified aggregates and a synthetic example."""

from html.parser import HTMLParser
from math import isclose

import numpy as np
import pytest

from tools.evidence import cohort_paper as paper


class Review(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.ids = set()
        self.rows = []
        self.languages = set()
        self.figures = 0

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
            "use",
            "canvas",
            "audio",
        }
        assert not any(k.startswith("on") or k == "src" for k in info)
        if key := info.get("id"):
            assert key not in self.ids
            self.ids.add(key)
        if tag == "a":
            self.links.append(info["href"])
        if tag == "span" and "lang" in info:
            self.languages.add(info["lang"])
        if tag == "table":
            self.rows.append(0)
        if tag == "tr":
            self.rows[-1] += 1
        if tag == "figure":
            self.figures += 1


def test_paper_is_live_linked_bilingual_and_self_contained():
    html = paper.render()
    assert html == paper.PAGE.read_text(encoding="utf-8")
    assert "default-src 'none'" in html
    seen = Review()
    seen.feed(html)
    assert seen.languages == {"ko", "en"}
    assert seen.ids == {
        "ko",
        "en",
        "population",
        "profile",
        "registry",
        "cases",
        "subgroups",
        "resampling",
        "sources",
    }
    assert seen.rows == [6, 3, 11, 8, 5, 8, 5, 4]
    assert seen.figures == 5 and html.count("<svg ") == 3
    assert (
        paper.PAGE.with_name("index.html")
        .read_text()
        .count('href="virtual-trials.html"')
        == 1
    )
    src = (paper.PAGE.parents[1] / "15-source-index.md").read_text()
    x = paper.read()
    for k in x["forecast"]["studies"]:
        assert k in src and paper.STUDY + k + "?tab=results" in seen.links
    for pmid in [*paper.PAPERS.values(), *paper.CONTEXT.values()]:
        assert (
            f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/" in seen.links
            and str(pmid) in src
        )
    for k in (
        x["forecast"]["plan"],
        x["forecast"]["fit"],
        x["score"]["lock"],
        x["glucose"]["plan"],
        x["subgroup_score"]["lock"],
    ):
        assert paper.BASE + "/commit/" + k in seen.links
    for href in seen.links:
        if href.startswith(paper.ROOT):
            assert (paper.HERE / href.removeprefix(paper.ROOT)).is_file()
        else:
            assert href.startswith(
                ("https://", "../?lang=auto#world/trial", "./index.html")
            )
    for path in (
        "",
        "/design",
        "/individual",
        "/randomized",
        "/validation",
        "/subgroups",
        "/resampling",
    ):
        assert paper.SITE + "/trial" + path in seen.links


def test_private_data_is_unnecessary_for_single_profile_and_every_reported_contrast():
    q, rows = paper.example()
    assert q["age"].tolist() == [68]
    assert rows[0]["egfr"] == pytest.approx(99.91535)
    assert rows[1]["egfr"] == 35
    assert rows[0]["cl"] > rows[1]["cl"]
    assert rows[1]["auc"] > rows[0]["auc"]
    assert rows[1]["h"] > rows[0]["h"]
    for r in rows:
        assert r["delta"][0] == 0
        assert isclose(r["delta"][-1], r["h"])
        assert np.all(np.diff(r["delta"]) <= 0)
        assert isclose(r["level"][0], r["level"][-1])
    study = paper.read()
    table = paper.registry(study)
    assert table.count("<tr>") == 19
    for k, arms in study["score"]["primary"].items():
        row = next(s for s in table.split("<tr>") if paper.trial(k) in s)
        for key, v in arms.items():
            assert paper.n(v["truth"]) in row
            assert (
                paper.n(
                    study["forecast"]["studies"][k]["arms"][key]["predicted"][
                        "matched"
                    ],
                    3,
                )
                in row
            )
            assert paper.fmt(v["errors"]["matched"]) in row
    assert all(
        s in paper.gradients(study)
        for s in ("0.000107", "−0.24 / −0.30", "+0.100 / +0.118", "0.3233")
    )
    assert all(
        s in paper.dispersion(study)
        for s in ("3,105", "613", "1,953", "8 / 17", "0 / 7")
    )
    assert all(
        s in paper.cases(study)
        for s in ("−40.18", "−56.32", "−20.05", "0.409", "0.384", "0.108")
    )
    assert all(s in paper.lead(study) for s in ("0.175", "0.103", "−0.059 / +0.014"))


def test_any_archived_result_change_requires_review(monkeypatch):
    for key in paper.DIGEST:
        with monkeypatch.context() as m:
            m.setitem(paper.DIGEST, key, "0" * 64)
            with pytest.raises(ValueError, match="changed report inputs"):
                paper.render()
