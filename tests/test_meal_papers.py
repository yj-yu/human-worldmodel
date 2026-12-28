"""Reproducibility and disclosure checks for both Reading drafts."""

import json
import re

from tools.evidence import meal_papers as papers


def test_reading_drafts_cover_both_plans_and_all_paired_intervals():
    raw = json.loads((papers.HERE / papers.FILE).read_text(encoding="utf-8"))
    index = (papers.PAGES / "index.html").read_text(encoding="utf-8")
    for name, study, n in [("bite", "food", 4), ("breakfast", "breakfast", 6)]:
        published = (papers.PAGES / f"{name}.html").read_text(encoding="utf-8")
        assert papers.render(name) == published
        assert index.count(f'href="{name}.html"') == 1
        assert (
            "<script" not in published
            and "default-src 'none'" in published
            and 'content="noindex"' in published
        )
        assert "동료 심사 전" in published and "Before peer review" in published
        ids = re.findall(' id="([^"]+)"', published)
        assert len(set(ids)) == len(ids)
        assert all(x in ids for x in re.findall(' for="([^"]+)"', published))
        for lang in ("ko", "en"):
            article = published.split(f'<article lang="{lang}">')[1].split("</article>")[0]
            assert article.count("<section>") == article.count("</footer>") == 5
            assert article.count('type="radio"') == n
            assert article.count('role="img"') == 2
            assert f'href="{papers.ROUTE}"' in article
            assert f"https://doi.org/{raw['dataset']}" in article and "CC BY 4.0" in article
            for key in ("plan", "initial_plan"):
                assert f"/blob/{raw[key]}/tools/evidence/{papers.PLAN}" in article
            assert f"/blob/{papers.REV}/tools/evidence/{papers.FILE}" in article
            for record in raw[study]["contrasts"].values():
                assert papers.num(record["estimate"], 4) in article
                assert papers.ci(record["ci95"]) in article
            target = "preparation_minus_ingredient" if study == "food" else "G_minus_D"
            assert papers.ci(raw[study]["contrasts"][target]["ci97_5"]) in article
            assert all(f'id="{lang}-choice-{i}"' in article for i in range(n))
            if study == "food":
                assert all(
                    item in article for item in ("0.2769", "0.3170", "0.2455", "0.2605", "8.72", "10.04")
                )
            else:
                assert all(
                    item in article for item in ("115.7", "0.547", "0.584", "0.5596", "0.5545", "999")
                )
                for minute, value in raw[study]["scores"]["G"]["targets"].items():
                    assert f'<th scope="row">{minute}</th>' in article
                    assert papers.num(value["mae"], 3) in article
