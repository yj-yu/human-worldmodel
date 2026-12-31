"""Synthetic triplets and clocks. No source recordings in the checkout."""

import io
import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import effort_archive as cache
from tools.evidence import stairs_cadence as cadence
from tools.evidence import stairs_motion as m
from tools.evidence import stairs_verify as independent


def population():
    rng = np.random.default_rng(120)
    return rng.normal(size=(10, 2, 4, 3, 150))


def test_source_contract_checks_every_joint_on_the_same_stride():
    g = {
        f"jointAngles/{name}Angles": np.arange(4 * 3 * 150, dtype=float).reshape(
            4, 3, 150
        )
        for name in m.JOINTS
    }
    g["events/StrideDetails"] = np.array(
        [[0, 5, 5, 1], [12, 18, 6, 1], [2, 9, 7, 2], [3, 8, 5, 2]]
    ).T
    g["jointAngles/KneeAngles"][1, 0, 37] = np.nan
    g["jointAngles/HipAngles"][0, 1, 23] = np.nan
    g["jointAngles/AnkleAngles"][3, 0, 5] = np.inf
    mask, x, meta = m.steps(g)
    assert mask.tolist() == [True, False, True, False]
    assert x.shape == (2, 3, 150)
    assert meta[:, 2].tolist() == [5, 7]
    n, median = independent.triplet(g)
    assert n == 2 and np.array_equal(median, np.median(x, axis=0))
    g["events/StrideDetails"][2, 0] = 4
    with pytest.raises(ValueError):
        m.steps(g)


def test_endpoint_interpolation_and_phase_convention():
    a = np.arange(150 * 6, dtype=float).reshape(2, 3, 150)
    expected = np.array([1, 0, 149])
    b = m.reversed_at(a, expected)
    for row in range(2):
        for i, k in enumerate(expected):
            assert b[row, i].tolist() == independent.rolled(a[row, i], int(k))
    assert m.offsets(a, b).tolist() == expected.tolist()
    assert m.offsets(a, b, False).tolist() == [expected.tolist()] * 2
    assert (m.offsets(a * 0, b * 0) == 0).all()
    pred, shift = m.predict(np.tile(np.array([a, b])[None], (4, 1, 1, 1, 1)))
    assert np.array_equal(shift, expected)
    assert np.allclose(pred["aligned"], pred["separate"])
    assert np.allclose(pred["separate"][0], b[0] + (23 / 65) * (b[1] - b[0]))
    assert np.allclose(pred["separate"][1], b[0] + (49 / 65) * (b[1] - b[0]))
    assert np.array_equal(pred["nearest"], b)


def test_person_and_both_middle_heights_are_excluded_before_alignment():
    x = population()
    y, before, k = m.fold(x, 5)
    revised = x.copy()
    revised[5] = 1e6
    revised[:, :, 1:3] *= -1
    z, after, other = m.fold(revised, 5)
    assert not np.array_equal(y, z)
    assert np.array_equal(k, other)
    for name in before:
        if name != "oracle":
            assert np.array_equal(before[name], after[name])
    assert not np.array_equal(before["oracle"], after["oracle"])
    with pytest.raises(ValueError):
        m.predict(x)
    with pytest.raises(ValueError):
        m.fold(x, -1)


def test_report_is_participant_paired_and_accounts_for_every_segment():
    report = json.loads(m.RESULT.read_text())
    assert report["plan"] == m.PLAN
    assert report["sha256"] == m.DIGEST
    count = np.array(report["strides"])
    assert count.shape == (2, 4, 5) and count.min() >= 10
    assert count.sum() == report["n"] == 1902
    assert count[:, :, 3].sum() == report["analysisStrides"] == 351
    assert count[1, 1:3, 3].sum() == report["testStrides"] == 101
    for row in report["joints"].values():
        scores = row["mae"]
        for values in scores.values():
            assert values["mae"] == pytest.approx(np.mean(values["byRiser"]), abs=1e-6)
        assert scores["oracle"]["mae"] <= scores["aligned"]["mae"]
        result = row["separateMinusAligned"]
        assert result["delta"] == pytest.approx(
            scores["separate"]["mae"] - scores["aligned"]["mae"], abs=1.1e-6
        )
        assert result["improved"] == 9
        assert result["interval"][0] < result["delta"] < result["interval"][1] < 0
    assert report["joints"]["Knee"]["mae"]["separate"]["mae"] == 6.005204


def axes():
    t = np.arange(360 * 128 + 2) / (128.005)
    x = np.zeros((14, len(t)))
    x[0] = t
    x[1] = 19
    x[8] = 10 + np.sin(np.pi * t)
    x[11] = 10 - np.sin(np.pi * t)
    return x


