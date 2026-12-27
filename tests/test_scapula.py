"""Contract for the two hot-chamber trials and visible group statistics."""

import json
import subprocess
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import scapula as s


def test_no_target_high_workload_or_second_trial_in_training():
    t1 = np.array([[1, 3, 4], [2, 4, 5], [3, 5, 6], [4, 8, 9.0]])
    first = s.forecast(t1)
    np.testing.assert_allclose(first["population"][3], [4, 5])
    np.testing.assert_allclose(first["personal"][3], [6, 7])
    np.testing.assert_allclose(first["slope"][3], [6, 7])
    t1[3, 1:] += 1e6
    altered = s.forecast(t1)
    for key in ("personal", "population", "carry", "slope"):
        np.testing.assert_array_equal(first[key][3], altered[key][3])
    assert (first["repeat"][3] != altered["repeat"][3]).all()
    x = np.stack((t1, t1 + 1), axis=1)
    pred = s.learning(x)["models"]
    x[:, 1] += 1e5
    again = s.learning(x)["models"]
    for k, v in pred.items():
        np.testing.assert_array_equal(v["estimated"], again[k]["estimated"])
        assert v["bias"] - again[k]["bias"] == pytest.approx(1e5)


def test_nonnegative_prediction_constant_training_and_missing_person():
    vals = np.array([[4, 1, 1], [4, 1, 1], [0, 0, 0]])
    p = s.forecast(vals)
    np.testing.assert_array_equal(p["personal"][2], [0, 0])
    np.testing.assert_array_equal(p["slope"][2], [1, 1])
    np.testing.assert_array_equal(s.sensitivity(np.full((3, 3), 0.1)), [0, 0])
    np.testing.assert_allclose(
        s.sensitivity(np.array([[1, 2, 6], [2, 4, 4], [3, 6, 2]])), [2, 0]
    )
    with pytest.raises(ValueError):
        s.forecast(np.full((5, 3), np.nan))
    with pytest.raises(ValueError):
        s.forecast(np.ones((4, 2)))


def test_bootstrap_refits_excluding_every_copy_ignoring_singletons():
    x = np.random.default_rng(76).uniform(0, 3, size=(6, 2, 3))
    draws = np.array(
        [[1] * 6, [0, 0, 0, 1, 3, 5], [2, 2, 2, 3, 3, 3], [0, 1, 2, 3, 4, 5]]
    )
    slow = []
    for sample in draws[1:]:
        losses = []
        for i in sample:
            train = x[sample[sample != i], 0].mean(axis=0)
            pred = np.maximum(0, train[1:] + x[i, 0, 0] - train[0])
            truth = x[i, 1, 1:]
            losses.append(abs(truth - pred) - abs(truth - train[1:]))
        slow.append(np.mean(losses))
    np.testing.assert_allclose(s.resampled(x, draws), slow)
    assert s.learning(x)["models"]["personal"]["difference"] == pytest.approx(slow[-1])


def test_exercise_only_calibration_and_separate_body_loss():
    report = json.loads(s.REPORT.read_text())
    assert report["source"] == s.SOURCE and report["sha256"] == s.SHA
    comp = report["paired"]
    assert comp["n"] == 9 and report["all_patches"]["n"] == 11
    assert comp["resamples"] == 10000
    assert comp["interval"] == pytest.approx([-0.7659596, -0.1642662])
    assert report["mass"]["interval"][0] < 0 < report["mass"]["interval"][1]
    for c in (comp, report["all_patches"], report["mass"]):
        for model in c["models"].values():
            assert model["mae"] == pytest.approx(np.mean(model["stage_mae"]), abs=2e-7)
            assert model["difference"] == pytest.approx(
                model["mae"] - c["models"]["population"]["mae"], abs=2e-7
            )
            assert model["better"] + model["worse"] <= c["n"]
    assert report["new_person"]["t1_slopes"] == pytest.approx([1.0466274, 1.449751])
    assert comp["models"]["personal"]["better"] == 8
    assert comp["models"]["personal"]["mae"] == pytest.approx(0.4090909)
    assert report["mass"]["models"]["personal"]["difference"] == pytest.approx(
        11.8055556
    )
    assert report["group"]["deep"]["n"] == 8
    assert report["replay"]["pause"]["local"]["male"]["deep"]["n"] == 8
    js = s.PACK.read_text()
    pack = json.loads(js.split("Object.freeze(")[1].split(");")[0])
    assert pack == s.display(report)
    assert set(pack["visits"]) == set(s.COLUMNS) - {"deep"}
    for k, v in pack["visits"].items():
        assert np.shape(v) == (2, 3 if k == "power" else 4)
        np.testing.assert_allclose(
            np.mean(v, axis=0), report["group"][k]["average"], atol=2e-7
        )


