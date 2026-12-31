"""Resolution, issue-clock integrity and participant weights on synthetic series."""

import gzip
import json
from collections import Counter

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import cgm_resolution_data as data
from tools.evidence import cgm_resolution_model as m
from tools.evidence import cgm_resolution_score as score
from tools.evidence import cgm_resolution_transfer as transfer


def test_display_clock_duplicates_range_and_window_endpoints():
    s = "\t".join(transfer.HEADER) + "\n"
    for time, value in [
        ("00:05", 100),
        ("00:00", 90),
        ("00:05", 110),
        ("00:05", 601),
        ("00:10", 120),
    ]:
        s += f"2000-01-01 {time}:00\t{value}\texample\tunused\n"
    counts = Counter()
    [(t, y)] = transfer.group(gzip.compress(s.encode()), counts)
    assert counts == {
        "available": 1,
        "raw": 5,
        "repeated": 1,
        "unusable": 1,
        "timestamps": 3,
    }
    edges = np.arange(0, 16, 5)
    np.testing.assert_equal(data.latest(t, y, edges, True)[0], [np.nan, 90, 105, 120])
    np.testing.assert_equal(data.latest(t, y, edges, False)[0], [90, 105, 120, np.nan])
    with pytest.raises(ValueError):
        data.latest(t[::-1], y, edges, False)


def test_sparse_days_and_runs_do_not_bridge_missing_targets():
    days = np.full((4, 380), 98.0)
    days[1, 95:152] = np.nan
    days[2, 95::6] = np.nan
    days[3, 95:153] = np.nan
    np.testing.assert_array_equal(
        m.counts(days)[:, 2:], [[285, 276], [228, 219], [237, 0], [227, 218]]
    )
    np.testing.assert_equal(m.sufficient(days), [True, True, False, False])
    for i in (2, 3):
        with pytest.raises(ValueError):
            m.Inputs(days[[i]], np.array([0]), np.full((1, 7), 99.0))
    broken = days[:1].copy()
    broken[:, 145] = np.nan
    assert m.counts(broken)[0, 3] == 266
    broken[:, :20] = np.nan
    assert not m.sufficient(broken)[0]
    broken[0, 1] = 601
    with pytest.raises(ValueError):
        m.counts(broken)


def test_stanford_clock_is_anchored_to_the_quarter_hour_and_does_not_peek():
    t = np.arange(0, 1560, 5.0)
    y = 115 + 12 * np.sin(t / 37)
    counts = Counter()
    [block] = transfer.stream(7, t, y, counts)
    assert counts["issues"] == counts["candidates"] == counts["tight_issues"] == 3
    np.testing.assert_equal(block.at, [1500, 1515, 1530])
    np.testing.assert_equal(block.target, y[[303, 306, 309]])
    np.testing.assert_equal(block.x.previous[0], y[294:301])
    np.testing.assert_equal(block.x.days[0, 95:], y[:285])
    np.testing.assert_equal(
        block.x.days[0, :95], np.median(y[:285].reshape(95, 3), axis=1)
    )
    changed = y.copy()
    changed[t > 1500] += 37
    changed[(t >= 1425) & (t < 1470)] += 31
    [second, *_] = transfer.stream(7, t, changed, Counter(), block=1)
    params = transfer.frozen()

    def calc(z):
        return m.predict(z.x, params["previous"], params["shared"])[0]

    before, after = calc(block), calc(second)
    for name in m.METHODS:
        assert before[name][0] == pytest.approx(after[name][0])
    assert second.target[0] == block.target[0] + 37
    late = next(transfer.stream(7, t + 0.1, y, Counter()))
    assert late.at[0] == 1515
    assert late.x.previous[0, -1] == y[302]
    assert late.x.days[0, 95] == y[3]
    shifted = t.copy()
    shifted[303] -= 1.01
    assert not next(transfer.stream(7, shifted, y, Counter())).tight[0]
    duplicate = np.insert(t, 303, t[303] - 0.3)
    two = next(transfer.stream(7, duplicate, np.insert(y, 303, 131), Counter()))
    assert not two.tight[0] and two.target[0] == block.target[0]
    keep = t != 1515
    after_gap = next(transfer.stream(7, t[keep], y[keep], Counter()), None)
    assert after_gap is None


def augment(x, y, mass, ridge, anchor):
    p = len(anchor)
    weight = np.sqrt(mass)
    features = np.vstack([np.array(x) * weight[:, None], np.eye(p) * np.sqrt(ridge)])
    labels = np.r_[weight * y, np.sqrt(ridge) * np.asarray(anchor)]
    return np.linalg.lstsq(features, labels, rcond=None)[0]


