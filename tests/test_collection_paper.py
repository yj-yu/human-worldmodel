"""The article and learning view use the same locked comparison."""

from tools.evidence import collection_paper as paper


def test_two_cup_publication_tracks_fixed_and_exploratory_scores():
    html = paper.PAGE.read_text()
    assert html == paper.render()
    assert "<script" not in html
    assert html.count("<svg ") == 10 and html.count("<table>") == 12
    assert html.count("<section id=") == 16
    assert 'href="collection.html"' in paper.PAGE.with_name("index.html").read_text()
    main = paper.report("results")
    later = paper.report("median")
    q = main["test"]
    assert q["ties"] == 0 and q["wins"] == 608 and not main["promising"]
    for lang, prefix in (("en", "en-"), ("ko", "")):
        part = html.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        for slug in ["anatomy", "protocol", "sources"]:
            assert f'id="{prefix}{slug}"' in part
        for frozen in (paper.PLAN, paper.SCORES, paper.JETS, paper.FITS):
            assert frozen in part
        for key in paper.ORDER:
            for metric in ["mae", "bias", "rmse", "median_ae"]:
                assert paper.num(q["scores"][key][metric]) in part
            assert paper.num(main["radii"][key]) in part
        assert paper.num(q["delta"], 3) in part
        assert paper.num(later["test"]["history"]["mae"]) in part
        for s in q["stability"]:
            assert paper.num(s, 3) in part
        for route in ("", "/grid", "/study"):
            assert f'href="../#world/jets{route}"' in part
