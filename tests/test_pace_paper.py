"""The two editions present the same evidence and separate every estimand."""

import re

from tools.evidence import pace_paper as paper


def test_pace_edition_and_its_versioned_methods_match_the_frozen_artifact():
    raw = paper.PAPER.read_text(encoding="utf-8")
    assert raw == paper.render()
    assert "<script" not in raw and "default-src 'none'" in raw and 'content="noindex"' in raw
    index = paper.PAPER.with_name("index.html").read_text(encoding="utf-8")
    assert 'href="pace.html"' in index
    assert "동료 심사 전" in raw and "Before peer review" in raw
    for lang in ("ko", "en"):
        body = raw.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert body.count("<section>") == body.count("</footer>") == 7
        assert 'href="../#world/motion/compare/evidence"' in body
        assert f"/blob/{paper.PLAN}/tools/evidence/PACE_PAIR_PROTOCOL.md" in body
        assert f"/blob/{paper.REVISION}/tools/evidence/pace_pair_results.json" in body
        assert len(set(re.findall(r'href="https://doi.org/([^"]+)"', body))) == 6
        for k in paper.PAIRS:
            assert paper.interval(paper.load()["pulse"][k]["equal_band_augmented_minus"]["base"], 3) in body


def test_both_print_tables_show_every_rule_and_the_paired_contrasts():
    data = paper.load()
    for lang in ("ko", "en"):
        body = paper.edition(data, lang)
        for k in paper.PAIRS:
            q = data["pulse"][k]
            panel = body.split(f'<div class="panel {k}">')[1].split("</div>")[0]
            rows = re.findall(r"<td>([^<]+)</td>", panel.split("</table>")[0])
            assert len(rows) == 3 * 7
            for i, method in enumerate(paper.METHODS):
                bands = [q["transfer"][b]["metrics"][method]["mae"] for b in paper.BANDS]
                assert rows[3 * i : 3 * i + 3] == [paper.num(v) for v in [*bands, sum(bands) / 2]]
            for band in paper.BANDS:
                result = q["transfer"][band]
                assert paper.interval(result["augmented_minus"]["base"], 3) in panel
                assert paper.delta(result["intact_minus_shuffled"], 3) in panel
            for age in ("young", *paper.BANDS):
                for key in ("cadence", "oxygen"):
                    v = data["gait"][k][age][key]
                    trio = [
                        v["observed"]["n"],
                        paper.num(v["observed"]["mean"]),
                        paper.num(v["default"]["mean"]),
                    ]
                    assert "".join(f"<td>{x}</td>" for x in trio) in body
