"""Verify both articles and the numerical data behind the residence figures."""

import numpy as np
import pytest

from tools.evidence import residence_paper as paper


def test_paired_residence_article_retains_limits_references_and_model_failure():
    doc = paper.PAGE.read_text(encoding="utf8")
    assert paper.render() == doc
    assert "<script" not in doc and "default-src 'none'" in doc
    assert 'href="residence.html"' in paper.PAGE.with_name("index.html").read_text()
    report = paper.load()
    for lang, prefix in (("ko", ""), ("en", "en-")):
        article = doc.split(f'<article lang="{lang}">', 1)[1].split("</article>", 1)[0]
        assert article.count("<section id=") == 12
        assert article.count("<figcaption>") == article.count('role="img"') == 9
        assert article.count("<table>") == 4
        for key in (
            "question",
            "cohort",
            "tables",
            "order",
            "rebuild",
            "bound",
            "windows",
            "settings",
            "elapsed",
            "flow",
            "checks",
            "reproduction",
        ):
            assert f'id="{prefix}{key}"' in article
        for tag in ("PLAN", "ORDER", "RECONSTRUCTION", "MIXING", "WINDOWS", "ELAPSED", "CONTINUOUS"):
            revision = getattr(paper, tag)
            assert len(revision) == 40 and revision in article
            int(revision, 16)
        for target in (
            "../#world/jets/body",
            "../#world/jets/dwell",
            "../#world/jets/map",
            "./origins.html",
        ):
            assert f'href="{target}"' in article
        for block in ("all", "within_range"):
            for d in ("5", "15", "30"):
                assert paper.pct(report["dwell"][block][d]["modeled_share"][1]) in article
        for row in report["continuous"]["examples"] + report["continuous"]["uncertain15"]:
            assert paper.pct(row["elapsed_15"]) in article
        for phrase in (
            "1.799",
            "1.052",
            "10.15125/bath-00608",
            "10.1152/ajpendo.00163.2018",
            "16,384",
            "9,870",
            "420",
        ):
            assert phrase in article
        assert "1.39 × 10⁻¹²" in article and "10⁻⁹" in article


def test_three_grouped_images_share_every_entry_and_exit_but_have_different_tails():
    r = paper.load()
    figures = r["figures"]
    entry, renal = (np.asarray(figures[k]) for k in ("entry", "renal"))
    assert len(entry) == len(renal) == 140
    assert np.searchsorted(np.cumsum(entry), 0.5) == 54
    assert np.searchsorted(np.cumsum(renal), 0.5) == 85
    assert entry.dot(np.cumsum(renal) - renal) == pytest.approx(0.2724, abs=0.00005)
    assert (renal - entry) @ np.arange(140) == pytest.approx(25.895, abs=0.0005)
    for key, expected in (("low", 0.1704520), ("model", 0.60700055), ("high", 0.97512993)):
        image = np.zeros((28, 28))
        image[np.triu_indices(28)] = figures["panels"][key]
        assert (image >= 0).all()
        for axis, values in ((0, renal), (1, entry)):
            np.testing.assert_allclose(
                image.sum(axis=axis), values.reshape(28, 5).sum(axis=1), atol=3e-9, rtol=0
            )
        tail = np.array(figures["tails"][key])
        assert len(tail) == 81 and tail[0] == 1 and np.max(np.diff(tail)) <= 0
        assert tail[15] == pytest.approx(expected, abs=1e-7)
    assert r["continuous"]["checks"]["median_share"] < 4.1e-10
