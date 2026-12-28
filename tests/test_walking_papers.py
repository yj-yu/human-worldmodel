"""Both articles and the study panel must track the same versioned aggregates."""

import json

from tools.evidence import meal_breaks_assets, walking_papers


def test_walking_articles_match_the_versioned_aggregates_and_link_to_their_bodies():
    root = walking_papers.PAGES
    index = (root / "index.html").read_text(encoding="utf-8")
    for name, prefix, expected, suffix in (
        ("sitting", "meal_breaks", ("26.66%", "6.24%"), ""),
        ("incline", "incline", ("7.45°", "4.94°"), "/layers/FJ3365"),
    ):
        file = f"{prefix}_results.json"
        data = json.loads((walking_papers.HERE / file).read_text())
        raw = (root / f"{name}.html").read_text(encoding="utf-8")
        assert raw == walking_papers.render(name)
        assert f'href="{name}.html"' in index
        assert "<script" not in raw and "default-src 'none'" in raw and 'content="noindex"' in raw
        assert "동료 심사 전" in raw and "Before peer review" in raw
        for lang in ("ko", "en"):
            body = raw.split(f'<article lang="{lang}">')[1].split("</article>")[0]
            assert body.count("<section>") == body.count("</footer>") == 5
            assert f'href="../#world/motion/compare/breaks{suffix}"' in body
            assert f"/blob/{data['plan']}/tools/evidence/{prefix.upper()}_PLAN.md" in body
            assert f"/blob/{walking_papers.REV[name]}/tools/evidence/{file}" in body
            assert all(item in body for item in expected)
            if name == "incline":
                assert body.count('type="radio"') == 3
                for i, speed in enumerate(["2.88", "3.60", "4.32"]):
                    assert f'for="{lang}-pace-{i}">{speed} km/h' in body
                    assert f'id="{lang}-pace-{i}"' in body


def test_meal_panel_is_limited_to_the_prespecified_group_summaries():
    raw = meal_breaks_assets.OUTPUT.read_text(encoding="utf-8")
    assert raw == meal_breaks_assets.render()
    data = json.loads(raw.split("MealBreakEvidence = ")[1].rstrip(";\n"))
    assert set(data) == {"n", "insulin", "glucose"} and data["n"] == 18
    for key in ("insulin", "glucose"):
        assert set(data[key]) == {"observed_percent", "model_percent", "calibrated_minus_mean"}
        for estimate, lower, upper in data[key].values():
            assert lower < estimate < upper
