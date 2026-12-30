"""The one-hour checkpoint only handles synthetic records in CI."""

import json
import shutil
import subprocess
from dataclasses import replace
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import meal_hour_assets as assets
from tools.evidence import meal_hour_data as data
from tools.evidence import meal_hour_fit as trainer
from tools.evidence import meal_hour_model as m
from tools.evidence import meal_hour_score as score
from tools.evidence import meal_hour_transfer as transfer


def panel():
    rng = np.random.default_rng(7171)
    ids = np.repeat(np.arange(7), [2, 5, 1, 3, 7, 1, 8])
    b = rng.normal(size=(len(ids), 8)) * 8 + 15
    early = b[:, [0, 1, 3]] + rng.normal(size=(len(ids), 3)) * 8
    goal = b[:, -1] + rng.normal(size=len(ids)) * 13
    goal[-2] += 75
    old = early + rng.normal(size=early.shape)
    old[[1, 2]] = np.nan
    return data.Meals(ids, b, early, goal, old)


def test_no_future_sample_can_enter_an_on_time_or_delayed_prefix():
    times = [5, 10, 10.1, 15, 15.1, 20, 25, 25.1, 29, 30.1, 50, 55, 55.5, 60.1, 120]
    obs = np.column_stack([times, np.array(times) * 2])
    np.testing.assert_allclose(data.prefix(obs), [30, 58, 111])
    np.testing.assert_allclose(data.prefix(obs, 5), [20, 50, 110])
    assert data.prefix(obs[obs[:, 0] != 55.5]) is None
    assert data.prefix(obs[obs[:, 0] != 55], 5) is None
    obs[obs[:, 0] > 60, 1] = 999
    np.testing.assert_allclose(data.prefix(obs), [30, 58, 111])
    with pytest.raises(ValueError):
        data.prefix(obs[::-1])
    with pytest.raises(ValueError):
        data.prefix(obs, -5)
    p = panel()
    bad = p.delayed.copy()
    bad[0, 0] = np.nan
    with pytest.raises(ValueError):
        replace(p, delayed=bad)


def test_equal_people_huber_solution_is_stationary_and_duplication_invariant():
    p = panel()
    wt = m.weights(p.ids)
    np.testing.assert_allclose(np.bincount(p.ids, wt), np.ones(7) / 7)
    assert m.quantile(np.arange(10), np.ones(10)) == 8
    assert m.quantile([0, 4, 1], [0.2, 0.1, 0.7]) == 1
    with pytest.raises(ValueError):
        m.quantile([0, 1], [0, 0])
    fit = trainer.learn(p, np.ones(len(p.ids), bool))
    duplicate = np.r_[np.arange(len(p.ids)), np.where(p.ids == 4)[0]]
    for key, t in (("30", 2), ("60", 3)):
        y = p.received[:, :t]
        param = m.fit_issue(
            y[duplicate], p.reference[duplicate], p.truth[duplicate], p.ids[duplicate]
        )
        for kind in m.MODELS:
            beta = fit[key][kind]
            np.testing.assert_allclose(param[kind], beta, atol=1e-9)
            b = p.reference if kind == "residual" else np.zeros_like(p.reference)
            delta = y - b[:, :t]
            X = np.column_stack((np.ones(len(y)), delta / 20, b[:, -1] / 20))
            anchor = b[:, -1] + np.exp((int(key) - 120) / 45) * delta[:, -1]
            err = X @ beta - (p.truth - anchor) / 20
            gradient = X.T @ (np.clip(err, -1, 1) * wt)
            gradient[1:] += 0.10 * beta[1:]
            np.testing.assert_allclose(gradient, 0, atol=3e-9)
            assert np.any(np.abs(err) > 1)
    with pytest.raises(ValueError):
        m.huber(np.zeros((2, 2)), [0, 1], [0.5, 0.5])


def test_issued_center_never_uses_the_60_minute_observation_early():
    p = panel()
    fit = trainer.learn(p, p.ids != 0)
    both = m.both(fit, p.received, p.reference)
    changed = p.received.copy()
    changed[:, 2] += 150
    latest = m.both(fit, changed, p.reference)
    no_body = m.both(fit, p.received, p.reference * 1.3)
    early = m.issue(fit["30"], p.received[:, :2], p.reference)
    assert set(both) == set(m.RULES)
    for k in early:
        np.testing.assert_array_equal(early[k], latest[k])
    assert not np.allclose(both["residual_60"], latest["residual_60"])
    for k in ["signals_60", "signals_30"]:
        np.testing.assert_array_equal(no_body[k], both[k])
    with pytest.raises(ValueError):
        m.issue(fit["60"], p.received[:, :2], p.reference)
    with pytest.raises(ValueError):
        m.issue(fit["60"], np.column_stack((p.received, p.truth)), p.reference)


