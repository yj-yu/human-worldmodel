"""No participant data. Exercise the same training, checks and clocks on made-up grids."""

import json
from pathlib import Path

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import humet_study as study

d, m, s = study.data, study.model, study.score


def synthetic(seed=913):
    rng = np.random.default_rng(seed)
    return m.CENTER + rng.uniform(-1, 1, (d.COUNT, 56, 3)) * [36, 9, 8]


def records():
    rows = [
        (f"s_{i:02d}_t_{j:02d}", f"{i:02d}", f"{j:02d}", 100 * i + j, j, i)
        for i in range(1, 16)
        for j in range(1, 57)
    ]
    rows.append(("s_04_t_71", "04", "11.5", np.nan, np.nan, np.nan))
    return rows


def test_codes_clock_and_omitted_plasma():
    rows = records()
    a = d.assemble(reversed(rows))
    assert a[5, 18].tolist() == [619, 19, 6]
    times = dict.fromkeys(range(1, 57), (1, 8))
    for day, (points, _) in study.check.DAYS.items():
        for hour, point in points.items():
            times[point] = day, hour
    d.verify_times(times)
    times[25] = 3, 9.5
    with pytest.raises(ValueError, match="Clock"):
        d.verify_times(times)
    for bad in (
        rows[1:],
        rows + rows[:1],
        [("s_01_t_02", *rows[0][1:]), *rows[1:]],
        rows[:-1] + [(*rows[-1][:3], 1, 2, 3)],
    ):
        with pytest.raises(ValueError):
            d.assemble(bad)


@pytest.mark.parametrize("bad", [np.nan, np.inf, -1])
def test_reject_invalid_blood_samples(bad):
    rows = records()
    rows[1] = (*rows[1][:-1], bad)
    with pytest.raises(ValueError, match="Invalid"):
        d.assemble(rows)


def test_input_hash_checked_before_decoding(tmp_path):
    (tmp_path / "sample.rds").write_bytes(b"synthetic broken copy")
    with pytest.raises(ValueError, match="hash"):
        d.read_file(tmp_path, "sample")


def test_history_excludes_outcomes_and_dense_intermediate_assays():
    a = synthetic()
    level, memory = m.observe(a[:, :29], "B")
    np.testing.assert_array_equal(level, a[:, 28])
    np.testing.assert_allclose(memory, ((a[:, 20] + a[:, 26]) / 2 - a[:, 28]) / m.SCALE)
    changed = a.copy()
    changed[:, [21, 22, 23, 25, 27, 29, 30, 31, 32, 33]] = 1e5
    np.testing.assert_array_equal(m.observe(changed, "B")[1], memory)
    assert not m.observe(a, "lipid")[1].any()
    assert m.training(a, "A")[0].shape == (15, 4, 17)
    a_trace = m.trace(d.EPISODES["A"])
    b_trace = m.trace(d.EPISODES["B"])
    np.testing.assert_allclose(a_trace[:2], [1 + 0.2**4, 1 + 0.7**4])
    np.testing.assert_allclose(b_trace[:4], [1, 1, 0.2**4, 0.7**4])
    np.testing.assert_allclose(a_trace[:2], b_trace.reshape(5, 2).sum(0))


def test_zero_floor_and_autoregressive_feedback():
    w = np.zeros((17, 3))
    w[0, 0] = -6  # -30 mg/dL at the first step
    w[1, 0] = -1
    start = m.CENTER[None]
    values, raw = m.predict(w, start, np.zeros_like(start), d.EPISODES["A"])
    np.testing.assert_allclose(raw[0, :2, 0], [-30, 60])
    np.testing.assert_allclose(values[0, :, 0], [0, 60, 0, 60])


