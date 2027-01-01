"""Guard matched time grids, registered percentages and physical-path results in draft 72."""

from html.parser import HTMLParser

import pytest

from tools.evidence import plasma_recovery_paper as paper


class Audit(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.links = []
        self.langs = set()
        self.counts = []

    def handle_starttag(self, tag, attrs):
        info = dict(attrs)
        assert tag not in {
            "script",
            "img",
            "iframe",
            "embed",
            "object",
            "video",
            "form",
            "use",
        }
        assert not any(name.startswith("on") for name in info)
        if ident := info.get("id"):
            assert ident not in self.ids
            self.ids.add(ident)
        if tag == "a":
            self.links.append(info["href"])
        if tag == "span" and "lang" in info:
            self.langs.add(info["lang"])
        if tag == "table":
            self.counts.append(0)
        if tag == "tr":
            self.counts[-1] += 1


def test_publication_is_self_contained_and_links_back_to_each_lock():
    html = paper.render()
    assert paper.PAGE.read_text(encoding="utf-8") == html
    assert "default-src 'none'" in html
    seen = Audit()
    seen.feed(html)
    assert seen.langs == {"ko", "en"}
    assert seen.ids == {
        "ko",
        "en",
        "sources",
        "formulation",
        "late",
        "sampling",
        "recovery",
    }
    assert seen.counts == [8, 3, 6, 8, 6, 7]
    assert html.count("<svg ") == 2
    assert html.count("<circle ") == 21
    meta = paper.read()
    for key in ("reference_score", "reference_late_score", "urinary_trial_score"):
        assert paper.BASE + "/commit/" + meta[key]["lock"] in seen.links
    for path in (
        paper.REF,
        paper.SAM,
        paper.REG,
        paper.REF + "/jiang",
        paper.SAM + "/zhao",
        paper.REG + "/1245.2",
    ):
        assert paper.SITE + path in seen.links
    docs = paper.PAGE.parents[1]
    index = (docs / "15-source-index.md").read_text(encoding="utf-8")
    for pid in paper.PAPERS.values():
        assert (
            str(pid) in index
            and f"https://pubmed.ncbi.nlm.nih.gov/{pid}/" in seen.links
        )
    for key in paper.STUDIES:
        assert key in index and "https://clinicaltrials.gov/study/" + key in seen.links
    for addr in seen.links:
        if addr.startswith(paper.ROOT):
            assert (paper.HERE / addr.removeprefix(paper.ROOT)).is_file()
    assert (
        paper.PAGE.with_name("index.html")
        .read_text()
        .count('href="plasma-recovery.html"')
        == 1
    )


def test_same_clock_both_paths_and_all_recovery_rows():
    x = paper.read()
    short = x["reference_fit"]
    long = x["reference_late_fit"]["cases"]
    masses = paper.masses(short)
    assert paper.n(masses["chen"]["ratio"]) == "9.55"
    assert paper.n(masses["jiang"]["ratio"]) == "9.06"
    assert max(r["gap"] for r in masses.values()) < 0.5
    late = paper.late(x)
    report = paper.correction(x)
    for stats in x["reference_score"]["starts"][paper.AA]["pooled"]["all"].values():
        assert paper.n(stats["mae"], 3) in report
        assert paper.n(stats["factor"], 4) in report
    for trial in ("chen", "jiang"):
        sample = x["reference_late_score"]["cases"][trial]
        assert sample["hours"] == long[trial]["hours"]
        starts = long[trial]["models"]["test"]["starts"]
        for a, b, obs in zip(
            starts["primary"]["plasma"],
            starts["alternative"]["plasma"],
            sample["observed"],
            strict=True,
        ):
            assert a < obs < b
            for value in (a, b, obs):
                assert paper.n(value) in late
    reg = x["urinary_trial_score"]
    assert list(reg["observed"]) == list(paper.STUDIES)
    report = paper.recovery(x)
    for nct, arms in reg["observed"].items():
        for dose, time in arms.items():
            assert f"{paper.STUDIES[nct]} · {dose}" in report
            assert " / ".join(paper.n(time[k]) for k in ("first", "steady")) in report
    for field in ("first", "overall", "steady"):
        for method in ("auc_nominal", "auc_calibrated"):
            assert paper.n(reg[field]["scores"][method]["mae"], 3) in report
    assert "8.60%" in report and "13.56%" in report
    assert "0.10127" in paper.sampling(x)


def test_input_drift_requires_review(monkeypatch):
    monkeypatch.setitem(paper.DIGEST, "reference_score", "0" * 64)
    with pytest.raises(ValueError, match="changed inputs"):
        paper.render()