def test_the_outer_person_cannot_move_their_center_or_band():
    p = panel()
    points, radii, late = trainer.crossfit(p)
    unseen = p.ids == 4
    modified = replace(p, truth=p.truth + np.where(unseen, 80, 0))
    other, width, old = trainer.crossfit(modified)
    for k in m.RULES:
        np.testing.assert_array_equal(points[k][unseen], other[k][unseen])
        np.testing.assert_array_equal(radii[k][unseen], width[k][unseen])
        u = unseen[p.available]
        np.testing.assert_array_equal(late[k][u], old[k][u])
    # Independently train each inner fold for one outer person.
    keep = ~unseen
    errors = []
    ids = []
    for j in np.unique(p.ids[keep]):
        group = p.ids == j
        theta = trainer.learn(p, keep & ~group)
        pred = m.both(theta, p.received[group], p.reference[group])["residual_60"]
        errors.extend(np.abs(pred - p.truth[group]))
        ids.extend(p.ids[group])
    expected = m.quantile(errors, m.weights(ids))
    np.testing.assert_allclose(radii["residual_60"][unseen], expected)
    report = score.reports(p, points, radii, late)
    assert report["all"]["meals"] == len(p.ids)
    assert report["matched"]["meals"] == report["delayed"]["meals"] == len(p.ids) - 2
    stats = report["all"]["methods"]["residual_60"]
    a = np.abs(points["residual_60"] - p.truth)
    r = radii["residual_60"]
    w = m.weights(p.ids)
    assert stats["mae"] == pytest.approx(w @ a)
    assert stats["coverage"] == pytest.approx(w @ (a <= r))
    assert stats["interval_score"] == pytest.approx(
        w @ (2 * r + 20 * np.maximum(a - r, 0))
    )


def test_only_aggregate_brno_parameters_and_nested_results_are_exported():
    assert (
        sha256(m.FIT.read_bytes()).hexdigest()
        == "ae30f14bc8ed42e783c34909e1b97ac4239c6070416e7fb4df724a4a84c82935"
    )
    assert (
        sha256(m.DEV.read_bytes()).hexdigest()
        == "672264da50ba26b80da5bc167a4a1f27d447f44bc20e1cedf4f5e2952ddb6d5a"
    )
    fit = json.loads(m.FIT.read_text())
    dev = json.loads(m.DEV.read_text())
    assert fit["plan"] == dev["plan"] == m.PLAN
    assert fit["files"] == dev["files"] == data.sim.FILES
    assert set(fit) == set(m.SPEC) | {
        "manifest",
        "files",
        "people",
        "meals",
        "weights",
        "radius",
    }
    assert fit["people"] == 58 and fit["meals"] == 642
    assert set(fit["weights"]) == {"30", "60"} and set(fit["radius"]) == set(m.RULES)
    assert dev["all"]["paired"]["residual_60_vs_residual_30"]["mae"]["improved"] == 41
    assert "bath_30" in dev["all"]["methods"]
    assert dev["matched"]["meals"] == dev["delayed"]["meals"]


def test_frozen_external_results_cannot_hide_failed_comparisons(tmp_path, monkeypatch):
    fit, dev, external = assets.load()
    assert assets.render() == assets.DEST.read_text(encoding="utf-8")
    assert external["commit"] == transfer.LOCK
    assert fit["plan"] == dev["plan"] == external["plan"] == m.PLAN
    for site, people, visits in [
        ("duke", 14, 150),
        ("hall", 29, 120),
        ("bath", 15, 105),
    ]:
        group = external[site]["all"]
        assert (group["people"], group["meals"]) == (people, visits)
        methods = group["methods"]
        for key in m.RULES:
            assert methods[key]["width"] == pytest.approx(
                2 * fit["radius"][key], abs=1e-6
            )
        assert methods["residual_60"]["coverage"] < 0.90
        assert methods["residual_60"]["mae"] != methods["residual_30"]["mae"]
        if site == "bath":
            assert "bath_30" not in methods
            assert (
                methods["zero"]["mae"]
                < methods["residual_30"]["mae"]
                < methods["residual_60"]["mae"]
            )
        else:
            assert methods["residual_60"]["mae"] < methods["residual_30"]["mae"]
            assert (
                external[site]["matched"]["meals"] == external[site]["delayed"]["meals"]
            )
    duke = external["duke"]["all"]["paired"]
    assert duke["residual_30_vs_bath_30"]["mae"]["improved"] == 14
    primary = duke["residual_60_vs_residual_30"]
    assert primary["mae"]["improved"] == 11 and primary["mae"]["interval"][1] < 0
    assert primary["interval_score"]["interval"][1] < 0
    same = "residual_60_vs_decay_60"
    assert duke[same]["mae"]["difference"] > 0
    assert external["hall"]["all"]["paired"][same]["mae"]["interval"][1] < 0
    wrong = tmp_path / "tampered.json"
    wrong.write_bytes(m.FIT.read_bytes() + b" ")
    monkeypatch.setattr(m, "FIT", wrong)
    with pytest.raises(ValueError, match="frozen Brno"):
        transfer.run(tmp_path, tmp_path, tmp_path)


