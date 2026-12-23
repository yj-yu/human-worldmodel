"""Light-history comparisons only use adjacent exposure of the same observer."""

import json

import numpy as np
import pytest

from tools.evidence import pupil as p


def image(index, *, who="a", phase="Field", lux=10, edi=6, size=5, conf=0.8):
    return [who, phase, str(index), 40, lux, edi, size, conf]


def test_adjacent_exposures_do_not_require_an_earlier_pupil():
    rows = [image(i) for i in range(25)]
    rows[0] = image(0, lux=77, size="NA", conf=0.1)
    rows[3] = image(3, phase="Lab")
    rows[6] = image(6, who="b")
    rows[9] = image(9, lux=0)
    rows[12] = image(12, edi="NA")
    rows[14] = image(14, size=9.1)
    rows[17] = image(17, conf=0.591)
    rows[20] = image(20, size=1, conf=0.6)
    # Excluded pupils at 0,14,17 still supply a preceding exposure.
    blocks, summary = p.extract(rows[::-1], ["a"], "Field")
    assert summary["records"] == 23
    assert summary["missing_exposure"] == 2
    assert summary["missing_or_low_quality_pupil"] == 3
    assert summary["no_valid_previous_light"] == 4
    assert summary["rows"] == 14
    assert blocks[0][0, 4] == 77
    assert np.isnan(blocks[0][:, 6:]).all()
    with pytest.raises(ValueError, match="Duplicate"):
        p.extract([*rows, rows[0]], ["a"], "Field")
    assert not p.extract([*rows[:8], *rows[10:12]], ["a"], "Field")[0]
    subset, _ = p.extract([image(i) for i in range(12)], ["a"], "Field", triplets=True)
    assert len(subset[0]) == 10
    assert np.isfinite(subset[0]).all()


def test_split_and_future_control_are_separate():
    names = [f"x{i}" for i in range(83)]
    develop, test = p.partition(names)
    assert len(develop) == 55 and len(test) == 28
    assert not (set(develop) & set(test))
    assert (develop, test) == p.partition(names[::-1] + names)
    images = [
        image(i, who=k, lux=(i + 1) ** 2, size=6 - i * 0.2)
        for i in range(24)
        for k in names[:3]
    ]
    blocks, _ = p.extract(images, names[:3], "Field", triplets=True)
    v = blocks[0].copy()
    v[:, 0] = np.nan
    v[:, 6:] *= 20
    for kind in ["history", "static", "photopic"]:
        np.testing.assert_array_equal(p.design(blocks[0], kind), p.design(v, kind))
    assert not np.array_equal(p.design(blocks[0], "future"), p.design(v, "future"))
    assert p.design(v, "static").shape[1] == 24
    assert p.design(v, "history").shape[1] == 28
    assert p.design(v, "photopic").shape[1] == 13
    v[:, 4:6] = v[:, 2:4] * [10, 0.1]
    np.testing.assert_allclose(p.design(v, "history")[0, -4:], [1, 0, 0, 1], atol=1e-10)


def test_weight_one_per_person_and_unpenalized_mean():
    a = np.tile([[5, 42, 10, 8, 10, 8, 10, 8]], (12, 1)).astype(float)
    b = np.tile([[3, 42, 10, 8, 10, 8, 10, 8]], (51, 1)).astype(float)
    for kind in ["static", "history", "photopic"]:
        beta = p.fit([a, b], kind)
        np.testing.assert_allclose(beta, [4] + [0] * (len(beta) - 1), atol=1e-8)
    b[:, 1] = 63
    b[:, 2] = np.linspace(1, 500, 51)
    for kind in ["history", "static"]:
        x = p.design(np.vstack([a, b]), kind)
        w = np.sqrt(np.r_[np.full(len(a), 1 / len(a)), np.full(len(b), 1 / len(b))])
        root = np.sqrt(p.PENALTY) * np.eye(x.shape[1])[1:]
        z = np.vstack([w[:, None] * x, root])
        y = np.r_[np.vstack([a, b])[:, 0] * w, np.zeros(len(root))]
        expected = np.linalg.lstsq(z, y, rcond=None)[0]
        np.testing.assert_allclose(p.fit([a, b], kind), expected, atol=1e-9)


def test_paired_units_and_uniform_source():
    delta = np.array([-1, -1, -1, -1, -1.0])
    assert p.paired(delta) == {"mean": -1, "interval": [-1, -1], "improved": 5, "n": 5}
    assert "interval" not in p.paired(delta[:2])
    # Set (L area/846)^.41 to one in Eq 10 and cancel the age term.
    assert p.watson(846 / 3600, 28.58) == pytest.approx(7.75 - 5.75 / 3)
    assert np.all(np.diff(p.watson(np.geomspace(1, 5000), 44)) < 0)
    assert p.watson(150, 70) < p.watson(150, 30)
    data = json.loads(p.FIT.read_text())
    assert data["source_sha256"] == p.DIGEST
    assert data["development"]["people"] == 55
    assert data["development"]["rows"] == 6434
    assert "future" not in data["coefficients"]
    assert len(data["diagnostics"]["future"]) == 28


