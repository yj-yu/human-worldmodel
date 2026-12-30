"""Use synthetic visits and checked group summaries. No research downloads."""

import json
import shutil
import subprocess

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import meal_sensor_assets as assets
from tools.evidence import meal_sensor_fit as development
from tools.evidence import meal_sensor_model as m
from tools.evidence import meal_sensor_score as score
from tools.evidence import meal_sensor_transfer as transfer


def simulated():
    rng = np.random.default_rng(89275)
    sim = rng.normal(size=(7, 8)) * 11
    y = sim + rng.normal(size=(15, 7, 8)) * 14 + rng.normal(size=(15, 1, 8)) * 10
    return y, sim


def test_training_excludes_whole_people_and_both_arms_without_aliasing():
    y, b = simulated()
    a = development.without(y, b, 3, (4, 6))
    changed = y.copy()
    changed[3] += 150
    changed[:, [4, 6]] -= 280
    same = development.without(changed, b, 3, (4, 6))
    for kind in m.FITS:
        for key in ("mean", "cov"):
            np.testing.assert_array_equal(a[kind][key], same[kind][key])
    keep = [i for i in range(15) if i != 3]
    cases = [0, 1, 2, 3, 5]
    r = (y[keep][:, cases] - b[cases]).reshape(70, 8)
    np.testing.assert_allclose(a["residual"]["mean"], np.mean(r, axis=0))
    np.testing.assert_allclose(a["residual"]["cov"], np.cov(r.T, bias=True))
    with pytest.raises(ValueError):
        development.without(y, b, -1, (4,))
    with pytest.raises(ValueError):
        m.fit(r[0], r[0])
    r[-1, -1] = np.nan
    with pytest.raises(ValueError):
        m.fit(r, r)


def test_closed_form_forecast_agrees_with_independent_multitarget_least_squares():
    y, b = simulated()
    sample = y.reshape(-1, 8)
    ref = np.tile(b, (len(y), 1))
    fit = m.fit(sample, ref)
    early = np.array([[20, 7], [-3, 25]])
    baseline = b[[1, 5]]
    pred, bands = m.apply(fit, early, baseline)
    assert set(pred) == set(m.METHODS)
    assert len(bands) == 8
    for kind in m.FITS:
        data = sample - ref if kind == "residual" else sample
        base = baseline if kind == "residual" else 0 * baseline
        avg = data.mean(axis=0)
        centered = data - avg
        for issue, cols in m.SHRINK.items():
            name = f"{kind}_{issue}"
            x = centered[:, cols]
            targets = centered[:, 2:]
            matrix = np.vstack((x, np.eye(len(cols)) * 5 * np.sqrt(len(x))))
            rhs = np.vstack((targets, np.zeros((len(cols), 6))))
            weights = np.linalg.lstsq(matrix, rhs, rcond=None)[0]
            actual = (
                base[:, 2:]
                + avg[2:]
                + (early[:, cols] - base[:, cols] - avg[list(cols)]) @ weights
            )
            np.testing.assert_allclose(pred[name], actual, atol=1e-10)
            expected = (
                np.sqrt(25 + ((rhs - matrix @ weights) ** 2).sum(axis=0) / len(x))
                * 1.644853627
            )
            np.testing.assert_allclose(
                bands[name], np.tile(expected, (2, 1)), atol=1e-10
            )


def test_inference_cannot_accept_future_values_or_alter_prior_issues():
    y, b = simulated()
    fit = m.fit(y.reshape(-1, 8), np.tile(b, (len(y), 1)))
    with pytest.raises(ValueError, match="first two"):
        m.apply(fit, y[3], b)
    with pytest.raises(ValueError, match="Missing"):
        m.apply(fit, np.full((7, 2), np.nan), b)
    a, w = m.apply(fit, y[3, :, :2], b)
    other = y[3].copy()
    other[:, 1] += 12
    result, width = m.apply(fit, other[:, :2], b)
    for kind in m.FITS:
        for issue in ("prior", "first"):
            np.testing.assert_array_equal(
                a[kind + "_" + issue], result[kind + "_" + issue]
            )
        assert not np.allclose(a[kind + "_both"], result[kind + "_both"])
    for k, v in w.items():
        np.testing.assert_array_equal(v, width[k])
    no_body, _ = m.apply(fit, y[3, :, :2], b * 2)
    for issue in m.SHRINK:
        np.testing.assert_array_equal(
            a["signals_" + issue], no_body["signals_" + issue]
        )
    np.testing.assert_allclose(
        a["decay"][:, 1], b[:, 3] + (y[3, :, 1] - b[:, 1]) * np.exp(-30 / 45)
    )
    np.testing.assert_allclose(
        a["decay"][:, -1], b[:, 7] + (y[3, :, 1] - b[:, 1]) * np.exp(-90 / 45)
    )
    fit["signals"]["cov"][0, 1] += 1
    with pytest.raises(ValueError, match="covariance"):
        m.apply(fit, y[3, :, :2], b)


