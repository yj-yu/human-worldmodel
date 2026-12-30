"""Synthetic checks of subject separation, alignment and past-only feedback."""

import json
import shutil
import subprocess
from collections import Counter
from datetime import datetime, timedelta

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import sensor_gap_assets as assets
from tools.evidence import sensor_gap_model as m
from tools.evidence import sensor_gap_paper as paper
from tools.evidence import sensor_gap_source as src
from tools.evidence import sensor_gap_study as study


def rows(p=0, r=0, n=16):
    t = 15 * np.arange(n)
    s = 89 + 4 * np.arange(n) + 4 * p + 15 * np.sin(np.arange(n))
    return m.Visit(
        p,
        r,
        t,
        s,
        np.r_[90, s[:-1]],
        s + 4 + np.sin(t * 0.21 + 2 * r + p) * 18,
        np.r_[s[1:], np.nan],
    )


def panel():
    return m.concat([rows(0, 0), rows(1, 1, n=8), rows(0, 2, n=12), rows(2, 3, n=11)])


def test_source_only_uses_valid_quarter_hour_adjacencies(tmp_path):
    start = datetime(2023, 1, 1, 16, 37)
    records = [src.HEADERS]
    for i, s, g in (
        (0, 95, 101),
        (1, 104, 99),
        (3, 110, 88),
        (4, 91, 900),
        (5, 93, None),
        (6, 96, 97),
        (7, 99, 110),
    ):
        records.append((start + timedelta(minutes=15 * i), s, g))
    counts = Counter()
    v = src.measure(records, 0, 0, counts)
    np.testing.assert_equal(v.time, [15, 90, 105])
    np.testing.assert_equal(v.previous, [95, 93, 96])
    np.testing.assert_equal(v.following, [np.nan, 99, np.nan])
    assert counts["no_prior_sensor"] == 2 and counts["range"] == 1
    with pytest.raises(ValueError, match="duplicate"):
        src.measure(records + [records[-1]], 0, 0, Counter())
    records[0] = ("Date", "CGM ", "CBG ")
    assert src.measure(records, 0, 0, Counter()) is None
    assert src.measure(records, 0, 0, Counter(), unitless=True) is not None
    with pytest.raises(ValueError, match="checkout"):
        src.archive(src.ROOT)
    (tmp_path / "data.zip").write_bytes(b"invalid")
    with pytest.raises(ValueError, match="Different"):
        src.archive(tmp_path)


def test_no_person_or_alignment_leakage():
    d = panel()
    w = m.weight(d.person)
    np.testing.assert_allclose(np.bincount(d.person, weights=w), np.full(3, 1 / 3))
    cross = m.crossfit(d)
    other = panel()
    other.meter[other.person == 0] += 77
    other.following[:] = 400
    b = m.crossfit(other)
    for key in cross:
        keep = d.person == 0
        np.testing.assert_array_equal(cross[key][keep], b[key][keep])
    assert not np.allclose(cross["fixed"][~keep], b["fixed"][~keep])
    other.meter[:] = d.meter
    assert m.fit(other) == m.fit(d)
    assert study.alignment(other) != study.alignment(d)


def test_each_arrival_matches_an_independent_prefix():
    d = panel()
    d.meter[1] = 480
    frozen = m.crossfit(d)
    for delay in m.DELAYS:
        result, n = m.replay(d, frozen, delay)
        for i, t in enumerate(d.time):
            prior = (d.record == d.record[i]) & (d.time <= t - delay)
            assert n[i] == prior.sum()
            for child, parent in [("updated", "fixed"), ("simple", "raw")]:
                prediction = frozen[parent]
                residual = np.clip(d.difference[prior] - prediction[prior], -60, 60)
                assert result[child][i] == pytest.approx(
                    prediction[i] + residual.sum() / (4 + len(residual))
                )
    d.meter[0] += 30
    next_, n = m.replay(d, frozen)
    changed = panel()
    changed.meter[1] = 480
    original, _ = m.replay(changed, frozen)
    np.testing.assert_equal(next_["updated"][:2], original["updated"][:2])
    assert next_["updated"][2] != original["updated"][2]
    np.testing.assert_equal(
        next_["updated"][d.record == 2], original["updated"][d.record == 2]
    )


