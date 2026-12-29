"""Keep the public study and embedded comparison tied to the same scores."""

import pytest
from tools.evidence import beat_paper, beat_report


def test_study_matches_paired_aggregate_files_and_release():
    dev, external = beat_report.reports()
    assert beat_report.DEST.read_text() == beat_report.render()
    summary = beat_report.summaries()
    assert list(summary["blocks"]) == list(beat_report.NAMES)
    rows = list(summary["blocks"].values())
    assert sum(r["rows"] for r in rows) == 18841
    for block, shown in zip(beat_report.blocks(dev, external), rows, strict=True):
        actual = block["all"]
        assert actual["mae_ms"] == shown["mae_ms"]
        assert shown["ci95"] == actual["difference_ms"]["ci95"]
        assert shown["mean"] == pytest.approx(
            actual["mae_ms"]["fresh"] - actual["mae_ms"]["history"], abs=1e-7
        )
        assert shown["people"] == shown["win"] + shown["loss"] + shown["tie"]
        assert shown["rows"] == actual["rows"]
    assert rows[0]["mean"] < 0 < rows[1]["mean"]
    assert rows[1]["win"] == 4
    assert all(r["ci95"][0] < 0 < r["ci95"][1] for r in rows[1:])
    assert summary["descriptive"]["people"] == 37
    assert sum(summary["criteria"].values()) == 3


def test_bilingual_report_and_offline_training_are_linked():
    article = beat_paper.PAGE.read_text()
    assert article == beat_paper.render()
    assert "<script" not in article
    assert article.count("<section>") == 16
    assert article.count("<svg ") == 6
    assert article.count("<table>") == 10
    for lang in ("ko", "en"):
        part = article.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        for value in (
            "+0.729",
            "−0.164",
            "+1.594",
            "−2.299",
            "23.909",
            "24.639",
            "3,305",
            "3,230",
            "18,841",
            "82031",
            "ODC-By 1.0",
            "Fantasia 1.0.0",
            "CEBS 1.0.0",
            "333 Hz",
            "5,000 Hz",
            "../#world/beats/train",
            "../#world/beats/study",
            "../#world/beats",
            "08 / 08",
            beat_paper.PLAN,
            beat_paper.DECISION,
            beat_paper.CHANNELS,
            beat_paper.RESULTS,
            beat_paper.BROWSER,
        ):
            assert value in part
    assert 'href="beat.html"' in beat_paper.PAGE.with_name("index.html").read_text()
