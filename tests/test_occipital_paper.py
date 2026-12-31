"""The site and both print editions must track the frozen comparisons."""

from tools.evidence import occipital_paper as paper
from tools.evidence import occipital_score as score


def test_two_editions_keep_calibration_limits_and_all_visit_scores():
    records = paper.load()
    current = paper.PAGE.read_text(encoding="utf8")
    index = paper.PAGE.with_name("index.html").read_text(encoding="utf8")
    assert index.count('href="brain.html"') == 1
    count = index.count('class="study"')
    assert count == len(list(paper.PAGE.parent.glob("*.html"))) - 1
    assert f"{count}편" in index and f"{count} research drafts" in index
    assert "<script" not in current and "default-src 'none'" in current
    for lang in ("ko", "en"):
        article = paper.edition(records, lang)
        assert article in current
        assert article.count("<section>") == 7 and article.count("<figcaption>") == 3
        assert article.count('role="img"') == 6 and article.count("<circle ") == 50
        assert article.count("<details>") == 16 and article.count("<table>") == 43
        for rev in (paper.PLAN, paper.AXES, paper.LOCK, paper.DECISION, paper.STRESS):
            assert rev in article
        for k in ("lean", "t1d", "week0"):
            assert "https://doi.org/" + records["source"][k]["doi"] in article
        for key in (
            "CC BY 4.0",
            "../#world/brain/study",
            "12.2",
            "15.75",
            "0.00358",
            "5.709–9.267",
            "6.214–8.418",
        ):
            assert key in article
        for clock in records["scores"]["clock"].values():
            for rule in score.ALIGNMENTS:
                for values in clock["paired"][rule].values():
                    for visit in score.VISITS:
                        for row in values["visits"][visit].values():
                            cells = [
                                paper.num(row["mae"], 4),
                                paper.signed(row["bias"]),
                                paper.num(row["early"], 4),
                                paper.num(row["late"], 4),
                            ]
                            assert "".join(f"<td>{q}</td>" for q in cells) in article