def test_paired_uncertainty_and_person_weighting():
    ids = np.array([1, 1, 1, 1, 2, 3, 4, 5])
    y = np.zeros((8, 2))
    point = {k: y.copy() for k in m.METHODS}
    point["decay"][:4] = [10, 20]
    score1 = score.report(ids, y, point, {})
    assert score1["methods"]["decay"]["mae"] == 3
    assert score1["methods"]["decay"]["times"].tolist() == [2, 4]
    assert score1["contrasts"]["residual_both_vs_decay"]["improved"] == 1
    assert score1["contrasts"]["residual_both_vs_decay"]["delta"] == -3
    with pytest.raises(ValueError, match="five people"):
        score.report(np.zeros_like(ids), y, point, {})
    with pytest.raises(ValueError, match="Missing forecast"):
        point["latest"][1, 0] = np.nan
        score.report(ids, y, point, {})
    changes, b = simulated()
    result = development.crossfit(changes, b, [(0, 1), (2, 3)])
    assert result["people"] == 15 and result["visits"] == 30
    assert all("coverage" not in x for x in result["methods"].values())
    assert result["methods"]["zero"]["mae"] == pytest.approx(
        result["methods"]["signals_prior"]["mae"]
    )


@pytest.mark.skipif(not shutil.which("node"), reason="Needs Node for numerical parity")
def test_eight_point_body_clock_uses_the_same_physiological_path():
    z = m.bath()
    assert z.shape == (7, 8)
    np.testing.assert_allclose(
        z[:, [0, 1, 2, 3, 5, 7]], m.reference.reference()[:, :, 1], atol=1e-11
    )
    ext = m.breakfasts([(54, 2.5, 11, 3.3), (50, 18, 14, 5)])
    assert ext.shape == (2, 8) and np.isfinite(ext).all()


def test_fit_and_development_are_separate_and_do_not_store_rows():
    r = json.loads(m.FIT.read_text())
    a = json.loads(m.DEV.read_text())
    assert r["plan"] == a["plan"] == m.PLAN
    assert r["files"] == a["files"] == m.FILES
    assert set(r["moments"]) == set(m.FITS)
    assert r["clock"] == list(m.CLOCK) and r["ridge"] == 25
    for params in r["moments"].values():
        assert set(params) == {"mean", "cov"}
        m.kernel(params, "both")
    assert a["meals"]["visits"] == 105 and a["pairs"]["visits"] == 90
    assert a["meals"]["contrasts"]["residual_both_vs_decay"]["improved"] == 13
    values = a["meals"]["methods"]
    assert values[m.MAIN]["mae"] > values["residual_prior"]["mae"]
    assert a["pairs"]["contrasts"]["residual_both_vs_decay"]["interval"][1] > 0


def test_delayed_prefix_windows_are_left_open_and_reject_future_readings():
    from datetime import datetime

    at = datetime(2021, 2, 1)

    def readings(rows, delay=0):
        signal = {at + t * transfer.MIN: v for t, v in rows}
        return transfer.prefix(at, sorted(signal), signal, delay)

    rows = [
        (-16, 580),
        (-15, 95),
        (-5, 105),
        (0, 200),
        (5, 210),
        (10, 121),
        (11, 156),
        (15, 124),
        (16, 281),
        (20, 310),
        (25, 129),
        (28, 148),
        (30, 137),
        (30.001, 190),
    ]
    assert readings(rows) == [24, 37]
    assert readings(rows, 5) == [21, 29]
    assert readings([r for r in rows if r[0] <= 30]) == [24, 37]
    assert readings([r for r in rows if r[0] <= 25], 5) == [21, 29]
    assert readings([r for r in rows if r[0] != -15]) is None
    assert readings([r for r in rows if r[0] not in [11, 15]]) is None
    assert readings([r for r in rows if r[0] not in [28, 30]]) is None
    assert readings([r for r in rows if r[0] != 10], 5) is None
    assert readings([r for r in rows if r[0] != 25], 5) is None
    with pytest.raises(ValueError):
        readings(rows, -5)


def test_hall_baseline_shift_uses_the_same_medians_as_the_original_clock():
    from datetime import datetime

    at = datetime(2020, 1, 1)
    rows = [
        (at + transfer.MIN * t, str(v))
        for t, v in [
            (-30, 230),
            (-15, 90),
            (-10, 92),
            (-5, 95),
            (0, 104),
            (0, 114),
            (15, 112),
            (30, 170),
        ]
    ]
    assert transfer.relative_zero(rows) == 92 - 109
    assert transfer.relative_zero([r for r in rows if r[0] != at]) is None