def test_only_missing_previous_pupils_are_masked_in_sensitivity_analysis():
    from tools.evidence import pupil_transfer as t

    rows = [image(i) for i in range(20)]
    rows[0] = image(0, size="NA")
    rows[3] = image(3, conf=0.59)
    rows[7] = image(7, phase="Lab")
    rows[11] = image(11, who="b")
    both, _ = p.extract(t.require_previous(rows), ["a"], "Field")
    assert len(both[0]) == 12
    regular, _ = p.extract(rows, ["a"], "Field")
    assert len(regular[0]) == 14
    groups = [regular[0], regular[0][:10].copy()]
    groups[1][:, 0] = np.arange(10) * 0.12 + 2
    groups[1][:, 2] = [40, 2, 12, 5, 2, 70, 80, 15, 2, 10]
    data = {k: v for k, v in enumerate(groups)}
    coefs = {}
    for kind in ["static", "history", "photopic"]:
        cache = t.prepare(data, {}, kind)[0]
        exact = p.fit(groups, kind)
        np.testing.assert_allclose(t.coefficients(cache, list(data)), exact, atol=1e-9)
        coefs[kind] = exact
    part = t.contribution(groups, coefs)
    assert part["brighter"]["rows"] == 3
    assert part["darker"]["rows"] == 4
    assert sum(s["rows"] for s in part.values()) == 24
    base = p.describe(groups, coefs)
    np.testing.assert_allclose(
        sum(s["delta_mse_contribution"]["mean"] for s in part.values()),
        base["delta_mse"]["history"]["mean"],
    )
    np.testing.assert_allclose(
        sum(s["delta_mae_contribution"] for s in part.values()),
        base["history"]["mae"] - base["static"]["mae"],
    )


def test_monotone_graphics_diagnostic_never_exceeds_endpoints():
    from tools.evidence import pupil_curve as c

    np.testing.assert_allclose(c.monotone([5, 4, 3, 8, 2, 1]), [5, 5, 5, 5, 2, 1])
    obs = np.tile([[4, 40, 200, 180, 200, 180]], (18, 1)).astype(float)
    obs[:, 2] = np.geomspace(1, 50000, len(obs))
    obs[:, 4] = obs[::-1, 2]
    obs[:, 1] = [18, 87] * 9
    obs[:, 0] = 6.5 - np.log10(obs[:, 2]) + np.sin(np.arange(len(obs)))
    model = c.fit([obs])
    levels = np.ravel(model["mm"])
    for age in [0, 18, 30, 55, 70, 87, 120]:
        mesh = c.basis(obs[:, 2], np.full(len(obs), age))
        np.testing.assert_allclose(mesh.sum(axis=1), 1)
        assert np.all(np.diff(mesh @ levels) <= 1e-12)
    a, b = c.project(obs, model)
    assert np.all((a >= 1) & (a <= 9) & (b >= 1) & (b <= 9))
    assert 0 <= model["dimming"] <= 1 and 0 <= model["brightening"] <= 1


def test_timing_intersections_keep_phase_clock_and_targets_separate(tmp_path):
    from tools.evidence import pupil_alignment as t

    fixture = tmp_path / "tiny.csv"
    fixture.write_text(
        "id,sample_nr,Original file,Frame #\n"
        "a,0,20010101235940.csv,1\n"
        "a,1,20010101235950.csv,51\n"
        "a,2,20010102000010.csv,101\n"
        "b,0,20010103235940.csv,1\n"
    )
    assert t.gaps(fixture) == (
        {("a", 2)},
        {"seconds": {10: 1, 20: 1}, "frame_steps": {50: 2}},
    )
    rows = [image(i, lux=i + 1) for i in range(30)]
    rows[2] = image(2, phase="Lab")
    rows[16] = image(16, lux=17, size=10)
    eyes = t.aligned(rows, ["a"], "Field", {("a", 8)}, 2)
    # Last sample before the gap and first after it can be window boundaries.
    loc = [5, 10, 11, 12, 13, 14, 15, *range(17, 28)]
    np.testing.assert_array_equal(eyes[0][:, 2, 2], 1 + np.array(loc))
    np.testing.assert_array_equal(eyes[0][:, 0, 2], np.array(loc) - 1)
    np.testing.assert_array_equal(eyes[0][:, 4, 2], np.array(loc) + 3)


