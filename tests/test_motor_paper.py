"""The paired study shares the actual viewer arrays and aggregate comparisons."""

import numpy as np
from tools.evidence import motor_paper as report


def test_paper_renders_both_languages_from_public_data():
    data = report.load()
    current = report.PAGE.read_text(encoding="utf8")
    assert report.render() == current
    assert "<script" not in current and "default-src 'none'" in current
    index = report.PAGE.with_name("index.html").read_text(encoding="utf8")
    assert index.count('href="motor.html"') == 1
    for lang in ("ko", "en"):
        article = report.edition(data, lang)
        assert article in current
        assert article.count("<section>") == 7
        assert article.count("<svg ") == 10
        assert article.count("<table>") == 5
        assert all(rev in article for rev, _ in report.DECISIONS)
        assert "40 / 40" in article and "−0.003802" in article and "−0.008524" in article
        assert "+0.684 pp" in article and "+0.339 pp" in article
        assert "−0.396" in article
    assert report.contrasts(data[0]) == {"original": [49, 60, 60], "reflected": [14, 12, 12]}
    assert sum(task["count"] for task in data[0]["grid"]["tasks"]) > 2164
    for rev, name in report.DECISIONS:
        assert (report.ATLAS / f"{name}.md").is_file()
        assert len(rev) == 40


def test_edited_window_counts_reconstructed_from_first_visit_only():
    _, _, model, _ = report.load()
    cues, matches, predicted, rest, distinct = report.edited(model)
    assert len(cues) == len(matches) == len(predicted) == 184
    assert (distinct, matches[8], matches[-1]) == (40, 47, 18)
    assert [j for j, x in enumerate(matches) if not x] == [*range(10, 15), *range(16, 27)]
    assert abs(predicted[8] - rest + 0.39598) < 0.00001
    assert np.allclose(predicted[27:], rest, atol=1e-12)
    assert min(predicted) > -1.22 and max(predicted) < 1.22
    assert sum(model["visits"][0]["people"]) == 1771