def test_two_external_groups_keep_the_frozen_model_and_negative_results(
    monkeypatch, tmp_path
):
    assert set(transfer.frozen()) == set(m.FITS)
    ext = json.loads(m.EXT.read_text())
    assert ext["commit"] == transfer.LOCK and ext["fit"] == transfer.SHA
    assert ext["target"] == [60, 120] and ext["seed"] == m.SEED
    stanford, duke = ext["hall"], ext["duke"]
    assert stanford["available"] == 176 and stanford["excluded"] == 56
    assert stanford["matched"]["visits"] == stanford["at_zero"]["visits"] == 119
    assert duke["flow"]["included"] == 150 and not duke["missing_prefix"]
    assert duke["matched"]["visits"] == duke["delayed"]["visits"] == 150
    for g, people, cases, improved in [(stanford, 29, 120, 17), (duke, 14, 150, 0)]:
        data = g["all"]
        assert (data["people"], data["visits"]) == (people, cases)
        test = data["contrasts"]["residual_both_vs_decay"]
        assert test["delta"] > 0 and test["improved"] == improved
        methods = data["methods"]
        assert (
            methods["decay"]["mae"]
            < methods[m.MAIN]["mae"]
            < methods["signals_both"]["mae"]
        )
        cov = methods[m.MAIN]["coverage_by_time"]
        assert cov[1] < cov[0] < 0.90
    assert stanford["all"]["contrasts"]["residual_both_vs_decay"]["interval"][0] < 0
    assert duke["all"]["contrasts"]["residual_both_vs_decay"]["interval"][0] > 0
    # Tampering with a digest must be detected before looking up new records.
    path = tmp_path / "model.json"
    path.write_bytes(m.FIT.read_bytes() + b" ")
    monkeypatch.setattr(m, "FIT", path)
    with pytest.raises(ValueError, match="original Bath"):
        transfer.run(tmp_path / "unused", tmp_path / "missing")


@pytest.mark.skipif(not shutil.which("node"), reason="Needs Node for readout parity")
def test_browser_and_frozen_learner_agree_for_every_issue_and_reference():
    assert assets.render() == assets.DEST.read_text(encoding="utf-8")
    probe = subprocess.run(
        ["node", m.ROOT / "tests/world_meal_update.cjs"],
        text=True,
        check=True,
        timeout=60,
        capture_output=True,
    )
    data = json.loads(probe.stdout)
    assert data["fit"] == transfer.SHA
    fit = transfer.frozen()
    curves = dict(zip(m.source.FOODS, m.bath(), strict=True))
    assert len(data["checks"]) == len(curves) * 4 * 3 * 3
    batch = data["checks"]
    early = np.array([e for _, e, _, _ in batch])
    body = np.stack([curves[key] for key, _, _, _ in batch])
    predictions, bands = m.apply(fit, early, body)
    for i, (_, values, n, out) in enumerate(batch):
        k = out["policy"]
        assert out["time"] == list(m.CLOCK[2:]) and out["cutoff"] == n * 15
        if out["method"] == "decay" and n == 1:
            ref = body[i, 2:] + (values[0] - body[i, 0]) * np.exp(
                (15 - np.asarray(m.CLOCK[2:])) / 45
            )
        else:
            ref = predictions[k][i]
        np.testing.assert_allclose(out["center"], ref, rtol=0, atol=2e-8)
        if k in bands:
            expected = bands[k][i]
            np.testing.assert_allclose(out["low"], ref - expected, rtol=0, atol=2e-8)
            np.testing.assert_allclose(out["high"], ref + expected, rtol=0, atol=2e-8)
        else:
            assert out["low"] is out["high"] is None


def test_study_is_derived_from_verified_summaries_in_both_languages():
    from tools.evidence import meal_sensor_paper as paper

    doc = paper.render()
    assert doc == paper.PAGE.read_text(encoding="utf-8")
    assert "<script" not in doc and "default-src 'none'" in doc
    assert doc.count("<figure") == 6 and doc.count("<table>") == 5
    for key in ["ko", "en", "average", "hour", "later"]:
        assert f'id="{key}"' in doc and f'for="{key}"' in doc
    for token in [
        m.PLAN,
        transfer.LOCK,
        "10.17632/3m82byt9s3.1",
        "10.13026/aw6y-fc44",
        "10.1371/journal.pbio.2005143.s015",
        "ODC Attribution 1.0",
        "41.2%",
        "70.5%",
        "−1.65",
        "+3.64",
        "기본 설정은 감쇠 보정",
        "Decay remains the default.",
        "../?lang=auto#world/calibration/meals/update",
    ]:
        assert token in doc
    assert (
        paper.PAGE.with_name("index.html")
        .read_text(encoding="utf-8")
        .count('href="meal-update.html"')
        == 1
    )
