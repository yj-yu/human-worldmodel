"""Offline replication and timing checks for the single-collection experiment."""

from copy import deepcopy
import json
from pathlib import Path
import shutil
import subprocess

import pytest

from tools.evidence import clamp_memory as cm


def source():
    return json.loads(cm.INPUT.read_text(encoding="utf-8"))


def test_summary_matches_centers_and_all_frozen_checks():
    data = source()
    assert cm.OUTPUT.read_text(encoding="utf-8") == cm.render(data)
    x = cm.analyze(data)
    assert not x["primary_pass"]
    assert not x["pixel_pass"]
    assert not x["stable"]
    main = x["scores"]["main"]
    assert main["equal_group_mae"] == pytest.approx(
        {"fixed": 33.69456459, "carry": 162.29995164, "update": 29.5548817, "slope": 28.25822091}
    )
    assert [c["pixels"]["paired_patterns"] for c in main["curves"].values()] == [729, 729, 9]
    assert [len(c["scored"]) for c in main["curves"].values()] == [5, 5, 1]
    assert [k for k, v in x["scores"].items() if v["passes"]] == ["filtration_115"]
    assert x["scores"]["default_filtration"]["curves"]["healthy"]["update_minus"]["fixed"] > 0
    assert main["curves"]["healthy"]["update_minus"]["fixed"] < 0
    for name, series in main["curves"].items():
        assert series["axis"]["max_tick_error_px"] < 0.3
        assert series["pixels"]["worst_update_minus"]["fixed"] >= series["update_minus"]["fixed"]
        assert series["previous_step_weight"] == (0 if name == "transfer" else 0.125)


def test_future_outcomes_do_not_enter_predictions_or_anchor():
    d = source()
    group = d["groups"][0]
    c = cm.curve(d, group, detail=True)
    changed = deepcopy(group)
    changed["points"][1][-1] += 17
    v = cm.curve(d, changed, detail=True)
    assert v["anchor"] == c["anchor"]
    assert v["scored"][1:] == c["scored"][1:]
    for method in cm.METHODS:
        assert v["scored"][0][method] == c["scored"][0][method]
        assert v["mae"][method] != c["mae"][method]
    changed = deepcopy(group)
    changed["points"][0][-1] += 2
    r = cm.curve(d, changed, detail=True)
    delta = -2 * c["axis"]["mg_min_per_px"]
    for old, new in zip(c["scored"], r["scored"], strict=True):
        assert old["fixed"] == new["fixed"]
        assert old["read"] == new["read"]
        for k in ("carry", "slope", "update"):
            assert new[k] - old[k] == pytest.approx(delta)


def test_timing_and_unit_checks():
    d = source()
    g = d["groups"][-1]
    x = cm.curve(d, g, detail=True)
    assert x["anchor"]["read"] == pytest.approx(39.83, abs=0.02)
    assert x["scored"][0]["read"] == pytest.approx(92.19, abs=0.02)
    assert x == cm.curve(d, g, delay=15, detail=True)
    assert x["gfr"] == 120
    assert cm.timed(350, 50, 128, 0.125)[0] == pytest.approx(
        (cm.rate(300, 128) + 7 * cm.rate(350, 128)) / 8
    )
    assert cm.timed(350, 50, 128, 0.125)[1] == pytest.approx(343.75 * 1.28)
    assert cm.curve(d, d["groups"][0], detail=True)["anchor"]["read"] == pytest.approx(51.25, abs=0.02)
    d["plots"]["defronzo"]["y_ticks"][0][0] += 6
    with pytest.raises(ValueError, match="ticks"):
        cm.curve(d, d["groups"][0])
    with pytest.raises(ValueError, match="uniformly"):
        cm.predict([300, 350, 450], 50, 120, 0.125)


def test_optional_source_identity_and_minimum_design(tmp_path):
    d = source()
    (tmp_path / "defronzo.jpg").write_bytes(b"wrong data")
    with pytest.raises(ValueError, match="source"):
        cm.verify_plots(d, tmp_path)
    d["groups"][0]["points"].pop()
    with pytest.raises(ValueError, match="11 held-out"):
        cm.analyze(d)


@pytest.mark.skipif(shutil.which("node") is None, reason="Browser engine requires Node")
def test_production_rate_matches_the_browser_at_every_target():
    inputs = [
        [g, q * s]
        for g in (0, 190, 216, 250, 261, 300, 306, 350, 400, 450, 500, 550)
        for q in (120, 127, 128)
        for s in (0.85, 1, 1.15)
    ]
    root = Path(__file__).resolve().parents[1]
    r = subprocess.run(
        [
            "node",
            "-e",
            """
require('./src/human_worldmodel/studio3d/assets/hwm_dynamics.js');
const D=globalThis.HWMStudio.Dynamics;
const inputs=JSON.parse(process.argv[1]);
console.log(JSON.stringify(inputs.map(([g,filtration])=>D.filtrationAt(g,{filtration}).excreted)));
""",
            json.dumps(inputs),
        ],
        cwd=root,
        capture_output=True,
        text=True,
        check=True,
        timeout=12,
    )
    assert json.loads(r.stdout) == pytest.approx([cm.rate(*v) for v in inputs], abs=1e-9)



def test_bilingual_article_uses_only_the_reviewed_aggregate_results():
    from tools.evidence import clamp_paper as paper

    data = paper.load()
    html = paper.PAPER.read_text(encoding="utf-8")
    assert html == paper.render()
    assert "<script" not in html and "default-src 'none'" in html and "noindex" in html
    assert 'href="clamp.html"' in paper.PAPER.with_name("index.html").read_text(encoding="utf-8")
    assert not any(data[k] for k in ("primary_pass", "pixel_pass", "stable"))
    for lang in ("ko", "en"):
        edition = html.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert edition.count("<section>") == 4 and edition.count("<table>") == 3
        assert edition.count('role="img"') == 2
        assert "/blob/" + data["protocol"] + "/" in edition
        assert 'href="../#world/tubule"' in edition and 'href="../#world/void"' in edition
        for group in data["scores"]["main"]["curves"].values():
            assert paper.num(group["anchor"]["read"]) in edition
            for key in ("fixed", "carry", "update", "slope"):
                assert paper.num(group["mae"][key]) in edition
        for scenario in data["scores"].values():
            for group in scenario["curves"].values():
                assert paper.signed(group["update_minus"]["fixed"]) in edition


def test_one_offset_explains_stepwise_errors_and_saturated_line_redundancy():
    results = json.loads(cm.OUTPUT.read_text(encoding="utf-8"))
    for group in results["scores"]["main"]["curves"].values():
        anchor = group["anchor"]
        offset = anchor["read"] - anchor["fixed"]
        for row in group["scored"]:
            e = row["error"]["fixed"]
            updated = row["error"]["update"]
            assert updated == pytest.approx(e + offset, abs=2e-8)
            assert (abs(updated) < abs(e)) == (offset * (2 * e + offset) < 0)
        if anchor["target_mg_dl"] == 300:
            targets = [300] + [r["target_mg_dl"] for r in group["scored"]]
            _, immediate = cm.predict(targets, anchor["read"], group["gfr"], 0)
            assert all(r["slope"] == pytest.approx(r["update"]) for r in immediate)
