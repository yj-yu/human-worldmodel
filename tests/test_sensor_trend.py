"""Synthetic, non-clinical examples of the fixed 15-minute CGM study."""

import json
from collections import Counter
from dataclasses import replace
from datetime import datetime, timedelta

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import sensor_trend_data as data
from tools.evidence import sensor_trend_fit as fit
from tools.evidence import sensor_trend_model as m
from tools.evidence import sensor_trend_score as score
from tools.evidence import sensor_trend_transfer as transfer


def log(n=110):
    t = np.arange(n, dtype=np.int64) * 15 * data.US
    return data.Log("mock", t, np.arange(n) / 2 + 90, np.zeros(n, bool))


def test_duplicate_history_medians_and_no_scan_or_out_of_range():
    raw = (
        "format\nHora;Tipo de registro;Histórico glucosa (mg/dL);Scan\n"
        "2000/01/01 00:00;0;120;\n2000/01/01 00:00;0;140;\n"
        "01-01-2000 00:15;1;;101\n01/01/00 00:15;0;99;\n"
        "none;0;100;\n2000/01/01 00:15;0;601;\n"
    ).encode("cp1252")
    f = Counter()
    [s] = data.series("demo", data.history(raw, f), f)
    np.testing.assert_equal(s.t, [0, 15 * data.US])
    np.testing.assert_equal(s.glucose, [130, 99])
    np.testing.assert_equal(s.repeated, [True, False])
    assert f == {
        "records": 1,
        "rows": 5,
        "times": 2,
        "duplicates": 1,
        "invalid": 2,
        "nonhistorical_or_empty": 1,
    }
    with pytest.raises(ValueError, match="mg/dL"):
        list(data.history(raw.replace(b"mg/dL", b"mmol"), f))
    assert data.stamp(datetime(2000, 1, 1) - timedelta(microseconds=1)) == -1
    with pytest.raises(ValueError):
        replace(s, t=s.t[::-1])


def test_ties_availability_and_future_changes_do_not_select_the_forecast():
    a = log()
    b = log(101)
    a.glucose[101:] = 450
    a.repeated[101:] = True
    parts = [data.history_slots(v, v.t[100:101], Counter()) for v in (a, b)]
    for x, y in zip(*parts, strict=True):
        np.testing.assert_equal(x, y)
    (ok, past, clean) = parts[0]
    assert ok[0] and clean[0]
    np.testing.assert_equal(past[0], a.glucose[:101])
    counts = Counter()
    examples = list(data.examples(b, counts, block=11))
    assert counts["missing_target"] == 1 and counts["issued"] == 20
    assert sum(len(x[1]) for x in examples) == 19
    idx, good = data.nearest(np.array([1, 3, 10]), np.array([2, 4, 8]), 1)
    np.testing.assert_equal(idx, [0, 1, 2])
    np.testing.assert_equal(good, [True, True, False])
    with pytest.raises(ValueError, match="stored"):
        data.history_slots(a, b.t[-1:] - 1, Counter())


def test_eligibility_checks_recent_gaps_and_count_of_complete_earlier_windows():
    def evaluate(skip=(), shift=0):
        a = log(101)
        a.t[-2] += shift * data.US
        only = ~np.isin(np.arange(len(a.t)), skip)
        s = data.Log(a.key, a.t[only], a.glucose[only], a.repeated[only])
        counts = Counter()
        ok, past, _ = data.history_slots(s, s.t[-1:], counts)
        return bool(ok[0]), past, counts

    assert evaluate(shift=2)[0] and evaluate(shift=-2)[0]
    assert evaluate(shift=3)[2]["recent_spacing"] == 1
    assert evaluate([95])[2]["latest_slots"] == 1
    assert evaluate(range(20))[2]["early_slots"] == 1
    assert evaluate(range(3, 95, 5))[2]["early_runs"] == 1
    ok, past, _ = evaluate(range(19))
    assert ok and np.isnan(past).sum() == 19
    assert np.isfinite(m.features(past, m.reference()).x).all()


def test_sensitivity_masks_use_every_observed_bin_and_the_label():
    a = log(110)
    a.repeated[0] = True
    a.repeated[108] = True
    a.t[104] += data.US
    p, f = data.collect([a], Counter(records=1, rows=110, times=110))
    assert (f["issued"], f["targets"], f["people"]) == (29, 28, 1)
    assert p.unique.sum() == 6
    assert p.exact.sum() == len(p.target) - 2
    assert p.early.all()
    np.testing.assert_equal(p.past[-1], a.glucose[8:109])
    assert p.target[-1] == a.glucose[-1]
    assert data.STEPS[-1] == 0 and data.STEPS[0] == -1500 * data.US