def test_difference_detects_one_leg_period_without_future_or_other_devices():
    x = axes()
    measured, n, diagnostics = cadence.cadence(x, 19)
    assert n == 2 and len(diagnostics) == 4
    assert measured == pytest.approx(60, abs=0.12)
    assert min(a[2] for a in diagnostics) > 0.99
    x[2:8] = np.nan
    x[8:, x[0] > 330] = np.nan
    assert cadence.cadence(x, 19)[0] == measured
    assert cadence.window(x, 20, 60) is None
    x[8, 80 * 128] = np.nan
    assert np.isnan(cadence.cadence(x, 19)[0])
    x = axes()
    x[1, 100 * 128] = 18
    assert cadence.window(x, 19, 60) is None
    x = axes()
    x[0, 100 * 128 :] += 0.02
    assert cadence.window(x, 19, 60) is None
    x = axes()
    x[8:] = 0
    assert np.isnan(cadence.cadence(x, 19)[0])


def test_rotation_is_lost_in_magnitude_and_preserved_by_axis_power():
    t = np.arange(120 * 128) / 128
    x = np.array([np.cos(np.pi * t), np.sin(np.pi * t), np.zeros_like(t)])
    assert np.allclose(np.linalg.norm(x, axis=0), 1)
    assert cadence.axis_peak(x) == pytest.approx(60)
    assert np.isnan(cadence.axis_peak(x * 0))


def test_workload_key_stays_unresolved_after_the_secondary_analysis():
    data = json.loads(cadence.RESULT.read_text())
    assert data["plan"] == m.PLAN
    assert data["source"] == cache.DOI
    assert data["windows"] == 54 and data["usableByCode"] == [6, 7, 8]
    assert data["complete"] == 3 and data["strictlyIncreasing"] == 2
    assert "cadenceQuartiles" not in data
    assert not data["supportsOrder"]
    assert data["exploratory"]["agreeBothAnkles"] == 54
    assert data["exploratory"]["completeConsistent"] == 7
    assert data["exploratory"]["increasingInFullSample"] == 9
    rows = [[(v, 2, []) for v in (36, 45, 54)] for _ in range(9)]
    assert cadence.summarize(rows)["supportsOrder"]
    rows[0][0] = rows[1][0] = (45, 2, [])
    assert not cadence.summarize(rows)["supportsOrder"]
    with pytest.raises(ValueError):
        cadence.summarize(rows[1:])


def test_numeric_cache_respects_source_boundaries_and_fails_closed(tmp_path):
    assert len(set(cache.FILES)) == 10
    assert sum(n for _, n, _ in cache.FILES) == 8590850306
    with pytest.raises(ValueError):
        cache.slot(m.ROOT, 1)
    with pytest.raises(ValueError):
        cache.slot(tmp_path, 0)
    with pytest.raises(ValueError):
        cache.checked(io.BytesIO(b"invalid"), 1)
    dest, stamp = cache.slot(tmp_path, 1)
    stamp.write_text("stale")
    with pytest.raises(ValueError):
        cache.open_cache(tmp_path, 1)
    dest.symlink_to(m.ROOT / "README.md")
    with pytest.raises(ValueError):
        cache.slot(tmp_path, 1)


def test_envelopes_reset_on_missing_segments_and_only_use_observed_samples():
    pytest.importorskip("scipy")
    t = np.arange(2000) / 1000
    a = np.zeros((18, len(t)))
    a[0] = t
    a[1] = 20
    a[2:] = np.sin(2 * np.pi * 71 * t)
    a[3, 300:444] = np.nan
    stable = cache.prepare_emg(a)
    a[2:, 1000:] *= 3
    b = cache.prepare_emg(a)
    assert stable.shape == (18, 100)
    assert np.array_equal(b[:, :50], stable[:, :50], equal_nan=True)
    assert np.isnan(b[3, 15:23]).all()
    assert np.array_equal(b[0], t[19::20])
    assert b[2, -1] > 2.5 * stable[2, -1] > 0


def test_browser_stair_geometry_with_both_shoes_and_two_leg_lengths():
    import subprocess
    from pathlib import Path

    subprocess.run(
        ["node", Path(__file__).with_name("world_stairs.cjs")], check=True, timeout=120
    )


