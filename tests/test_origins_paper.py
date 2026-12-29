"""Check both no-script articles against the published simulation grid."""

from tools.evidence import origins_paper as paper


def test_grouped_entry_times_include_both_directions_and_limits():
    r = paper.load()
    html = paper.PAGE.read_text(encoding="utf8")
    assert html == paper.render()
    assert "<script" not in html and "default-src 'none'" in html
    assert 'href="origins.html"' in paper.PAGE.with_name("index.html").read_text()
    for language, prefix in [("ko", ""), ("en", "en-")]:
        copy = html.split(f'<article lang="{language}">', 1)[1].split("</article>", 1)[0]
        assert copy.count("<section id=") == 9 and copy.count("<figcaption>") == 5
        assert copy.count('role="img"') == 5 and copy.count("<table>") == 3
        for slug in ("question", "turn", "planned", "resolution", "checks", "limits"):
            assert f'id="{prefix}{slug}"' in copy
        for revision in (paper.PLAN, paper.SCORES, paper.SECOND, paper.RESULT, paper.DEMO):
            assert revision in copy
        for url in ("../#world", "../#world/jets", "../#world/jets/map", "../#world/jets/meal"):
            assert f'href="{url}"' in copy
        for key in ("primary", "history", "exchange", "within_range"):
            for stat in ("min", "max", "median"):
                assert paper.num(r["minute_audit"][key][stat], 3) in copy
        for limit in r["crossing"]["limits"]:
            assert paper.num(limit * 100, 2) + "%" in copy
        for key in ("continuous", "discrete"):
            assert paper.num(100 * r["crossing"][key], 4) + "%" in copy
        for row in r["portion_examples"]:
            assert paper.num(row["marked"], 4) in copy
        assert "1.799" in copy and "1.052" in copy and "10.15125/bath-00608" in copy
        assert "149" in copy and "256" in copy