def test_the_external_scorer_never_refits_or_uses_outcomes(monkeypatch):
    case = panel()
    fit = transfer.frozen()

    def fail(*args, **kwargs):
        raise AssertionError("A locked model must not refit")

    monkeypatch.setattr(m, "huber", fail)
    original = transfer.evaluate(fit, case)
    same = transfer.evaluate(fit, case)
    assert score.rounded(same) == score.rounded(original)
    actual = transfer.evaluate(fit, replace(case, truth=case.truth + 24))
    for key, old in original["all"]["methods"].items():
        new = actual["all"]["methods"][key]
        assert new["bias"] == pytest.approx(old["bias"] - 24)
        assert new["width"] == old["width"]
    monkeypatch.setattr(assets, "EXT", "different")
    with pytest.raises(ValueError, match="Different one-hour report"):
        assets.render()


@pytest.mark.skipif(not shutil.which("node"), reason="Node checks browser forecasts")
def test_browser_and_brno_fit_agree_on_both_issues_and_all_bands():
    result = subprocess.run(
        ["node", data.sim.ROOT / "tests/world_meal_hour.cjs"],
        text=True,
        capture_output=True,
        timeout=60,
        check=True,
    )
    obj = json.loads(result.stdout)
    assert obj["fit"] == transfer.FIT
    fit = transfer.frozen()
    curves = dict(zip(data.sim.source.FOODS, data.sim.bath(), strict=True))
    batch = obj["checks"]
    assert len(batch) == len(curves) * 4 * 3
    body = np.array([curves[k] for k, _, _ in batch])[:, [0, 1, 3, 7]]
    y = np.array([v for _, v, _ in batch])
    expected = m.both(fit["weights"], y, body)
    for i, (_, _, pair) in enumerate(batch):
        assert [row["cutoff"] for row in pair] == [30, 60]
        for row in pair:
            k = row["method"]
            assert row["target"] == 120
            point = expected[k][i]
            radius = fit["radius"][k]
            np.testing.assert_allclose(
                [row[x] for x in ("low", "center", "high")],
                [point - radius, point, point + radius],
                atol=2e-9,
                rtol=0,
            )


def test_one_hour_report_shows_fixed_time_comparisons_without_scripts():
    from tools.evidence import meal_hour_paper as paper

    doc = paper.render()
    assert doc == paper.PAGE.read_text(encoding="utf-8")
    assert "<script" not in doc and "default-src 'none'" in doc
    assert doc.count("<figure") == 8 and doc.count("<table ") == 7
    for key in ["ko", "en", "wait", "learn", "body", "source"]:
        assert f'id="{key}"' in doc and f'for="{key}"' in doc
    assert (
        paper.PAGE.with_name("index.html")
        .read_text(encoding="utf-8")
        .count('href="meal-hour.html"')
        == 1
    )
    for token in [
        m.PLAN,
        transfer.LOCK,
        "10.13026/hv8f-3w60",
        "10.17632/3m82byt9s3.1",
        "10.13026/aw6y-fc44",
        "10.1371/journal.pbio.2005143.s015",
        "ODC Attribution 1.0",
        "90.5%",
        "70.5%",
        "−2.93",
        "−5.28",
        "−1.08",
        "11 / 14",
        "기본 설정은 감쇠 보정",
        "Decay remains the default",
        "../?lang=auto#world/calibration/meals/hour",
    ]:
        assert token in doc