def test_hold_out_entire_person_and_all_copies():
    a = synthetic()
    w = m.held_out(np.array([3.0, 0.0, 1.0]))
    np.testing.assert_array_equal(
        w, [[0.0, 0.0, 1.0], [3.0, 0.0, 1.0], [3.0, 0.0, 0.0]]
    )
    stats = m.statistics(a)
    assert np.all(stats.xx[:, 0, 0] == 20)
    for invalid in [np.ones(1), np.zeros(15), np.full(15, -1)]:
        with pytest.raises(ValueError):
            stats.weighted(invalid)
    p, weights = m.validate(a)
    b = a.copy()
    b[7] = 1
    _, changed = m.validate(b)
    for key in weights:
        np.testing.assert_array_equal(weights[key][7], changed[key][7])
    assert np.all(weights["refit"][:, -3:, :] == 0)
    np.testing.assert_allclose(p["A"]["pooled"], p["B"]["pooled"])


def test_transfer_removes_afternoon_overlap_and_ineligible_references():
    a = synthetic()
    b = a.copy()
    b[:, 29:39] = 8888
    for grid in (a, b):
        assert (m.statistics(grid, ("B", "cycling")).xx[:, 0, 0] == 14).all()
    paths, w = m.validate(a, ("B", "cycling"), ("B",))
    paths2, w2 = m.validate(b, ("B", "cycling"), ("B",))
    assert "mean" not in paths["B"] and "pooled" not in paths["B"]
    for k in w:
        np.testing.assert_array_equal(w[k], w2[k])
    for k in paths["B"]:
        np.testing.assert_array_equal(paths["B"][k], paths2["B"][k])
    assert (m.statistics(a, ("A",)).xx[:, 0, 0] == 16).all()


def test_independent_calendar_least_squares_and_refits():
    a = synthetic()
    verified = study.check.audit(a)
    assert verified["forecasts"] == 3780 and verified["hidden_visit_checks"] == 180
    paths, _ = m.validate(a)
    simple = s.sensitivity(a, paths, repeats=36)
    assert simple["difference"] == pytest.approx(verified["independent_difference"])
    assert simple["omitted"] == 0
    drop = []
    for i in range(15):
        subset = np.delete(a, i, axis=0)
        p, _ = m.validate(subset)
        y = s.main_errors(subset, p)
        drop.append((y["memory"] - y["refit"]).mean())
    np.testing.assert_allclose(simple["drop_one_range"], [min(drop), max(drop)])


def test_report_invariants_and_population_retraining():
    r = json.loads(study.OUTPUT.read_text())
    assert r["protocol"] == study.PROTOCOL and r["files"] == d.FILES
    assert r["plasma_times"] == 15 * 56 and r["pairs_per_person"] == 20
    assert r["primary"]["repeats"] == 10000 and r["primary"]["n"] == 15
    assert r["primary"]["difference"] == r["audit"]["independent_difference"]
    f = r["held_person"]
    assert f["level"]["mae"] == f["change"]["mae"]
    assert f["level"]["mae"]["memory"][0] - f["level"]["mae"]["refit"][
        0
    ] == pytest.approx(r["primary"]["difference"])
    for k in f["level"]["predicted"]:
        np.testing.assert_allclose(
            np.array(f["episodes"]["B"]["predicted"][k])
            - f["episodes"]["A"]["predicted"][k],
            f["level"]["predicted"][k],
            atol=2e-8,
        )
    fit = r["all_person_demo_only"]
    stats = m.Sums(np.array(fit["xx"]), np.array(fit["xy"]))
    assert stats.xx.shape == (17, 17) and stats.xx[0, 0] == 300
    assert np.linalg.matrix_rank(stats.xx) == 17
    for k, expected in fit["fits"].items():
        np.testing.assert_allclose(m.fit(stats, k == "memory"), expected, atol=2e-7)
    assert "s_01_t_" not in study.OUTPUT.read_text()
    assert set(r["held_sequence"]["B"]["excluded"]) == {"B", "cycling"}
    assert Path(study.OUTPUT).with_name("HUMET_PROTOCOL.md").is_file()


def test_figure_tracks_the_held_person_results():
    from tools.evidence import humet_figure as report

    svg = report.render()
    assert report.FILE.read_text() == svg
    assert "15.23" in svg and "14.05" in svg and "+12.13" in svg
    assert "s_01_t_" not in svg