def design(x, center, fine):
    a, b, c, d, e, f, g = x
    dx = (
        [
            (g - f) / 10,
            (f - e) / 10,
            (e - d) / 10,
            (d - c) / 10,
            (c - b) / 10,
            (b - a) / 10,
        ]
        if fine
        else [(g - d) / 20, (d - a) / 20]
    )
    return np.clip([*dx, (g - center) / 40], -3, 3)


def test_nested_regression_against_augmented_svd_and_legacy_solve():
    rng = np.random.default_rng(23987)
    days = rng.uniform(60, 201, (4, 380))
    days[:, 110:113] = np.nan
    days[2, 12] = np.nan
    idx = np.array([0, 1, 1, 1, 2, 3])
    who = np.array([0, 0, 0, 0, 1, 2])
    prev = rng.uniform(36, 260, (6, 7))
    truth = rng.uniform(48, 240, 6)
    x = m.Inputs(days, idx, prev)
    mass = np.array([1 / 6, 1 / 18, 1 / 18, 1 / 18, 1 / 3, 1 / 3])
    np.testing.assert_allclose(m.weights(who, idx), mass)
    centers = np.nanmedian(days[:, :95], axis=1)
    a = [design(z, centers[i], True) for z, i in zip(prev, idx, strict=True)]
    b = np.clip((truth - prev[:, -1]) / 20, -3, 3)
    pop = m.learn(x, truth, who, idx)
    np.testing.assert_allclose(
        pop, augment(a, b, mass, 0.05, np.zeros(7)), rtol=0, atol=6e-11
    )
    old = transfer.frozen()["previous"]
    base, slopes = m.profiles(days, old, pop)
    pred, width = m.predict(x, old, pop)
    for i, day in enumerate(days):
        for name, fine, anchor in (("local", True, pop), ("aligned", False, old)):
            a, b = [], []
            for j in range(95, 371):
                z = day[j : j + 10]
                if np.isnan(z).any():
                    continue
                a.append(design(z[:7], centers[i], fine))
                b.append(np.clip((z[9] - z[6]) / 20, -3, 3))
            check = augment(a, b, np.full(len(b), 1 / len(b)), 0.1, anchor)
            np.testing.assert_allclose(slopes[name][i], check, rtol=0, atol=1e-12)
    legacy = m.prior.predict(base.take(idx), prev[:, None, ::3], old)
    for name, ref in (("previous", "local"), ("hold", "hold"), ("trend", "trend")):
        np.testing.assert_allclose(pred[name], legacy[ref][:, 0])
    np.testing.assert_allclose(width, base.spread[idx])
    assert max(abs(pred["local"] - prev[:, -1])) <= 60
    changed = days.copy()
    changed[0, 95:] = 90
    isolated, _ = m.predict(m.Inputs(changed, idx, prev), old, pop)
    np.testing.assert_equal(pred["local"][1:], isolated["local"][1:])
    assert pred["local"][0] != isolated["local"][0]
    subset = np.array([5, 0, 3])
    reduced, _ = m.predict(x.take(subset), old, pop)
    np.testing.assert_allclose(reduced["local"], pred["local"][subset])


def test_scores_equalize_meals_before_people_and_preserve_pairing():
    who = np.array([0, 0, 0, 1])
    unit = np.array([0, 0, 1, 2])
    errors = np.array([1.0, 3.0, -4.0, 6.0])[:, None] * np.ones((1, 6))
    errors[:, -1] *= 0.5
    errors[3, -1] = 7
    z = score.Scores(
        who,
        unit,
        np.full(4, 60),
        np.array([True, False, False, False]),
        errors,
        np.ones(4),
        np.full_like(errors, 2.0),
    )
    out = score.common.rounded(z.tables(True))
    assert out["all"] == out["original"]
    assert out["all"]["methods"]["hold"] == pytest.approx(
        {"mae": 4.5, "bias": 2.5, "coverage": 0.125, "width": 4, "interval_score": 56.5}
    )
    effects = out["all"]["local_minus"]["hold"]["mae"]
    assert effects["difference"] == -0.25
    assert effects["improved"] == effects["worse"] == 1
    assert effects["delete_one"] == effects["interval"] == [-1.5, 1.0]
    assert out["timing"]["local_minus"]["hold"]["mae"]["delete_one"] is None
    assert z.take(~np.ones(4, bool)).report(False) == {"people": 0, "issues": 0}


def test_frozen_fit_and_internal_flow():
    params = transfer.frozen()
    review = json.loads(m.DEV.read_text())
    assert set(params) == {*m.SPEC, "source", "legacy", "previous", "shared", "factor"}
    assert (len(params["shared"]), len(params["previous"]), len(params["factor"])) == (
        7,
        3,
        6,
    )
    assert review["flow"]["fine"]["issues"] == review["all"]["issues"] == 5665
    assert review["all"]["meals"] == 575 and review["all"]["people"] == 58
    assert sum(group[2][0] for group in review["partitions"]) == 58
    assert sum(group[2][2] for group in review["partitions"]) == 5665
    assert set(params["methods"]) == set(review["all"]["methods"])


