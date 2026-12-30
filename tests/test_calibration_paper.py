"""The public article and its two plots must match the locked scores offline."""

from html.parser import HTMLParser

import pytest

pytest.importorskip("numpy")
from tools.evidence import calibration_paper as paper


class Markup(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.targets = []
        self.controls = {}
        self.defaults = {}
        self.links = []

    def handle_starttag(self, tag, attrs):
        props = dict(attrs)
        assert tag not in ("script", "img", "iframe", "link", "form", "object")
        if "id" in props:
            assert props["id"] not in self.ids
            self.ids.add(props["id"])
        if tag == "input":
            assert props["type"] == "radio"
            key = props["name"]
            self.controls.setdefault(key, []).append(props["id"])
            if "checked" in props:
                assert key not in self.defaults
                self.defaults[key] = props["id"]
        if tag == "label":
            self.targets.append(props["for"])
        if tag == "a":
            self.links.append(props["href"])


def test_no_remote_assets_bilingual_and_operable_without_scripts():
    current = paper.PAGE.read_text(encoding="utf8")
    assert current == paper.render()
    assert "default-src 'none'" in current
    check = Markup()
    check.feed(current)
    assert check.controls == {"language": ["ko", "en"], "lead": ["h30", "h60", "h120"]}
    assert check.defaults == {"language": "ko", "lead": "h60"}
    assert sorted(check.targets) == sorted(
        x for v in check.controls.values() for x in v
    )
    for target in check.targets:
        assert f"#{target}:checked" in current
    assert "../?lang=auto#world/calibration" in check.links
    assert all(url[1:] in check.ids for url in check.links if url.startswith("#"))
    assert (
        paper.PAGE.with_name("index.html")
        .read_text(encoding="utf8")
        .count('href="calibration.html"')
        == 1
    )
    for key in (
        paper.LOCK,
        paper.assets.f.PLAN,
        paper.assets.f.data.PLAN,
        "10.13026/hv8f-3w60",
        "10.13026/aw6y-fc44",
        "10.6084/m9.figshare.25939312.v1",
        "ODC Attribution License 1.0",
        "CC BY 4.0",
    ):
        assert key in current


def test_charts_report_paired_contrasts_and_all_horizons_in_original_units():
    first, second = paper.load()
    current = paper.PAGE.read_text(encoding="utf8")
    assert current.count("<figure>") == 6
    for h in paper.LEADS:
        body = paper.panel(first, second, h)
        assert body in current
        assert body.count("<table>") == 9
        for k in paper.SITES:
            a = first[k]["later"][h]
            b = second[k]["immediate"]["later"][h]
            assert f"{a['pairs']:,} / {a['issues']:,}" in body
            for effect in (a["scaled"]["vs"]["gru"], b["wis_vs"]["personal_frozen"]):
                for score in (effect["delta"], *effect["interval"]):
                    assert paper.sign(score) in body
            for arm in paper.assets.ARMS:
                for sensor in ("cgm", "pulse"):
                    assert f"<td>{b[sensor][arm]['mae']:.2f}</td>" in body
                for metric in ("mae", "wis"):
                    assert f"<td>{b[metric][arm]:.4f}</td>" in body
    with pytest.raises(ValueError, match="Truncated interval"):
        paper.contrast("duke", 15, {"delta": 0.1, "interval": [0, 0.2]}, 0.05)
