"""Recheck the public speed comparison without distributing participant records."""

import json
import subprocess
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import achilles_speed as a


def test_achilles_paired_surfaces_and_time_support():
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_stance_pair.cjs"))],
        check=True,
        timeout=60,
    )


def test_achilles_uses_neither_held_out_target_nor_source_in_training():
    source = np.array([[1, 4, 2], [0, 3, 5], [-1, 9, 1], [2, 6, 2]], float)
    target = np.array([[1, 9, 2], [1, 6, 2], [-1, 8, 2], [2, 4, 1]], float)
    strategy = dict(zip(a.METHODS, a.predict(source, target), strict=True))
    for i in range(len(source)):
        ref = np.delete(target, i, axis=0).mean(axis=0)
        peaks = np.delete(source, i, axis=0).max(axis=1)
        scale = max(source[i]) / peaks.mean()
        np.testing.assert_allclose(strategy["target_template"][i], ref)
        np.testing.assert_allclose(strategy["half"][i], ref * (1 + scale) / 2)
        np.testing.assert_allclose(strategy["full"][i], ref * scale)
        np.testing.assert_allclose(strategy["carry"][i], source[i])
        np.testing.assert_allclose(
            strategy["change"][i],
            source[i] + np.delete(target - source, i, axis=0).mean(axis=0),
        )
        altered = target.copy()
        altered[i] += 500
        np.testing.assert_allclose(
            a.predict(source, altered)[:, i], a.predict(source, target)[:, i]
        )
    with pytest.raises(ValueError):
        a.predict(source[:-1], target)
    with pytest.raises(ValueError):
        a.predict(-abs(source), target)
    constant = np.ones_like(source)
    assert np.allclose(a.predict(constant, target)[-1], strategy["target_template"])


def test_achilles_resampling_gates_and_pair_permutation():
    assert np.allclose(a.resample([-1, 7, 15]), np.linspace(-1, 15, 101))
    for invalid in ([1], [0, np.nan], [[1, 2]]):
        with pytest.raises(ValueError):
            a.resample(invalid)
    x = np.arange(1, 9)[:, None] * np.array([1.0, 3.0, 0.5])
    perfect = a.evaluate(x, x)
    assert perfect["accepted"] and perfect["reduction"] == pytest.approx(0.5)
    assert perfect["upper"] < 0
    assert not a.evaluate(x, x[::-1])["accepted"]
    assert a.interpolate(x, x * 2, x * (7.2 / 2.5))["accepted"]
    assert not a.interpolate(x, x, x)["accepted"]
    # Recompute each denominator after shuffling to check vectorization.
    rng = np.random.default_rng(251222)
    count = 0
    base = perfect["methods"]["target_template"]["curve"]
    for _ in range(9999):
        p = x[rng.permutation(len(x))].max(axis=1)
        adjusted = a.leave_one_out(x) * ((1 + p / a.leave_one_out(p)) / 2)[:, None]
        count += int(
            1 - np.abs(adjusted - x).mean() / base >= perfect["reduction"] - 1e-12
        )
    assert a.permutation(x, x, perfect["reduction"])["p"] == (count + 1) / 10000


def test_achilles_energy_sign_and_reference_lengths():
    records = {}
    for i in range(5):
        d = np.linspace(0.0, 8.0 + i, 101)
        # Force linear in extension. Exact accumulated work in joules.
        records[i] = a.Stance(d * 200, d / 2, 200 + d, -(d**2) / 10, 800, 1300, 200)
    report = {"slow_to_normal": {"accepted": False}}
    js = a.reference([records, records], list(records), report)
    assert '"prior":null' in js
    assert report["paired"][0]["energy_check_rmse_J"] < 1e-12
    swapped = {
        i: a.Stance(
            r.force, r.strain, r.length, -r.energy, r.contact_ms, r.cycle_ms, r.rest_mm
        )
        for i, r in records.items()
    }
    with pytest.raises(ValueError, match="sign of energy"):
        a.reference([swapped, records], list(records), report)


def test_achilles_only_releases_forward_estimator_and_empirical_references():
    report = json.loads(a.REPORT.read_text())
    data = json.loads(a.ASSET.read_text().split("AchillesSpeeds = ")[1].split(";")[0])
    assert data["n"] == report["n"] == 14
    assert [row["finite"] for row in report["native"]] == [14, 15, 15]
    assert report["slow_to_normal"]["accepted"]
    assert not report["normal_to_slow"]["accepted"]
    assert not report["interpolation"]["accepted"]
    assert report["permutation"]["p"] == 0.0005
    assert report["post_hoc_delete_one"]["forward"]["meet_thresholds"] == 12
    assert set(data) == {"groups", "prior", "n"}
    assert data["prior"]["mean"] == pytest.approx(
        report["paired"][0]["peaks"]["force"]["mean_of_peaks"]
    )
    for row, ref in zip(data["groups"], report["paired"], strict=True):
        assert row["duration"] == ref["duration"]
        assert row["length"]["mean"][0] == 0
        assert row["contact"] != row["rest"]
        for key, value in ref["peaks"].items():
            y = row[key]["mean"]
            assert max(y) == pytest.approx(value["peak_of_mean"], abs=5.1e-6)
            assert np.argmax(y) == value["phase_of_mean"]
            assert max(y) < value["mean_of_peaks"]


def test_achilles_draft_matches_public_summaries_and_plots():
    import re

    from tools.evidence import achilles_paper as draft

    body = draft.PAPER.read_text(encoding="utf-8")
    assert body == draft.render()
    assert "default-src 'none'" in body and "noindex" in body
    assert not re.search(
        r"""<(script|object|embed|form|base|iframe|link)\b|\s(?:on\w+|src|srcset)=""",
        body,
        re.IGNORECASE,
    )
    editions = re.findall(r'<article lang="(?:ko|en)">(.*?)</article>', body, re.DOTALL)
    assert len(editions) == 2
    study1, study2, signals = draft.load()
    for text in editions:
        assert text.count("<section>") == 3
        assert text.count("<table>") == 2
        assert "../#world/achilles/speeds" in text
        assert "10.1371/journal.pone.0255221" in text
        assert "10.6084/m9.figshare.21075907.v4" in text
        for row in (study1["primary"]["methods"], study2["slow_to_normal"]["methods"]):
            for method in ("half", "full", "ridge"):
                result = row[method]
                assert draft.num(result.get("curve_N", result.get("curve"))) in text
        for col in ("slow_to_normal", "normal_to_slow"):
            for value in ("lower", "upper"):
                assert draft.num(study2[col][value]) in text
        for i, name in enumerate(("slow", "usual")):
            trace = re.findall(r'<path class="' + name + r' trace" d="M([^"]+)"', text)
            assert len(trace) == 2
            g = signals["groups"][i]
            for q, end in zip(
                trace, (290, 42 + 248 * g["duration"] / 900), strict=True
            ):
                xy = np.array(
                    [[float(v) for v in pair.split()] for pair in q.split("L")]
                )
                np.testing.assert_allclose(
                    xy[:, 0], np.linspace(42, end, 101), atol=0.0051
                )
                np.testing.assert_allclose(
                    xy[:, 1], 131 - 0.051 * np.array(g["force"]["mean"]), atol=0.0051
                )