def test_errors_are_person_balanced_and_do_not_mix_alignment_sets():
    d = panel()
    predictions = m.crossfit(d)
    counts = study.score(d, predictions)
    expected = [np.abs(d.difference[d.person == p]).mean() for p in range(3)]
    assert counts["all"]["methods"]["raw"]["mae"] == pytest.approx(np.mean(expected))
    assert counts["alignment"]["pairs"] == len(d.time) - 4
    assert counts["first"]["pairs"] == 8
    assert counts["first"]["contrasts"]["updated_vs_fixed"]["tied"] == 3
    assert sum(counts[k]["pairs"] for k in ("falling", "stable", "rising")) == len(
        d.time
    )
    assert counts["all"]["pairs"] == counts["first"]["pairs"] + counts["later"]["pairs"]
    assert counts["all"]["methods"]["raw"] == counts["delay_60"]["methods"]["raw"]
    for k in ("intercept", "level", "fixed"):
        assert len(m.fit(d)[k]) == m.TERMS.index(k) + 1


def test_frozen_aggregate_study_and_released_browser_assets_agree():
    assert assets.render() == assets.ASSET.read_text(encoding="utf-8")
    assert paper.render() == paper.PAGE.read_text(encoding="utf-8")
    page = paper.render()
    assert "<script" not in page and "default-src 'none'" in page
    assert page.count("<figure>") == 2 and page.count("<table") == 3
    assert "sensor-gap.html" in paper.PAGE.with_name("index.html").read_text(
        encoding="utf-8"
    )
    assert m.PLAN in page and assets.LOCK in page
    fixed, dev, test = assets.public()
    assert fixed == study.checkpoint()["fixed"]
    for r, count, pairs in [(dev["loo"], 86, 3132), (test["transfer"], 10, 749)]:
        a = r["all"]
        assert a["people"] == count and a["pairs"] == pairs
        assert sum(r[k]["pairs"] for k in ("falling", "stable", "rising")) == pairs
        assert a["methods"]["updated"]["mae"] < min(
            a["methods"][k]["mae"] for k in ("fixed", "simple", "raw")
        )
        assert r["first"]["methods"]["fixed"] == r["first"]["methods"]["updated"]
        assert a["methods"]["derivative"]["mae"] > a["methods"]["raw"]["mae"]
        assert r["alignment"]["pairs"] < pairs
    score = test["transfer"]
    assert score["all"]["contrasts"]["updated_vs_fixed"]["improved"] == 8
    assert (
        score["rising"]["methods"]["simple"]["mae"]
        < score["rising"]["methods"]["updated"]["mae"]
    )
    assert all(x in page for x in ("26.55", "18.84", "22.03", "20.68"))


def test_browser_kinetics_meshes_and_simulation_clocks():
    if not (node := shutil.which("node")):
        pytest.skip("Node.js unavailable")
    subprocess.run(
        [node, src.ROOT / "tests/world_tissue.cjs"],
        cwd=src.ROOT,
        check=True,
        timeout=60,
    )


def test_local_checks_match_published_python_replay_on_synthetic_data():
    if not (node := shutil.which("node")):
        pytest.skip("Node.js unavailable")
    # The two implementations parse the invented rows independently. Include
    # a missing 15-minute step, blank cells, outliers and rapid changes.
    start = datetime(2025, 1, 2, 8)
    records = [src.HEADERS]
    lines = ["end_min,cgm_mg_dl,meter_mg_dl"]
    for i in range(65):
        if i in (5, 32, 33):
            continue
        s = None if i % 19 == 4 else (590 if i % 11 == 8 else 90 + i % 63)
        b = None if i % 4 == 0 else (20 if i % 9 == 0 else 105 + i % 42)
        records.append((start + timedelta(minutes=15 * i), s, b))
        lines.append(f"{(i - 64) * 15},{s or ''},{b or ''}")
    panel = m.concat([src.measure(records, 0, 0, Counter())])
    pred = m.estimates(panel.sensor, panel.previous, study.checkpoint())
    blob = "\ufeff" + "\r\n".join(lines) + "\r\n"
    result = subprocess.run(
        [
            node,
            "-e",
            """
        globalThis.HWMStudio={};
        require('./hwm_sensor_gap_data.js');
        require('./hwm_tissue_gap.js');
        const csv=require('fs').readFileSync(0,'utf8');
        console.log(JSON.stringify([15,30,60].map(d=>HWMStudio.TissueGap.compare(csv,d))));
        """,
        ],
        cwd=assets.ASSET.parent,
        input=blob,
        text=True,
        capture_output=True,
        check=True,
        timeout=20,
    )
    output = json.loads(result.stdout)
    for delay, r in zip(m.DELAYS, output, strict=True):
        assert set(r) == {"pairs", "observed", "delay", "mae"}
        assert r["delay"] == delay and r["observed"] > r["pairs"] == len(panel.time)
        revised, _ = m.replay(panel, pred, delay)
        assert set(r["mae"]) == {"raw", "fixed", "updated", "simple"}
        for key, mae in r["mae"].items():
            assert mae == pytest.approx(
                np.abs(revised[key] - panel.difference).mean(), abs=1e-10
            )
