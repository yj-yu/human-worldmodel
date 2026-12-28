"""Script-free interactive report from frozen plasma data."""

import re
from pathlib import Path

import pytest

from tools.evidence import tracer_paper as article


def test_bilingual_summary_has_no_hidden_dependencies_and_preserves_status():
    raw = article.PAPER.read_text(encoding="utf-8")
    assert raw == article.render()
    assert "<script" not in raw and "default-src 'none'" in raw and 'content="noindex"' in raw
    assert "tracer.html" in article.PAPER.with_name("index.html").read_text(encoding="utf-8")
    inputs = re.findall(r'<input .*?id="([^"]+)"', raw)
    assert len(inputs) == len(set(inputs)) == 16
    assert set(inputs) == set(re.findall(r'<label for="([^"]+)"', raw))
    data = article.load()
    model = data["label_summary"]
    assert not any(
        rep[test]["passes"] for rep in model["experiments"].values() for test in ("cold", "updated")
    )
    for lang in ("ko", "en"):
        text = raw.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert text.count("<section>") == 5 and text.count("<table>") == 4
        assert text.count('role="img"') == 13
        assert "/blob/" + model["protocol"] + "/" in text
        assert "/blob/" + data["reach_summary"]["plan"] + "/" in text
        assert "/blob/" + article.REVISION + "/" in text
        assert 'href="../#world/label"' in text and 'href="../#world/tubule"' in text
        for page in re.findall('href="[^"]*/tools/evidence/([^"]+)"', text):
            assert Path(article.HERE, page).is_file()
        for result in model["experiments"]["nominal"]["updated"]["scores"].values():
            for v in result["mae"].values():
                assert article.num(v, 3) in text
        assert article.num(data["label_scale"]["scale_checks"]["nominal"]["error_floor"], 4) in text
        assert article.num(data["reach_summary"]["overall"]["variable"]["median"]) + "%" in text


def test_every_selectable_chart_depicts_the_published_mean_and_named_alternative():
    data = article.load()
    raw = article.render()
    for lang in ("ko", "en"):
        text = raw.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        for arm in article.ARMS:
            obs = data["reach_summary"]["histories"][arm]["mean_curve"]["observed"]
            for mode in article.MODES:
                selector = f"#{lang}-arm-{arm}:checked~#{lang}-fit-{mode}:checked~.{arm}.{mode}"
                assert selector + "{display:block}" in raw
                item = text.split(f'<div class="choice {arm} {mode}">')[1].split("</dl>")[0]
                assert item.count("<circle ") == item.count("<rect ") == 12
                if mode == "nominal":
                    fit = data["label_summary"]["experiments"][mode]["curves"]["cold"]["r0"][arm]
                else:
                    fit = data["frontier_summary"]["means"][arm][mode]["fit"]
                strokes = re.findall('<polyline .*?points="([^"]+)"', item)
                assert len(strokes) == 2
                for stroke, target in zip(strokes, (obs, fit), strict=True):
                    values = [(243 - float(z.split(",")[1])) / 20.7 for z in stroke.split()]
                    assert values == pytest.approx(target, abs=0.00026)
                first, later, minute = re.findall("<dd>([^<]+)</dd>", item)
                diff = [abs(a - b) for a, b in zip(obs, fit, strict=True)]
                assert first == article.num(diff[0], 3) and later == article.num(max(diff[1:]), 3)
                assert int(minute.replace("분", "").split()[0]) == (diff[1:].index(max(diff[1:])) + 2) * 10
