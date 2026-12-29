"""The public page labels the two studies and uses the release arrays."""

import numpy as np
from tools.evidence import motor_sequence_paper as report


def test_transferred_and_refitted_comparisons_are_distinct_in_both_languages():
    data = report.load()
    current = report.PAGE.read_text(encoding="utf8")
    assert report.render() == current
    assert "<script" not in current and "default-src 'none'" in current
    assert report.PAGE.with_name("index.html").read_text(encoding="utf8").count('href="sequence.html"') == 1
    for lang in ["ko", "en"]:
        article = report.edition(data, lang)
        assert article in current
        assert article.count("<section>") == 7
        assert article.count("<table>") == 2
        assert article.count("<svg ") == 5
        assert article.count('role="img" aria-label=') == 5
        for link in [
            report.RELEASE,
            data["summary"]["plan"],
            data["shape"]["plan"],
            data["summary"]["doi"],
        ]:
            assert link in article
        for txt in [
            "+0.790",
            "+1.046",
            "−0.0038",
            "+0.0490",
            "+0.0479",
            "−0.0015",
            "10 / 10",
            "4 / 10",
            "11,876",
            "20,275",
        ]:
            assert txt in article
        assert "../#world/brain/motor/sequence" in article and "./motor.html" in article


def test_study_series_uses_the_published_contrast_medians_including_their_gaps():
    data = report.load()
    traces = np.stack([report.unpack(data, i) for i in range(len(data["schedules"]))])
    assert traces.shape == (20, 104, 27)
    assert np.isnan(traces).all(axis=2).sum() == 3
    assert (np.isnan(traces).all(axis=2) == np.isnan(traces).any(axis=2)).all()
    a = traces[0]
    assert np.isfinite(a).all()
    assert (a[:, 8] <= a[:, 5]).all() and (a[:, 5] <= a[:, 11]).all()
    assert (a[8, 5], a[8, 18]) == (0.790, 1.046)
    assert a[8, 5] != a[8, 0] - a[8, 1]
    assert data["summary"]["frozen"]["main"]["frames"] == 11876
    assert data["summary"]["refit"]["leftRightHand"]["frames"] == 20275
