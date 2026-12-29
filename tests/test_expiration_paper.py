"""The paper must reproduce both the stopped gate and the post hoc audit."""

from tools.evidence import expiration_paper as report


def test_expiration_draft_renders_both_languages_from_aggregate_results():
    data = report.load()
    current = report.PAGE.read_text(encoding="utf8")
    assert report.render() == current
    assert "<script" not in current and "default-src 'none'" in current
    assert (
        report.PAGE.with_name("index.html").read_text(encoding="utf8").count('href="expiration.html"') == 1
    )
    for lang in ("ko", "en"):
        article = report.edition(data, lang)
        assert article in current
        assert article.count("<section>") == 8
        assert article.count("<table>") == 7
        assert article.count("<svg ") == 6
        assert article.count('role="img" aria-label=') == 6
        for link in (
            report.study.PLAN,
            report.LOCK,
            report.RELEASE,
            report.audit.PLAN,
            report.AUDITED,
            "../#world/expiration",
            "../#world/expiration/train",
            "10.1164/rccm.201908-1590ST",
        ):
            assert link in article
        for label in (
            "+32.99 [+27.24, +38.73]",
            "−16.51 [−18.80, −14.23]",
            "+4.50 [+2.95, +6.04]",
            "50.84",
            "4.7144",
            "3,697",
            "2,992",
            "56.58%",
            "219/1,400 (15.64%)",
            "92/2,608 (3.53%)",
        ):
            assert label in article
        for label in (
            ["멈췄다", "사후 분석", "경고"] if lang == "ko" else ["second failed", "POST HOC", "warning"]
        ):
            assert label in article


def test_post_hoc_intervals_use_both_signs():
    _, audit = report.load()
    bands = audit["original"]["bands"]["comparisons"]
    assert [report.spans(row)[0::2] for row in bands] == [(47, 44), (6, 44), (26, 15), (50, 46), (50, 49)]
