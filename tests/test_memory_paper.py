"""A manuscript builds offline from the locked evidence and keeps time points separate."""

from __future__ import annotations

import pytest

from tools.evidence import memory_paper as m


def test_regenerate_forecasts_and_source_links():
    raw = m.PAPER.read_text(encoding="utf-8")
    assert m.render(raw) == raw
    wrong = raw.replace('data-label="Scaled">0.84336', 'data-label="Scaled">9999')
    assert wrong != raw and m.render(wrong) == raw
    with pytest.raises(ValueError, match="marker|region"):
        m.render(raw.replace("<!-- end hidden -->", ""))
    data = m.load()
    for key, source in data.items():
        assert source["plan"] in raw, key
        assert key + "_results.json" in raw
    primary = data["glucdict"]["local"]["recovery"]["complete"]["none"]
    assert m.interval(primary["changes"][m.PRIMARY]["scaled"]) in raw
    assert (
        m.interval(
            data["personal"]["brno"]["ordinary"]["changes"][
                data["personal"]["primary"]
            ]["scaled"]
        )
        in raw
    )
    assert "13 folders" in raw and "12 participants" in raw
    assert "AI assisted" in raw and "No peer review or submission" in raw
    assert "pmid:38636956" in m.SOURCES


def test_different_support_for_ordinary_masked_and_aligned_issues():
    record = m.load()
    for key, wanted in zip(
        m.SITES,
        [
            (21659, 19440, 19088),
            (3759, 3695, 3524),
            (2035, 1971, 1759),
            (2032, 1975, 1770),
        ],
        strict=True,
    ):
        rec, state = m.rows(record, key)
        masked = state["restore"]["0"]
        archive = rec["complete"]["none"]
        assert (
            state["ordinary"]["issued"],
            masked["issued"],
            archive["issued"],
        ) == wanted
        assert len(archive["used"]) == 2 and len(masked["used"]) == 3
        assert all(z["used"] == archive["used"] for z in rec["complete"].values())
        assert all(z["used"] == masked["used"] for z in state["restore"].values())
        assert m.support(masked) == m.support(archive)
        assert record["personal"][key]["overlap"]["used"] == archive["used"]
    assert record["glucdict"]["local"]["recovery"]["silent"]["issued"] == 0
    assert (
        record["glucdict"]["local"]["recovery"]["sensitivity"][m.PRIMARY]["merges"]
        == 78
    )
    assert record["personal"]["brno"]["ordinary"]["changes"][
        "stream_linear_minus_summary_linear"
    ]["scaled"]["change"] == pytest.approx(-0.000008)
