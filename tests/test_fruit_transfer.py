"""Only artificial measurements and the public aggregate report enter tests."""

import io
import json
import shutil
import subprocess
import zipfile

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import fruit_assets as assets
from tools.evidence import fruit_model as m
from tools.evidence import fruit_source as src
from tools.evidence import fruit_study as s


def sample():
    head = [[None] * 72 for _ in range(3)]
    head[1][1] = "Participant ID"
    head[1][6] = "Condition"
    for t in src.METER:
        c = 12 + 4 * (t // 15)
        head[0][c - 2] = f"{t} min"
        head[1][c] = "Capillary  mean"
        head[2][c] = "mmol/L"
    for t in src.SENSOR:
        c = 47 + t // 5
        head[0][c] = f"{t} min"
        head[1][c] = "CGM"
        head[2][c] = "mmol/L"
    rows = []
    for i in range(src.PEOPLE):
        for j, name in enumerate(src.FOODS):
            row = [None] * 72
            row[1] = i
            row[6] = name
            for t in src.METER:
                row[12 + 4 * (t // 15)] = (
                    6 + (i + j * 0.5) * 0.01 + np.sin((t + j) / 40).item()
                )
            for t in src.SENSOR:
                row[47 + t // 5] = 5 + (i + j) * 0.01 + np.sin((t - j) / 37).item()
            rows.append(row)
    return head, rows


def synthetic():
    head, rows = sample()
    return src.measure(rows, head)


def test_mismatched_archive_columns_and_visits_fail_closed(tmp_path):
    with pytest.raises(ValueError, match="outside"):
        src.archive(src.ROOT)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, mode="w") as z:
        z.writestr("fake.xlsx", b"0" * src.SIZE)
    (tmp_path / "fruit.zip").write_bytes(buffer.getvalue())
    with pytest.raises(ValueError, match="locked"):
        src.archive(tmp_path)
    head, rows = sample()
    with pytest.raises(ValueError, match="Incomplete"):
        src.measure(rows[1:], head)
    with pytest.raises(ValueError, match="duplicate"):
        src.measure(rows + [rows[0]], head)
    rows[0][12] = None
    with pytest.raises(ValueError, match="missing"):
        src.measure(rows, head)
    head[2][47] = "wrong"
    with pytest.raises(ValueError, match="clock"):
        src.measure(rows, head)


def test_measurement_grids_and_visit_resets_are_independent():
    b, c = synthetic()
    assert b.shape == (15, 7, 7) and c.shape == (15, 7, 9)
    assert b[0, 0, 0] == pytest.approx(6 * src.FACTOR)
    d = s.panel(b, c)
    assert len(d.time) == 630
    np.testing.assert_equal(d.previous[:6], c[0, 0, [0, 1, 2, 3, 5, 7]])
    np.testing.assert_equal(d.time[:6], src.METER[1:])
    np.testing.assert_equal(d.sensor[:6], c[0, 0, [1, 2, 3, 4, 6, 8]])
    score = s.transfer(b, c)
    assert score["first"]["pairs"] == 210 and score["later"]["pairs"] == 420
    assert score["all"]["people"] == 15 and score["all"]["pairs"] == 630
    assert all(v["pairs"] == 90 for v in score["conditions"].values())
    other = s.transfer(b, c + np.arange(15)[:, None, None] * 3)
    assert score["all"] != other["all"]
    np.testing.assert_allclose(m.responses(b, c), m.responses(b + 4, c + 123))


def test_simulated_meter_ramp_and_signed_average():
    ts = np.asarray(src.METER)
    meter = np.array([[[109 - 0.7 * t for t in ts]]])
    paths = m.observations(meter)
    for k, tau in [("tau_7_1", 7.1), ("tau_9_7", 9.7), ("tau_20_5", 20.5)]:
        expected = -0.7 * (ts[1:] - tau * (1 - np.exp(-ts[1:] / tau)))
        np.testing.assert_allclose(paths[k][0, 0], expected)
    np.testing.assert_allclose(paths["shift"][0, 0], -0.7 * (ts[1:] - 9.7))
    assert s.average(paths["meter"]).item() == pytest.approx(-42)
    assert np.all(m.design(src.FOODS["SLOW"], [-15, 0]) == 0)
    assert np.isfinite(m.features()).all()


def test_full_and_jointly_held_out_coefficients_match_independent_ridge():
    y = m.responses(*synthetic())
    x = m.features()
    solver = x[..., [0, 3]] * 16
    coeff = m.weights(x, solver, y)
    design = np.broadcast_to(x, (15, *x.shape)).reshape(-1, 9)
    rows = len(design)
    extended = np.vstack([design, np.eye(9) * np.sqrt(rows * 0.01)])
    for k, expected in enumerate((y, y - solver)):
        data = np.vstack([expected.reshape(rows, 2) / 20, np.zeros((9, 2))])
        answer = np.linalg.lstsq(extended, data, rcond=None)[0]
        np.testing.assert_allclose(coeff[:, k, :], answer, atol=1e-12)
    for left in ((2,), (1, 2)):
        changed = y.copy()
        changed[1] += 23
        changed[:, left] += 60
        a = m.split(y, x, solver, 1, left)
        b = m.split(changed, x, solver, 1, left)
        for key in a:
            np.testing.assert_array_equal(a[key], b[key])
        assert not np.array_equal(m.weights(x, solver, changed), coeff)
    singles, target, pairs = m.crossfit(y, x, solver)
    assert target.shape == (15, 6, 6, 2)
    for j, (a, b) in enumerate(m.pair_indices()):
        np.testing.assert_equal(target[:, j], y[:, a] - y[:, b])
        np.testing.assert_equal(pairs["mean"][:, j], 0)
        test = m.split(y, x, solver, 4, (a, b))
        for key in pairs:
            np.testing.assert_equal(pairs[key][4, j], test[key][0] - test[key][1])
    np.testing.assert_equal(
        singles["mean"][0, 3], y[1:, [0, 1, 2, 4, 5, 6]].mean((0, 1))
    )


def test_simulator_and_curve_scoring_do_not_require_visits():
    if not shutil.which("node"):
        pytest.skip("Need Node.js for the synthetic reference")
    x = m.reference()
    assert x.shape == (7, 6, 2)
    assert not np.allclose(x[1], x[2])
    b, c = synthetic()
    result = s.evaluate(b, c, x)
    assert result["visits"] == 105
    for case, n in [("meals", 7), ("contrasts", 6)]:
        bucket = result[case]["sensor"]
        assert len(bucket["conditions"]) == n
        assert set(bucket["methods"]) == set(m.MODELS)
        assert list(bucket["minutes"]) == [str(i) for i in src.METER[1:]]
    assert (
        result["contrasts"]["sensor"]["methods"]["mean"]
        == result["contrasts"]["sensor"]["methods"]["zero"]
    )


def test_release_keeps_failed_transfer_and_distinguishes_the_two_holdouts():
    r = assets.load()
    assert r["visits"] == 105 and r["post_dose_pairs"] == 630
    assert assets.ASSET.read_text(encoding="utf8") == assets.render()
    assert r["devices"]["all"]["contrasts"]["updated_vs_simple"]["improved"] == 0
    assert r["reconstruction"]["contrasts"]["tau_9_7_vs_shift"]["delta"] > 0
    a = r["meals"]["capillary"]
    assert a["contrasts"]["corrected_vs_solver"]["improved"] == 14
    assert a["methods"]["corrected"]["mae"] == pytest.approx(13.48, abs=0.005)
    assert a["contrasts"]["corrected_vs_mean"]["delta"] < 0
    assert r["meals"]["sensor"]["contrasts"]["corrected_vs_mean"]["delta"] > 0
    for c in ("capillary", "sensor"):
        a = r["meals"][c]["conditions"]
        b = r["contrasts"][c]
        assert b["contrasts"]["corrected_vs_solver"]["delta"] > 0
        for code, row in b["conditions"].items():
            i, j = code.split("-")
            np.testing.assert_allclose(
                np.subtract(a[i]["observed"]["mean"], a[j]["observed"]["mean"]),
                row["observed"]["mean"],
                atol=1e-8,
            )
            assert not np.allclose(
                np.subtract(
                    a[i]["predicted"]["corrected"], a[j]["predicted"]["corrected"]
                ),
                row["predicted"]["corrected"],
            )
            np.testing.assert_allclose(row["predicted"]["mean"], 0, atol=1e-8)


@pytest.mark.skipif(not shutil.which("node"), reason="Node.js needed for Studio")
def test_studio_uses_the_correct_holdout_and_matches_the_python_model():
    run = subprocess.run(
        ["node", src.ROOT / "tests" / "world_fruit.cjs"],
        text=True,
        capture_output=True,
        check=True,
        timeout=60,
    )
    web = json.loads(run.stdout)
    report = assets.load()
    ref = dict(zip(src.FOODS, m.reference(), strict=True))
    for kind in ("meals", "contrasts"):
        assert set(web[kind]) == set(m.CHANNELS)
        for i, channel in enumerate(m.CHANNELS):
            records = report[kind][channel]["conditions"]
            assert web[kind][channel].keys() == records.keys()
            for code, case in records.items():
                result = web[kind][channel][code]
                a, *b = code.split("-")
                x = ref[a] - ref[b[0]] if b else ref[a]
                np.testing.assert_allclose(result["solver"][1:], x[:, i], atol=1e-11)
                for name in ("corrected", "solver", "mean"):
                    np.testing.assert_allclose(
                        result[name], [0, *case["predicted"][name]], atol=1e-8
                    )
                    assert result["predictedAverage"][name] == pytest.approx(
                        s.average(np.array(result[name][1:])).item(), abs=1e-8
                    )
                assert result["observed"] == [0, *case["observed"]["mean"]]
                assert [result[k][1:] for k in ("low", "high")] == case["observed"][
                    "interval"
                ]
                assert result["average"] == case["duration_mean"]["observed"]
                assert result["mae"] == assets.mae(case["errors"])

    fit = report["exploration"]
    assert len(web["edits"]) == 10
    for trial in web["edits"]:
        assert "observed" not in trial and "mae" not in trial
        assert trial["clock"] == list(range(121))
        ch = m.CHANNELS.index(trial["channel"])
        params = [trial["row"][k] for k in ("grams", "fiber", "ratio", "minutes")]
        x = m.design(params, trial["clock"])
        for name in ("direct", "correction"):
            expected = x @ np.array(fit[name])[:, ch] * m.SCALE
            actual = (
                trial["direct"]
                if name == "direct"
                else np.subtract(trial["corrected"], trial["solver"])
            )
            np.testing.assert_allclose(actual, expected, atol=1e-10, rtol=1e-12)


def test_bilingual_meal_study_ships_the_checked_means_errors_and_provenance():
    from tools.evidence import fruit_paper as paper

    report = assets.load()
    page = paper.PAGE.read_text(encoding="utf-8")
    assert page == paper.render()
    assert "<script" not in page and "default-src 'none'" in page
    assert page.count("<figure>") == 4 and page.count('role="img"') == 4
    assert page.count("<table") == 3 and page.count("<circle ") == 28
    for id in ("meter", "cgm", "ko", "en"):
        assert f'for="{id}"' in page
    for value in (
        src.LOCK,
        src.PLAN,
        "NCT06333184",
        "10.17632/3m82byt9s3.1",
        "10.1016/j.ajcnut.2025.02.024",
        "10.6084/m9.figshare.20444397.v3",
        "CC BY 4.0",
        "../?lang=auto#world/calibration/meals",
        "../?lang=auto#world/calibration/devices/bath",
        "−12.2",
        "+24.3",
        "+27.0",
    ):
        assert value in page
    for key in ("meals", "contrasts"):
        for summary in report[key].values():
            for x in assets.mae(summary).values():
                assert f">{x:.2f}</td>" in page
    index = paper.PAGE.with_name("index.html").read_text(encoding="utf8")
    assert index.count('href="fruit.html"') == 1