def test_two_interposed_recoveries_and_visits_have_distinct_clocks():
    r = json.loads(s.REPORT.read_text())["replay"]
    old = r["straight"]["loss"]
    new = r["pause"]["loss"]
    assert old["activity"]["blocks"]["mae"] == pytest.approx(418.887245)
    assert old["lagged"]["blocks"]["mae"] == pytest.approx(213.8286536)
    assert new["lagged"]["mae"] == pytest.approx(65.2701691)
    assert (
        new["lagged"]["blocks"]["mae"]
        < old["lagged"]["blocks"]["mae"]
        < new["lagged"]["elapsed"]["mae"]
    )
    assert r["break_effect"]["lagged"]["stage"]["better"] == 7
    for name, x in old.items():
        y = new[name]
        assert x["elapsed"] == x["blocks"] and x["gap_loss"] == 0
        assert x["estimated"][:2] == y["estimated"][:2]
        assert y["gap_loss"] > 0
        assert y["elapsed"]["estimated"] == pytest.approx(
            y["blocks"]["estimated"] + y["gap_loss"]
        )
    for sex in ("male", "female"):
        group = r["pause"]["local"][sex]
        assert max(group["skin"]["estimated"]) < 0 < min(group["skin"]["observed"])
        assert all(
            e <= d
            for e, d in zip(
                group["effective"]["estimated"],
                group["demand"]["estimated"],
                strict=True,
            )
        )


def test_replay_does_not_use_future_work_or_measurements():
    simple = {
        "height": 173,
        "mass": 78,
        "temperature": [37.6] * 4,
        "humidity": [27] * 4,
        "power": [65, 82, 90],
    }
    a, b = s.replays(
        [simple, {**simple, "power": [65, 82, 115], "patch": [3, 4, 5, 6]}]
    )
    for k in ("straight", "pause"):
        one = a[k]["male"]["demand"]
        two = b[k]["male"]["demand"]
        assert one[:3] == two[:3] and one[-1] < two[-1]
        assert one[:2] == a["straight"]["male"]["demand"][:2]
        assert len(one) == 4


def test_sweat_water_equivalents_and_rolling_patch():
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_sweat.cjs"))],
        check=True,
        timeout=20,
    )


def test_bilingual_paper_tracks_both_visit_sets_and_replay_clocks():
    from tools.evidence import scapula_paper as draft

    data = draft.load()
    doc = draft.PAPER.read_text(encoding="utf-8")
    assert doc == draft.render()
    assert "default-src 'none'" in doc and "<script" not in doc and "noindex" in doc
    for lang in ("ko", "en"):
        part = doc.split(f'<article lang="{lang}">')[1].split("</article>")[0]
        assert part.count("<section>") == 4 and part.count("<table>") == 3
        assert "../#world/thermal/patch" in part and "../#world/thermal/sweat" in part
        assert (
            "554fab9/tools/evidence/SCAPULA_PROTOCOL.md" in part
            and data["source"] in part
        )
        for sample in ("paired", "all_patches", "mass"):
            places = 1 if sample == "mass" else 3
            for x in data[sample]["interval"]:
                assert draft.num(x, places) in part
            for key in ("population", "personal"):
                assert draft.num(data[sample]["models"][key]["mae"], places) in part
        for k, model in data["replay"]["pause"]["loss"].items():
            if k.startswith("female"):
                continue
            for timing in ("blocks", "elapsed"):
                assert draft.num(model[timing]["mae"], 1) in part