def test_release_checks_same_observations_and_paired_success_rule():
    from hashlib import sha256

    raw = m.EXT.read_bytes()
    assert (
        sha256(raw).hexdigest()
        == "2e3593d0e71c9afb60f6a67c2d05c55d28b56e1655bf64ea37d330c48ae5dbb8"
    )
    results = json.loads(raw)
    assert results["fit"] == transfer.FIT and results["internal"] == transfer.DEV
    assert results["stanford"]["source"] == transfer.S1
    assert results["duke"]["original"]["issues"] == 524
    assert results["duke"]["all"]["meals"] == 131
    for key, people, issues, strict, improved in (
        ("stanford", 57, 23480, 23466, 53),
        ("duke", 14, 1310, 1308, 14),
    ):
        site = results[key]
        main = site["all"]
        assert (main["people"], main["issues"], site["timing"]["issues"]) == (
            people,
            issues,
            strict,
        )
        assert set(main["methods"]) == set(m.METHODS)
        assert main["local_minus"]["previous"]["mae"]["improved"] == improved
        for k in ("previous", "hold"):
            diff = main["local_minus"][k]["mae"]
            assert diff["improved"] + diff["worse"] + diff["ties"] == people
            assert diff["interval"][0] <= diff["difference"] <= diff["interval"][1] < 0
            assert diff["difference"] == pytest.approx(
                main["methods"]["local"]["mae"] - main["methods"][k]["mae"]
            )
        assert main["methods"]["shared"]["mae"] > main["methods"]["previous"]["mae"]
    flow = results["stanford"]["flow"]
    assert flow["raw"] == flow["unusable"] + flow["timestamps"]
    assert (
        flow["issues"]
        + sum(
            flow[k]
            for k in (
                "missing_quarters",
                "few_quarter_windows",
                "missing_five",
                "few_five_windows",
                "missing_input",
                "missing_target",
            )
        )
        == flow["candidates"]
    )


def test_browser_history_slopes_predictions_bands_and_file_clock_match_python():
    import subprocess
    from pathlib import Path

    from tools.evidence import cgm_resolution_assets as assets

    assert assets.render() == assets.DEST.read_text()
    samples = json.loads(
        subprocess.check_output(
            ["node", Path(__file__).with_name("world_cgm_resolution.cjs")], timeout=30
        )
    )
    params = transfer.frozen()
    days = np.asarray([s["legacy"] + s["seq"] for s in samples], dtype=float)
    old, profiles = m.profiles(days, params["previous"], params["shared"])
    for key, values in profiles.items():
        np.testing.assert_allclose(
            values, [s["profile"]["slopes"][key] for s in samples], atol=2e-11, rtol=0
        )
    np.testing.assert_allclose(
        old.spread, [s["profile"]["spread"] for s in samples], atol=2e-11, rtol=0
    )
    seq = np.array([s["inputs"] for s in samples])
    x = np.lib.stride_tricks.sliding_window_view(seq, 7, axis=1)[:, :10].reshape(-1, 7)
    ix = np.repeat(np.arange(len(days)), 10)
    predictions, spread = m.predict(
        m.Inputs(days, ix, x), params["previous"], params["shared"]
    )
    rows = [r for sample in samples for r in sample["rows"]]
    for i, key in enumerate(m.METHODS):
        np.testing.assert_allclose(
            [r["values"][key]["center"] for r in rows],
            predictions[key],
            rtol=0,
            atol=2e-9,
        )
        np.testing.assert_allclose(
            [r["values"][key]["half"] for r in rows],
            spread * params["factor"][i],
            rtol=0,
            atol=2e-9,
        )


def test_bilingual_five_minute_report_uses_the_frozen_study_only():
    from tools.evidence import cgm_resolution_paper as report

    html = report.render()
    assert html == report.PAGE.read_text()
    assert "<script" not in html and "default-src 'none'" in html
    assert "?lang=auto#world/calibration/meals/five" in html
    assert all(s in html for s in (m.PLAN, report.assets.LOCK, report.RESULT))
    assert all(
        s in html
        for s in (
            "10.13026/hv8f-3w60",
            "10.1371/journal.pbio.2005143.s010",
            "10.13026/aw6y-fc44",
            "−0.122",
            "−0.807",
            "53 / 57",
            "14 / 14",
            "23,480",
            "1,310",
            "95.5%",
            "91.2%",
            "5분 간격 기록",
            "Five-minute fit",
            "임상 검증",
            "no guarantee",
        )
    )
    assert set(report.LABELS) == set(m.METHODS) - {"local"}
    for key in report.LABELS:
        assert f'for="{key}"' in html and f'id="{key}"' in html
        assert html.count(f'class="result r-{key}"') == 1
    assert html.count("<polyline ") == 4
    assert html.count("<article ") == 2
