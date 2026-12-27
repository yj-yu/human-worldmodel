"""Public, aggregate checks. Synthetic rows exercise every refit path."""

import json
import re
import subprocess
from dataclasses import replace
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import muscle_oxygen as model
from tools.evidence import muscle_oxygen_paper as draft


def test_repeat_warmup_and_later_stage_are_excluded():
    raw = {}
    blood = {}
    for stage in range(1, 5):
        blood[1, stage] = 1.5 * stage
        for probe, site in enumerate(model.SITES):
            raw[1, site, stage] = [
                (
                    500 - probe * 20 + 180 * (stage - 1) + second,
                    91 - stage * (probe + 1),
                )
                for second in range(0, 180, 2)
            ]
    raw[1, "VL", 1].extend((2000 + t, 0) for t in range(0, 180, 2))
    windows = model.align(raw)
    late = model.samples(blood, windows)
    np.testing.assert_allclose(late.optical[0], [-1, -2, -3, -4] * 2)
    # Future labels and instantaneous observations cannot change the predictors.
    blood[1, 3] += 8
    windows[1, "VL", 3] = [(t, 0) for t, _ in windows[1, "VL", 3]]
    changed = model.samples(blood, windows)
    np.testing.assert_array_equal(late.optical[0], changed.optical[0])
    np.testing.assert_array_equal(late.blood[0], changed.blood[0])
    assert changed.y[0] != late.y[0] and changed.optical[1, 0] == -90
    assert model.mean_window([(t, 0) for t in range(120, 168, 2)]) == 0
    assert np.isnan(model.mean_window([(t, 0) for t in range(122, 170, 2)]))


def cohort():
    rng = np.random.default_rng(7131)
    p, s = np.nonzero(np.arange(5) < np.array([3, 4, 5, 4, 5, 4, 5])[:, None])
    return model.Samples(
        p,
        s + 3,
        rng.normal(size=len(p)) + s,
        rng.normal(size=(len(p), 8)),
        rng.normal(size=(len(p), 2)),
    )


def test_entire_cyclist_is_held_out_before_centering():
    d = cohort()
    held = d.person == 1
    changed = replace(d, y=d.y + 50 * held)
    for method, before in model.leave_one_out(d).items():
        after = model.leave_one_out(changed)[method]
        np.testing.assert_array_equal(before[held], after[held])


def test_cross_product_bootstrap_matches_literal_duplicate_rows():
    d = cohort()
    draws = np.array(
        [[1] * 7, [3, 0, 2, 0, 1, 0, 1], [0, 3, 1, 1, 0, 1, 1], [0, 0, 7, 0, 0, 0, 0]]
    )
    results = list(model.refit_differences(d, draws))
    assert np.isnan(results[-1])
    for multiplicity, delta in zip(draws, results, strict=True):
        if np.isnan(delta):
            continue
        take = np.repeat(np.arange(len(d.person)), multiplicity[d.person])
        expanded = model.Samples(
            np.unique(d.person[take], return_inverse=True)[1],
            d.stage[take],
            d.y[take],
            d.optical[take],
            d.blood[take],
        )
        preds = model.leave_one_out(expanded)
        err = np.abs(preds["four"] - expanded.y) - np.abs(preds["mean"] - expanded.y)
        expected = np.average(
            [err[expanded.person == j].mean() for j in range(expanded.people)],
            weights=multiplicity[multiplicity > 0],
        )
        assert delta == pytest.approx(expected, abs=1e-10)


def test_only_quartiles_and_counts_reach_the_body():
    data = json.loads(
        model.ASSET.read_text().split("MuscleOxygenData=")[1].strip().removesuffix(";")
    )
    assert set(data) == {"source", "cohorts", "sites"}
    assert data["source"] == model.DOI and tuple(data["sites"]) == model.SITES
    all_stages, same = data["cohorts"]
    for curve, sizes in [(all_stages, [26, 26, 26, 26, 25, 24, 16]), (same, [15] * 7)]:
        for i, (row, n) in enumerate(zip(curve, sizes, strict=True)):
            assert set(row) == {"power", "lactate", "sites"}
            assert (
                row["power"] == 1 + i / 2
                and len(row["sites"]) == 4
                and row["lactate"][-1] == n
            )
            for site in row["sites"]:
                assert (
                    set(site) == {"level", "delta", "trace"} and len(site["trace"]) == 6
                )
                if i == 0:
                    assert site["delta"][:3] == [0, 0, 0]
                for a, b, c, count in [
                    site["level"],
                    site["delta"],
                    *site["trace"],
                    row["lactate"],
                ]:
                    assert -100 <= a <= b <= c <= 100 and 10 <= count <= n
    assert all_stages[-1]["sites"][1]["level"][-1] == 15
    report = json.loads(model.REPORT.read_text())
    assert report["eligible"] == sum(r["lactate"][-1] for r in all_stages[2:])
    assert report["primary"]["four-mean_bootstrap"]["omitted"] == 0
    assert report["primary"]["mae"]["recent"] < report["primary"]["mae"]["both"]


def test_report_follows_the_packed_medians_and_paired_interval():
    study, series = draft.load()
    doc = draft.PAPER.read_text(encoding="utf-8")
    assert doc == draft.render()
    assert "default-src 'none'" in doc and "<script" not in doc
    assert "noindex" in doc
    primary = study["primary"]
    for lang in ("ko", "en"):
        part = doc.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert part.count("<section>") == 4
        assert "../#world/oxygen" in part and model.DOI in part
        assert "2499427/tools/evidence/MUSCLE_OXYGEN_PROTOCOL.md" in part
        for metric in ("mean", "four", "recent", "both"):
            assert draft.num(primary["mae"][metric], 3) in part
        for endpoint in primary["four-mean_bootstrap"]["percentiles95"]:
            assert draft.num(endpoint, 3) in part
        lines = re.findall(r'<polyline data-site="(\w+)"[^>]*points="([^"]+)"', part)
        assert sorted(k for k, _ in lines) == sorted(model.SITES)
        for key, points in lines:
            i = series["sites"].index(key)
            values = [row["sites"][i]["delta"][1] for row in series["cohorts"][0]]
            xy = np.array(
                [[float(s) for s in point.split(",")] for point in points.split()]
            )
            np.testing.assert_array_equal(xy[:, 0], 38 + 46 * np.arange(7))
            np.testing.assert_allclose(
                xy[:, 1], 65 - 2.76 * np.array(values), atol=0.0051
            )


def test_cycling_body_measurements_and_schedule_agree():
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_muscle_oxygen.cjs"))],
        check=True,
        timeout=75,
    )