def test_footfall_clock_and_reference_pool_preserve_source_coverage():
    from tools.evidence import stairs_pool as pool

    a = pool.timing(np.full(6, 1.2))
    assert a == pytest.approx([0.6] * 6)
    scores = json.loads(m.RESULT.read_text())
    paths = json.loads((m.HERE / "stairs_paths.json").read_text())
    assert paths["sha256"] == m.DIGEST
    assert paths["stages"] == [*m.MODES, "a1"]
    assert np.array_equal(np.array(paths["strides"])[:, :, :5], scores["strides"])
    assert min(np.ravel(paths["people"])) == 9
    assert sum(np.array(paths["strides"])[:, :, 5].ravel()) == 309
    for stride in np.array(paths["strideSeconds"]).reshape(-1, 6):
        intervals = pool.timing(stride)
        assert min(intervals) > 0.4
        assert max(abs(intervals[:-1] + intervals[1:] - stride[:5])) < 0.05
    assert len(paths["fits"]) == 16
    for r in paths["fits"]:
        assert r["knots"] == (80 if r["loop"] else 201)
        assert r["maxSupportMissMm"] < 0.15
        assert r["proxyAngleErrorDeg"][1] < 2
        assert r["kneeMaxDeg"] < 8
        assert r["minMm"] > -0.05
    assert min(r["priorMinMm"] for r in paths["fits"]) < -50


def test_single_stride_landing_and_missing_markers_fail_closed():
    from tools.evidence import stairs_pool as pool

    g = {
        f"jointAngles/{name}Angles": np.zeros((3, 150))
        for name in (*m.JOINTS, "Pelvis", "FootProgress")
    }
    g["events/StrideDetails"] = np.array([[1, 120, 119, 2]]).T
    pts = np.ones((4, 150))
    pts[1] = np.linspace(0, 1, 150)
    g["markers/ANK"] = g["markers/TOE"] = pts
    angles, path, z, duration, count = pool.segment(g, -1)
    assert count == 1 and duration == 1.19
    assert angles.shape == (5, 150) and path.shape == (3, 150)
    assert path[1, -1] - path[1, 0] == pytest.approx(-1000)
    assert path[1, 0] == pytest.approx(-z)
    pts[3, 45] = 0
    with pytest.raises(ValueError, match="Visibility"):
        pool.segment(g, 1)


def test_solid_stairs_cover_both_landings_and_defend_corners():
    from tools.evidence import stairs_sole as sole

    p = np.array([[[10, -30]], [[100, 5]], [[102, 5]], [[399, 1000]]])
    distance, _ = sole.closest(p, sole.edges(1, 100, 300, False), 1)
    assert distance.tolist() == [10, 0, 2, -1]
    p[:, :, 1] = 900 - p[:, :, 1]
    p[:, :, 0] -= 400
    distance, _ = sole.closest(p, sole.edges(-1, 100, 300, False), -1)
    assert distance.tolist() == [10, 0, 2, -1]


def test_periodic_fit_preserves_a_linear_advance_without_an_endpoint_snap():
    pytest.importorskip("scipy")
    from tools.evidence import stairs_fit as fit

    line = np.arange(16.0)
    assert np.all(fit.difference(16, False) @ line == 0)
    assert np.all(fit.difference(16, True) @ np.ones(16) == 0)
    assert (fit.difference(16, True) @ line).tolist() == [16] + 14 * [0] + [-16]


def test_stair_kneecap_candidate_has_to_improve_in_magnitude_and_count(tmp_path):
    from tools.evidence import patella as p

    scores = json.loads(p.REPORT.read_text())
    assert scores["sha256"] == p.SHA
    assert scores["plan"] == p.PLAN
    assert json.loads(p.encode(p.score(scores["signedMean"]))) == scores
    assert scores["improved"] == 0
    assert scores["difference"] == pytest.approx(12.107367)
    assert not scores["preferCT"]
    for method in scores["methods"].values():
        err = np.abs(np.array(method["prediction"]) - scores["change"])
        assert method["primary"] == pytest.approx(np.mean(err[1:4]), abs=1e-6)
        assert method["at120"] == pytest.approx(err[-1])
    # Sign convention, offset and extrapolation must not choose the candidate.
    fixed = [18 - 0.65 * a for a in p.ANGLES]
    fixed[-1] = 1e4
    assert p.score(fixed)["preferCT"]
    tied = [0, p.blend(30), p.blend(60), 90 * 0.65, 0]
    single = p.score(tied)
    assert single["difference"] < 0 and single["improved"] == 1
    assert not single["preferCT"]
    with pytest.raises(ValueError):
        p.score([0, 22, 66, np.inf, 0])
    tmp = tmp_path / "wrong.xlsx"
    tmp.write_bytes(b"")
    with pytest.raises(ValueError, match="Unexpected workbook"):
        p.load(tmp)