def test_history_adaptation_matches_an_independent_augmented_least_squares():
    day = np.rint(105 + 20 * np.sin(np.arange(95) / 5))
    day[[10, 14, 24, 72]] = np.nan
    day[19] = 370
    past = np.r_[day, 95, 102, 107, 106, 117, 116]
    med = np.nanmedian(day)
    x, y = [], []
    for j in range(92):
        a, b, c, d = day[j : j + 4]
        if np.isfinite(a + b + c + d):
            x.append(np.clip([(c - b) / 20, (b - a) / 20, (c - med) / 40], -3, 3))
            y.append(np.clip((d - c) / 20, -3, 3))
    lam = (len(x) * 0.10) ** 0.5
    slopes, *_ = np.linalg.lstsq(
        np.vstack([x, lam * np.eye(3)]), np.r_[y, lam * 0.5, 0, 0], rcond=None
    )
    v = m.features(past[None], m.reference())
    np.testing.assert_allclose(v.x[0, 7:10], slopes, atol=1e-12)
    assert v.offset[0] == pytest.approx(slopes @ [-0.05, 0.55, (116 - med) / 40])
    np.testing.assert_allclose(v.x[0, :5], [-0.05, 0.55, -0.05, 0.25, 0.35])
    np.testing.assert_allclose(v.perturb()[0, 7:], [0.5, 0, 0, -0.025, 0])
    np.testing.assert_allclose(v.scale, np.hypot(5, np.nanmedian(abs(np.diff(day)))))
    for col, value in [(-1, np.nan), (-3, 601), (21, 10), (90, np.inf)]:
        wrong = past.copy()
        wrong[col] = value
        with pytest.raises(ValueError):
            m.features(wrong[None], m.reference())


def test_users_do_not_cross_the_partitions_or_gain_weight_with_repeats():
    ids = np.array([1, 1, 1, 2, 3, 4, 5, 6, 6, 7, 5])
    which = fit.split(ids)
    assert set(ids[which]) == {1, 6}
    assert not np.intersect1d(ids[which], ids[~which]).size
    np.testing.assert_allclose(
        np.bincount(ids, weights=m.weights(ids))[1:], np.ones(7) / 7
    )
    centers = {k: np.full(11, 100.0) for k in m.METHODS}
    radii = {k: np.full(11, 5.0) for k in m.METHODS}
    pred = m.Forecast(centers, radii)
    # A single high error for one of three issues of participant 1 cannot
    # outweigh 10% of the full population. A participant with one issue can.
    y = np.full(11, 110.0)
    y[0] = 150
    assert set(m.calibrate(pred, y, m.weights(ids)).values()) == {2.0}
    y[3] = 125
    assert set(m.calibrate(pred, y, m.weights(ids)).values()) == {5.0}


def test_score_pairs_by_participant_recomputes_windows_and_respects_thresholds():
    owners = np.repeat(np.arange(5), [1, 1, 1, 1, 10])
    y = np.where(owners == 4, 115, 100)
    flags = np.ones(len(y), bool)
    p = data.Panel(owners, np.full((len(y), 101), 100.0), y, flags, flags, flags)
    centers = {k: np.full(len(y), 100.0) for k in m.METHODS}
    radii = {k: np.full(len(y), 5.0) for k in m.METHODS}
    radii[m.DYNAMIC] *= 2
    pred = m.Forecast(centers, radii)
    assert score.summarize(p, pred, flags, minimum=10) is None
    result = score.summarize(p, pred, flags)
    stats = result["metrics"]
    assert stats[m.MAIN] == {
        "mae": 3,
        "bias": -3,
        "coverage": 0.8,
        "width": 10,
        "score": 50,
    }
    assert stats[m.DYNAMIC]["score"] == 40
    assert result["point"]["hold"]["tied"] == 5
    assert result["conditional_minus_fixed"]["score"]["lower"] == 1
    assert result["conditional_minus_fixed"]["score"]["delete_one"] == [-15.0, 10.0]
    sites = {k: {"all": json.loads(json.dumps(result))} for k in transfer.EXTERNAL}
    for r in sites.values():
        for key in ("adaptive", "hold", "trend"):
            r["all"]["point"][key]["interval"] = [-1, -0.1]
        r["all"]["metrics"][m.DYNAMIC]["coverage"] = 0.88
        r["all"]["conditional_minus_fixed"]["score"]["interval"] = [-2, -0.5]
    assert all(score.decisions(sites).values())
    sites["stanford"]["all"]["point"]["trend"]["interval"][1] = 0
    sites["hupa"]["all"]["metrics"][m.DYNAMIC]["coverage"] = 0.8799
    gate = score.decisions(sites)
    assert gate["primary"] and not gate["point"] and not gate["band"]
    with pytest.raises(ValueError):
        score.decisions({"hupa": sites["hupa"]})


