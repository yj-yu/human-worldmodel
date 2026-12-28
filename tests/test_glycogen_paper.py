"""Regenerate the two editions without accessing the network or participant data."""

import json
import re

from tools.evidence import glycogen_paper as paper


def test_glycogen_editions_include_means_limits_and_frozen_scores():
    page = paper.PAGE.read_text(encoding="utf-8")
    assert page == paper.render()
    data = json.loads((paper.HERE / "glycogen_transfer_results.json").read_text(encoding="utf-8"))
    parts = re.findall('<article lang="(.*?)">(.*?)</article>', page, re.S)
    assert [lang for lang, _ in parts] == ["ko", "en"]
    for _, body in parts:
        assert body.count("<section>") == 6
        assert body.count('role="img"') == 4 and body.count("<figcaption>") == 4
        assert body.count("<table>") == 3
        assert data["plan"] in body and paper.REVISION in body
        assert "CC BY" in body and all("https://doi.org/" + doi in body for doi in data["source"])
        assert paper.signed(data["primary_difference"], 2) in body
        for measured, predicted in zip(data["windows"]["delta"], data["windows"]["predictions"]["uptake"]):
            assert paper.num(measured) in body
            assert paper.signed(predicted - measured, 2) in body
        for name, score in data["windows"]["scores"].items():
            assert paper.num(score["mae"]) in body
            assert paper.num(data["dinner"]["scores"][name]["mae"]) in body
        for case in data["sensitivity"].values():
            assert paper.num(case["scores"]["uptake"]["mae"]) in body
        assert "../#world/liver/glycogen" in body


def test_glycogen_report_can_be_read_without_external_content():
    page = paper.render()
    assert "default-src 'none'" in page and "noindex" in page
    assert not re.search(
        r"""<(script|object|embed|form|base|iframe|link)\b|\s(?:on\w+|src|srcset)=""",
        page,
        re.IGNORECASE,
    )
    assert not re.search(r"(@import|url\s*\()", page, re.I)