def test_knee_surface_report_is_bilateral_and_uses_all_knots():
    from tools.evidence import stairs_bones as b

    paths = json.loads((m.HERE / "stairs_paths.json").read_text())
    count = sum(x["knots"] for x in paths["fits"])
    data = json.loads(b.REPORT.read_text())
    assert data["pairs"] == [[b.NAMES[i], b.NAMES[j]] for i, j in b.PAIRS]
    for side in b.IDS:
        limb = data[side]
        assert limb["poses"] == count == 2248
        assert limb["intersections"] == [0, 0, 0, 0]
        assert limb["triangles"]["patella"] > 4800
        gaps = np.asarray(limb["sampleFlexDegAndGapsMm"])
        assert gaps.shape == (7, 5)
        assert np.all(gaps[:, 1:] > 0)
        assert np.allclose(gaps[1:-1, 0], np.arange(15, 90, 15), atol=0.05)


def test_relative_matrices_cancel_a_global_quarter_turn_and_translation():
    from tools.evidence import stairs_bones as b

    frame = [[0, 1, 0], [-1, 0, 0], [0, 0, 1]]
    still = [*frame, [1, 2, 3]]
    other = [*frame, [1, 2.003, 3]]
    _, rot, delta = b.motions([[0, still, other, still]])
    assert np.allclose(rot, np.eye(3))
    assert np.allclose(delta[0, 1], [3, 0, 0])
    with pytest.raises(ValueError):
        b.motions([[0, still, np.zeros((4, 3)), still]])


def test_rendered_stairs_and_native_knee_use_the_same_joints():
    import subprocess
    from pathlib import Path

    subprocess.run(
        ["node", Path(__file__).with_name("world_stairs_stage.cjs")],
        check=True,
        timeout=140,
    )


def test_stair_cost_prompt_live_clock_and_ordinary_day_pose():
    import subprocess
    from pathlib import Path

    subprocess.run(
        ["node", Path(__file__).with_name("world_stairs_day.cjs")],
        check=True,
        timeout=120,
    )


def test_descent_report_preserves_means_of_errors_at_all_150_samples():
    from tools.evidence import stairs_traces as traces

    source = population()
    folds = [m.fold(source, i) for i in range(10)]
    rows = traces.aggregate(source)
    assert len(rows) == 6
    for i, mm in enumerate((120, 146)):
        for j, joint in enumerate(m.JOINTS):
            row = rows[3 * i + j]
            assert row["joint"] == joint and row["rise"] == mm
            y = np.stack([target[i, j] for target, _, _ in folds])
            np.testing.assert_allclose(row["observed"], np.mean(y, axis=0))
            for key in ("aligned", "nearest", "separate"):
                pred = np.stack([f[key][i, j] for _, f, _ in folds])
                np.testing.assert_allclose(row[key], pred.mean(axis=0))
                np.testing.assert_allclose(
                    row[key + "MAE"], np.mean(np.abs(y - pred), axis=0)
                )
                assert not np.allclose(
                    row[key + "MAE"], np.abs(y.mean(axis=0) - pred.mean(axis=0))
                )
    with pytest.raises(ValueError):
        traces.aggregate(source[:-1])


def test_stair_report_matches_all_scores_and_names_the_original_plans():
    from tools.evidence import stairs_paper as paper

    doc = paper.render()
    assert doc == paper.PAGE.read_text(encoding="utf-8")
    assert "default-src 'none'" in doc and "<script" not in doc
    assert doc.count('<figure class="panel ') == 12
    assert doc.count('<figure class="comparison ') == 4
    assert doc.count('role="img"') == 16
    assert doc.count("<polyline ") == 60
    report = paper.get("stairs_motion")
    curves = paper.get("stairs_traces")
    assert {(r["rise"], r["joint"]) for r in curves} == {
        (mm, key) for mm in (120, 146) for key in m.JOINTS
    }
    for row in curves:
        data = report["joints"][row["joint"]]["mae"]
        for key in ("aligned", "separate", "nearest"):
            err = np.asarray(row[key + "MAE"])
            assert err.shape == (150,) and np.all(err >= 0)
            assert np.all(
                np.abs(np.subtract(row[key], row["observed"])) <= err + 0.00002
            )
            expected = data[key]["byRiser"][int(row["rise"] == 146)]
            assert err.mean() == pytest.approx(expected, abs=0.000006)
    for stub in ("stairs_motion", "patella", "meal_stairs"):
        assert "/commit/" + paper.get(stub)["plan"] in doc
    for value in (
        "1,902",
        "6.01",
        "8.44",
        "20.05",
        "7.94",
        "8.70",
        "−18.4",
        "+42.70",
        "−10.17",
        "#world/stairs/meal",
    ):
        assert value in doc
    assert 'href="stairs.html"' in paper.PAGE.with_name("index.html").read_text(
        encoding="utf-8"
    )
