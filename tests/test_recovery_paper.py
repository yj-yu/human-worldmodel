"""Bilingual recovery draft built only from the frozen, public aggregate report."""

import re

from tools.evidence import recovery_paper as paper


def test_peer_review_status_and_traceable_local_sources():
    raw = paper.PAPER.read_text(encoding="utf-8")
    assert raw == paper.render()
    assert "<script" not in raw and "default-src 'none'" in raw and 'content="noindex"' in raw
    assert 'href="recovery.html"' in paper.PAPER.with_name("index.html").read_text(encoding="utf-8")
    assert "동료 심사 전" in raw and "Before peer review" in raw
    inputs = re.findall(r'<input .*?id="([^"]+)"', raw)
    assert len(inputs) == len(set(inputs)) == 12
    assert set(inputs) == set(re.findall(r'<label for="([^"]+)"', raw))
    data = paper.load()
    for lang in ("ko", "en"):
        text = raw.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert text.count("<section") == 7 and text.count("<table") == 12
        assert text.count('role="img"') == 6
        # SVG paths are filled by default, even if a grid is not closed.
        lines = re.findall('<path [^>]*class="(?:grid|origin)"[^>]*>', text)
        assert lines and all('fill="none"' in line for line in lines)
        assert "/blob/" + paper.REVISION + "/" in text
        assert "/blob/" + data["plan"] + "/" in text
        assert '#world/recovery"' in text
        for resource in re.findall('href="[^"]*/tools/evidence/([^"]+)"', text):
            assert (paper.HERE / resource).is_file()


def test_each_language_switches_between_all_windows_and_cohorts_with_correct_scores():
    raw = paper.render()
    data = paper.load()
    for lang in ("ko", "en"):
        text = raw.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        for source in ("transfer", "held_out"):
            for k in ("60", "90", "120"):
                selector = f"#{lang}-set-{source}:checked~#{lang}-secs-{k}:checked~.panel.{source}.s{k}"
                assert selector + "{display:block}" in raw
                panel = text.split(f'<div class="panel {source} s{k}">')[1].split("</table>")[0]
                score = data[source][k]
                assert re.findall(r"<td>([^<]*)</td>", panel) == [
                    paper.number(v, j)
                    for method in paper.METHODS
                    for key in ("mae", "bias")
                    for j, v in enumerate(score[key][method])
                ]
                assert f"{k} s · {score['codes']}" in panel
                assert f"· {score['bouts']}" in panel
    assert ".panel.transfer.s60{display:block!important}" in raw