def test_frozen_network_and_conditional_radius_on_a_synthetic_series():
    f = transfer.load()
    with pytest.raises(ValueError, match="checkpoint"):
        transfer.load(m.FIT.read_bytes() + b" ")
    assert set(f["source"]) == {"brno", "shanghai"}
    assert f["spec"]["hidden"] == [24, 12]
    past = np.r_[np.full(95, 99.0), 95, 102, 109, 122, 132, 136][None]
    v = m.features(past, f["previous"])
    p = m.predict(v, f["models"]).scaled(f["factor"])
    assert p.center["hold"][0] == 136
    assert p.center["adaptive"][0] == 138
    assert p.center["linear"][0] == pytest.approx(138.68456785240417, abs=1e-10)
    assert p.center["neural"][0] == pytest.approx(137.85972353516055, abs=1e-10)
    assert p.center["neural"][0] == p.center["conditional"][0]
    assert p.radius["neural"][0] == pytest.approx(9.096562332899964, abs=1e-10)
    assert p.radius["conditional"][0] == pytest.approx(6.686793476187139, abs=1e-10)
    past[0, -1] = 600
    z = m.predict(m.features(past, f["previous"]), f["models"])
    assert z.center["trend"][0] == 660
    assert all(abs(center[0] - 600) <= 60 for center in z.center.values())
    with pytest.raises(ValueError, match="size"):
        m.ensemble(v.x, {"linear": [[([[]], [0.0])]] * 2}, "linear")


def test_calibration_has_no_test_label_or_person_level_output():
    f = transfer.load()
    dev = json.loads(m.DEV.read_bytes())
    assert dev["fit"] == transfer.FIT and dev["plan"] == m.PLAN
    assert dev["development"] == f["development"]
    assert set(dev["sites"]) == set(fit.SITES) == set(dev["sources"])
    for k, site in dev["sites"].items():
        part = f["development"][k]
        assert set(site) == {"all", "recent", "future", "unique", "exact", "early"}
        assert site["all"]["people"] == part["calibration"]["people"]
        assert site["all"]["targets"] == part["calibration"]["issues"]
        assert (
            part["training"]["issues"] + part["calibration"]["issues"]
            == part["observations"]["targets"]
        )
    for method in m.METHODS:
        coverage = [
            site["all"]["metrics"][method]["coverage"] for site in dev["sites"].values()
        ]
        assert np.mean(coverage) >= 0.8999


def test_alternate_clock_and_solver_on_irregular_times():
    from tools.evidence import sensor_trend_verify as verify

    rng = np.random.default_rng(43)
    minutes = np.unique(np.r_[np.arange(330) * 5, rng.integers(-50, 1750, size=200)])
    record = data.Log(
        "x",
        minutes * data.US,
        rng.uniform(35, 570, len(minutes)),
        rng.random(len(minutes)) < 0.01,
    )
    flow = Counter()
    alt = verify.clock(record, flow)
    f = Counter()
    chunks = list(data.examples(record, f, block=13))
    for x, y in zip(alt, zip(*chunks, strict=True), strict=True):
        np.testing.assert_equal(x, np.concatenate(y))
    assert {k: v for k, v in flow.items() if k != "targets"} == f
    inputs = m.features(alt[0], m.reference())
    for actual, expected in zip(
        verify.normalized(alt[0], m.reference()),
        [inputs.x, inputs.previous, inputs.scale],
        strict=True,
    ):
        np.testing.assert_allclose(actual, expected, rtol=0, atol=1e-11)


