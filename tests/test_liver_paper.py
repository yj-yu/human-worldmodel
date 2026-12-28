"""The report must be a self-contained view of the released aggregates."""

import json
import re

from tools.evidence import liver_paper as paper


def test_liver_report_rebuilds_both_editions_from_the_public_aggregates():
    page = paper.PAGE.read_text(encoding="utf-8")
    assert page == paper.render()
    summaries = [
        json.loads((paper.HERE / f"liver_{name}_results.json").read_text(encoding="utf-8"))
        for name in ("position", "context")
    ]
    primary, context = summaries
    editions = re.findall('<article lang="(.*?)">(.*?)</article>', page, re.S)
    assert [lang for lang, _ in editions] == ["ko", "en"]
    for _, body in editions:
        assert body.count("<section>") == 6
        assert body.count('role="img"') == 3
        assert body.count("<table>") == 2
        assert "−0.0000" not in body and "≈0" in body
        assert "14.0%" in body and "12/14" in body
        assert "[-" not in body and "[−0.02828, −0.00870]" in body
        for name in ("local", "shared"):
            assert paper.num(primary["control"]["results"][name]["mae"], 3) in body
        for record in summaries:
            assert record["plan"] in body
        assert primary["source"] in body and primary["revision"] in body
        assert paper.AXIS in body
        assert "../#world/liver/position" in body
        assert "../#world/liver/glul" in body
        assert paper.num(context["control"]["local_vs_shift"]["delta"], 5) in body


def test_liver_report_uses_no_network_or_executable_content_for_reading():
    page = paper.render()
    assert "default-src 'none'" in page and "noindex" in page
    assert not re.search(
        r"""<(script|object|embed|form|base|iframe|link)\b|\s(?:on\w+|src|srcset)=""",
        page,
        re.IGNORECASE,
    )
    assert not re.search(r"(@import|url\s*\()", page, re.I)
    assert paper.signed(-0.00001, 4) == "≈0"
    assert paper.signed(-0.00009, 4) == "−0.0001"
