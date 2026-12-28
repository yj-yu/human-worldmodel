"""Both editions and all combinations must match the frozen loss arrays."""

import re

import pytest

from tools.evidence import pressure_paper as paper


def article(html, lang):
    return html.split(f'<article lang="{lang}">')[1].split("</article>")[0]


def test_public_draft_and_references_are_reproducible():
    raw = paper.PAPER.read_text(encoding="utf-8")
    assert raw == paper.render()
    assert "<script" not in raw and "default-src 'none'" in raw and 'content="noindex"' in raw
    assert 'href="pressure.html"' in paper.PAPER.with_name("index.html").read_text(encoding="utf-8")
    assert "동료 심사 전" in raw and "Before peer review" in raw
    inputs = re.findall(r'<input .*?id="([^"]+)"', raw)
    assert len(inputs) == len(set(inputs)) == 16
    assert set(inputs) == set(re.findall(r'<label for="([^"]+)"', raw))
    data = paper.load()
    for lang in ("ko", "en"):
        body = article(raw, lang)
        assert body.count("<section") == 8 and body.count("<table") == 16
        assert body.count('role="img"') == 5
        lines = re.findall('<path [^>]*class="(?:grid|origin)"[^>]*>', body)
        assert lines and all('fill="none"' in line for line in lines)
        for revision in [
            paper.REVISION,
            data["repeat_results"]["frozen"],
            *[d["plan"] for d in data.values()],
        ]:
            assert "/blob/" + revision + "/" in body
        for side in ("left", "right"):
            assert f'#world/motion/foot/{side}"' in body
        for path in re.findall('href="[^"]*/tools/evidence/([^"]+)"', body):
            assert (paper.HERE / path).is_file()
        for key in ("path_results", "transfer_results"):
            for side in paper.SIDES:
                pred = data[key]["scores"][side]["main"]["errors"]["fit"]
                delta = pred.get("vsMean", pred)
                assert paper.interval(delta) in body


def test_both_sides_and_pass_counts_select_the_supported_scores_and_units():
    html = paper.render()
    data = paper.load()["repeat_results"]["scores"]["screened"]
    for lang in ("ko", "en"):
        body = article(html, lang)
        for side in paper.SIDES:
            for k in paper.SIZES:
                signal = f"#{lang}-side-{side}:checked~#{lang}-count-{k}:checked~.panel.{side}.c{k}"
                assert signal + "{display:block}" in html
                panel = body.split(f'<div class="panel {side} c{k}">')[1].split("</div>")[0]
                assert f"k = {k} · n = {data[side]['people']}" in panel
                cell = data[side]["budgets"][k]
                assert re.findall(r"<td>([^<]*)</td>", panel) == [
                    paper.num(cell["models"][m][key])
                    for m in paper.METHODS
                    for key in ("allMean", "sampling", "expected", "meanRoot")
                ]
                assert paper.interval(cell["adaptiveMinusFixed"]) in panel
            assert paper.interval(data[side]["overall"]) in body
        rows = re.findall(r"<td>([^<]*)</td>", body.split("<table>")[-1].split("</table>")[0])
        assert rows[-6:] == [
            paper.num(paper.overall(data[s], m)) for s in paper.SIDES for m in ("fixed", "adaptive", "half")
        ]
    assert ".panel.R.c1{display:block!important}" in html


def test_revised_aggregates_require_a_new_text_review(monkeypatch):
    monkeypatch.setitem(paper.DIGESTS, "repeat_model", "0" * 64)
    with pytest.raises(ValueError, match="repeat_model"):
        paper.render()
