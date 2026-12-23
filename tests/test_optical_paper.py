"""Reproduction, linked summaries and offline navigation in both editions."""

import json
import re
from pathlib import Path
from urllib.parse import urlsplit

import pytest

from tools.evidence import optical_paper as paper


def test_draft_includes_planned_and_explicitly_post_hoc_results():
    source = paper.PAPER.read_text()
    assert paper.render(source) == source
    assert paper.render(source.replace("+0.52", "+1.11")) == source
    d = paper.load()
    for lang in ("ko", "en"):
        body = source.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert body.count("<section ") == 6 and body.count("<table") == 4
        assert body.count('class="rank"') == 3 + 3 * 9
        for key in ("fixed", "learn", "choice"):
            assert f'id="{lang}-{key}"' in body
        for k in ("1d1b055", "9c79c95", "20543b3", "02239e8"):
            assert k in body
        for row in d["daily"]["activities"].values():
            for key in d["daily"]["contrasts"]:
                a, b = (row["methods"][z]["mae"] for z in key.split("_minus_"))
                assert paper.n(a - b, True, 3 if abs(a - b) < 0.005 else 2) in body
        for study in d["limits"].values():
            row = study["overall"]
            assert paper.n(row["minimum_mae"]) in body
            assert paper.pct(row["both_miss_rate"]) in body
        assert "[+0.14, +0.93]" in body
    assert "사후 분석" in source and "Post hoc" in source
    assert "동료 심사 전" in source and "No peer review or submission" in source


def test_home_panel_reproduces_both_sets_of_external_statistics():
    data = paper.load()
    root = paper.PAPER.parents[2] / "src/human_worldmodel/studio3d/assets"
    js = (root / "hwm_home_watch.js").read_text()

    def values(key):
        table = js.split(f"const {key} = ", 1)[1].split("};", 1)[0]
        return {
            k: json.loads(row) for k, row in re.findall(r"(\w+): (\[[\d., ]+\])", table)
        }

    limits = values("limits")
    scores = values("scores")
    published = {
        "overall": data["daily"],
        "exercise": data["exercise"]["shifts"]["0"],
        **data["daily"]["activities"],
    }
    assert set(published) == set(limits) == set(scores)
    for key, z in published.items():
        lo = data["limits"]["daily"]
        s = lo["activities"].get(
            key, data["limits"]["exercise" if key == "exercise" else "daily"]["overall"]
        )
        assert limits[key] == [
            round(s["minimum_mae"], 2),
            round(s["both_miss_rate"] * 100, 2),
        ]
        assert scores[key] == [
            z["people"],
            z["windows"],
            *(
                round(z["methods"][m]["mae"], 2)
                for m in ("optical", "discount", "learned", "constant")
            ),
        ]


def test_input_review_and_offline_manuscript(tmp_path: Path):
    (tmp_path / "optical_limits.json").write_text("{}")
    with pytest.raises(ValueError, match="Review revised limits"):
        paper.load(tmp_path)
    with pytest.raises(ValueError, match="markers"):
        paper.render("")
    with pytest.raises(ValueError, match="scale"):
        paper.rank("invalid", 1, 2, [0, 3])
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
    for href in re.findall(' href="([^"]+)"', doc):
        if href.startswith("#"):
            assert href[1:] in ids
        elif href not in ("./", "../#world/home"):
            url = urlsplit(href)
            assert url.scheme == "https"
            assert url.hostname in {"github.com", "doi.org", "creativecommons.org"}