def test_window_history_never_wraps_or_bridges_an_unknown_phase():
    from tools.evidence import pupil_alignment as a
    from tools.evidence import pupil_timing as t

    rows = [image(i, lux=i + 1) for i in range(32)]
    rows[17] = image(17, phase="NA")
    rows[24] = image(24, lux=25, size="NA")
    rows[29] = image(29, lux="NA")
    blocks = a.windows(rows, ["a"], "Field", {("a", 9)}, -5, 0)
    targets = [5, 6, 7, 8, 14, 15, 16, 23, 25, 26, 27, 28]
    np.testing.assert_array_equal(
        blocks[0][:, :, 2], np.array(targets)[:, None] + np.arange(-4, 2)
    )
    np.testing.assert_array_equal(blocks[0][:, 0, 0], np.full(len(targets), 5))
    with pytest.raises(ValueError):
        a.windows(rows, ["a"], "Field", set(), 1, 3)
    with pytest.raises(ValueError):
        a.windows(rows + rows[0:1], ["a"], "Field", set(), -2, 3)
    runs = t.segments(rows, ["a"], "Field", {("a", 9)})[0]
    assert [len(x) for x in runs] == [9, 8, 14]
    _, n = t.observations(runs, range(-1, 2), False, False)
    assert n.tolist() == [26, 29, 26]


def test_lag_orientation_and_common_support_use_same_eyes():
    from tools.evidence import pupil_timing as t

    x = np.random.default_rng(43).normal(size=101)
    shifted = np.column_stack([x, np.r_[np.full(4, np.nan), x[:-4]]])
    shifts = range(-6, 7)
    for first_diff in [True, False]:
        values, n = t.observations([shifted], shifts, first_diff, True)
        assert set(n) == {89 - int(first_diff)}
        assert np.argmax(values) - 6 == -4
        assert np.max(values) == pytest.approx(1)
        stats = t.peaks([[shifted], [shifted[:6]]], 6, True, first_diff)
        assert stats["peaks"] == {"-4": 1} and stats["people"] == 1
        natural, n = t.observations([shifted], shifts, first_diff, False)
        assert n[0] < n[2] and natural[2] == pytest.approx(1)


def test_four_step_model_changes_exposure_and_keeps_outcomes_fixed():
    from tools.evidence import pupil_timing as t

    rng = np.random.default_rng(11)
    blocks = []
    for age in [23, 34, 76, 47]:
        x = 10 ** rng.uniform(0, 4, (99, 6))
        y = 6 - np.log10(x[:, 1])
        blocks.append(
            np.stack(
                [
                    np.broadcast_to(y[:, None], x.shape),
                    np.full_like(x, age),
                    x,
                    0.91 * x,
                ],
                axis=-1,
            )
        )
    result = t.paired_fit(blocks[:3], blocks[3:])
    assert result["people"] == 1 and result["rows"] == 99
    assert result["static_-4"]["mse"] < 0.01
    assert result["static_0"]["mse"] > 1
    assert result["shift_static"]["improved"] == 1
    assert result["history_-4"]["mae"] < 0.11


def test_directional_change_requires_both_diameters_at_both_endpoints():
    from tools.evidence import pupil_events as e

    seq = np.array([[0, -4], [1, -4], [1, -4], [1, -4], [1, -3], [1, -2]], dtype=float)
    # One event at t=1, only the change 4 frames later shows constriction.
    np.testing.assert_allclose(e.events([seq]), [[1, 1, 0, 1]])
    np.testing.assert_allclose(e.events([-seq]), [[-1, 1, 0, 1]])
    assert e.events([seq[:3], seq[3:]]).shape == (0, 4)
    clustered = seq.copy()
    clustered[2, 0] = 2
    missed = seq.copy()
    missed[4, 1] = np.nan
    stats = e.event_summary([[seq], [-seq], [clustered], [missed], [seq, seq]])
    assert stats["rise"]["all"] == {"people": 3, "events": 4, "candidates": 5}
    assert stats["rise"]["isolated"] == {"people": 2, "events": 3, "candidates": 4}
    assert stats["fall"]["isolated"] == {"people": 1, "events": 1, "candidates": 1}
    repeated = e.event_summary([[seq, clustered] for _ in range(5)])
    assert repeated["rise"]["all"]["events"] == 10
    assert repeated["rise"]["all"]["interval"] == [1, 1]


def test_circular_control_matches_direct_rotations_without_wrapping_lagged_pairs():
    from tools.evidence import pupil_events as e
    from tools.evidence import pupil_timing as t

    x = np.random.default_rng(27).normal(size=(47, 2))
    x[3:7, 0] = np.nan
    x[13:15, 1] = np.nan
    for seq in (x, np.diff(x, axis=0)):
        reference = e.vote_table(seq)
        for j in [0, 1, 18, 22, 32]:
            alt = seq.copy()
            alt[:, 0] = np.roll(alt[:, 0], j)
            expected, _ = t.observations([alt], range(-14, 15), False, False)
            np.testing.assert_allclose(reference[j], expected, atol=1e-10)
    original = json.loads(t.REPORT.read_text())
    other = json.loads(e.REPORT.read_text())
    assert original["original"] == other["source"] == p.DIGEST
    assert original["comparison"]["rows"] == 29663
    assert all(n == 0 for n in original["comparison"]["different"].values())
    for key in ("Field", "Lab"):
        ref = original["paired"][key]
        check = other[key]["models"]["static"]
        assert ref["shift_static"] == check["difference"]
        for lag in ("0", "-4"):
            assert check[lag]["mse"] == ref["static_" + lag]["mse"]