def test_external_evaluation_is_frozen_and_includes_negative_results():
    from tools.evidence import sensor_trend_verify as verify

    report = verify.read_frozen(m.EXT, verify.RESULT)
    assert report["decisions"] == score.decisions(report["sites"])
    assert report["decisions"] == {
        "band": False,
        "primary": False,
        "point": False,
        "comparisons": {"adaptive": False, "hold": True, "trend": True},
    }
    assert set(report["sources"]) == set(transfer.EXTERNAL)
    for name, site in report["sites"].items():
        f = report["observations"][name]
        assert f["times"] + f.get("duplicates", 0) + f.get("invalid", 0) == f["rows"]
        assert (
            f["issued"] - f["missing_target"] == f["targets"] == site["all"]["targets"]
        )
        for group in ("recent", "future"):
            assert sum(v["targets"] for v in site[group].values()) == f["targets"]
        assert set(site["all"]["metrics"]) == set(m.METHODS)
        assert site["all"]["conditional_minus_fixed"]["score"]["interval"][1] < 0
    h = report["sites"]["hupa"]
    s = report["sites"]["stanford"]
    assert h["all"]["point"]["adaptive"]["lower"] == h["all"]["people"] == 23
    assert h["all"]["metrics"]["conditional"]["coverage"] < 0.88
    assert s["all"]["point"]["adaptive"]["interval"][1] > 0
    assert s["recent"]["rapid"]["metrics"]["conditional"]["coverage"] > 0.89
    assert s["future"]["rapid"]["metrics"]["conditional"]["coverage"] < 0.45


def test_browser_matches_frozen_predictions_and_bounded_history():
    import subprocess

    from tools.evidence import sensor_trend_assets as asset

    assert asset.script() == asset.DEST.read_text(encoding="utf-8")
    fit = transfer.load()
    rng = np.random.default_rng(265)
    x = rng.uniform(70, 175, size=(63, 101))
    x[:3] = 98
    x[1, -1] = 600
    x[2, -1] = 20
    x[3:15, :19] = np.nan
    x[15:30, 12:23] = np.nan
    x[30:, :] = rng.uniform(20, 600, size=(33, 101))
    inputs = m.features(x, fit["previous"])
    p = m.predict(inputs, fit["models"]).scaled(fit["factor"])
    code = """
const dir=process.argv[1]+'/hwm_';
for(const name of ['dynamics','meal_next_data','meal_next_model','sensor_trend_data','sensor_trend_model'])require(dir+name+'.js');
const S=globalThis.HWMStudio;
const rows=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const results=rows.map(S.SensorTrendModel.forecast);
const digest=require('node:crypto').createHash('sha256').update(S.SensorTrendData.raw).digest('hex');
console.log(JSON.stringify({results,digest}));
"""
    reply = subprocess.run(
        ["node", "-e", code, asset.DEST.parent],
        input=json.dumps(
            [[float(z) if np.isfinite(z) else None for z in row] for row in x],
            allow_nan=False,
        ),
        timeout=30,
        capture_output=True,
        check=True,
        text=True,
    )
    got = json.loads(reply.stdout)
    assert got["digest"] == transfer.FIT
    rows = got["results"]
    np.testing.assert_allclose(
        [row["profile"]["x"] for row in rows], inputs.x, rtol=0, atol=1e-11
    )
    for key in m.METHODS:
        for name, ref in (("center", p.center[key]), ("r", p.radius[key])):
            np.testing.assert_allclose(
                [row["values"][key][name] for row in rows], ref, atol=1e-10, rtol=0
            )


def test_studio_time_series_and_local_replay():
    import subprocess
    from pathlib import Path

    subprocess.run(
        ["node", Path(__file__).with_name("world_sensor_trend.cjs")],
        timeout=70,
        check=True,
    )


def test_public_report_matches_both_sites_and_all_clock_sensitivities():
    from tools.evidence import sensor_trend_paper as paper

    doc = paper.PAGE.read_text(encoding="utf-8")
    assert doc == paper.render()
    assert "default-src 'none'" in doc and "<script" not in doc
    assert doc.count('name="subset"') == 4 and doc.count('name="clock"') == 2
    assert doc.count('href="../?lang=auto#world/sensor-trend"') >= 1
    assert "43.97%" in doc and "86.13%" in doc and "90.02%" in doc
    x = json.loads(m.EXT.read_bytes())
    for name, d in x["sites"].items():
        for key in paper.MODES:
            assert paper.chart(name, d[key]) in doc
        for group in ("recent", "future"):
            assert paper.coverage(name, d, group) in doc
        for method in m.POINT:
            stat = d["all"]["metrics"][method]
            assert f"{stat['mae']:.3f}" in doc
    assert transfer.FIT == paper.v.transfer.FIT
    assert all(key in doc for key in (m.PLAN, paper.v.LOCK, paper.RESULT))
