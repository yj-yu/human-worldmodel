"""Check both offline editions, their inputs and the illustrated browser pair."""

import json
import re
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

import pytest

from tools.evidence import night_paper as paper


def test_paired_manuscript_regenerates_and_uses_all_four_snapshots():
    html = paper.PAPER.read_text()
    assert paper.render(html.replace("65.64", "123.45")) == html
    data = paper.load()
    for lang in ("ko", "en"):
        body = html.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert body.count("<section ") == 7
        assert body.count('class="range-line ') == 14
        assert body.count("<table") == 6
        assert body.count("<svg ") == 1
        for cohort in ("home", "hospital"):
            scores = data["night"][cohort]["all"]["methods"]
            for method in scores.values():
                assert paper.n(method["energy_minutes"], 3) in body
                assert paper.n(method["log_loss"], 5) in body
            age = data["night_age"][cohort]["all"]["minutes"]["3+4"]
            for metric in ("observed", "age_free", "matched"):
                assert paper.n(age[metric]) in body
            bounds = data["night_gaps"][cohort]["contrasts"]["memory_minus_duration"]
            assert paper.ci(bounds["completed"]) in body
            samples = data["night_mix"][cohort]
            for group in samples.values():
                q = group["scores"]["energy_minutes"]
                assert paper.ci(q["interval"]) in body
        assert "44%" in body and "37%" in body
        assert "../#world/night" in body and paper.REF in body
    assert "동료 심사 전" in html and "No peer review or submission" in html
    assert "사후 분석" in html and "Post hoc" in html


def test_shipped_generator_matches_all_eighty_plotted_half_minutes():
    assets = paper.PAPER.parents[2] / "src/human_worldmodel/studio3d/assets"
    pair = subprocess.check_output(
        [
            "node",
            "-e",
            """
for(const name of ['dynamics','home_night_data','home_night'])require('./hwm_'+name);
const {a,b}=HWMStudio.HomeNight.compare({drive:.6,seed:1,force:{at:310,length:10}});
console.log(JSON.stringify([a,b].map(p=>p.labels.slice(290,370))));
""",
        ],
        cwd=assets,
        timeout=20,
        text=True,
    )
    for runs, y in zip(paper.DEMO, json.loads(pair), strict=True):
        assert len(y) == 80
        assert [
            next(value for start, value in reversed(runs) if start <= i)
            for i in range(290, 370)
        ] == y
    assert "research(t, 'night')" in (assets / "hwm_home_night_view.js").read_text()
    assert "night: ['night.html'" in (assets / "hwm_world_view.js").read_text()


def test_inputs_and_edition_navigation(tmp_path: Path):
    (tmp_path / "night_results.json").write_text("{}")
    with pytest.raises(ValueError, match="Review revised"):
        paper.load(tmp_path)
    with pytest.raises(ValueError, match="markers"):
        paper.render("missing")
    with pytest.raises(ValueError, match="scale"):
        paper.bar("wrong", 12, 10)
    doc = paper.PAPER.read_text()
    assert "default-src 'none'" in doc and "noindex" in doc
    assert not re.search(
        r"""<(script|object|embed|link|iframe|base|form)\b|\s(?:on\w+|src|srcset)=|url\(""",
        doc,
        re.IGNORECASE,
    )
    ids = re.findall(' id="([^"]+)"', doc)
    assert len(ids) == len(set(ids))
    assert set(re.findall(' for="([^"]+)"', doc)) <= set(ids)
    for link in re.findall(' href="([^"]+)"', doc):
        if link.startswith("#"):
            assert link[1:] in ids
        elif link not in ("./", "../#world/night"):
            url = urlsplit(link)
            assert url.scheme == "https" and url.hostname in {"github.com", "doi.org"}
