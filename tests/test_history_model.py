"""The present stays fixed when we replace old glucose observations."""

from __future__ import annotations

import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import history_match as matching
from tools.evidence import history_score as study
from tools.evidence import history_train as train

d, m = train.d, train.m


def make(steps=None, days=1, people=1):
    if steps is None:
        steps = np.array([0, 288, 576, 864])
    n = len(steps)
    ids = np.repeat(np.arange(people), days * n)
    recording = np.repeat(np.arange(people * days), n)
    step = np.tile(steps, days * people)
    glucose = 95 + 5 * np.cos((np.arange(48) + 1) / 24 * np.pi)
    r = np.full((len(step), 48, 2), 70.0)
    r[:, :, 0] = glucose
    logs = np.zeros((len(step), 48, 16), np.float32)
    phase = (step[:, None] - 24 + np.arange(48)) % 288 * 2 * np.pi / 288
    logs[:, :, 0] = np.sin(phase)
    logs[:, :, 1] = np.cos(phase)
    logs[:, :, 12:16] = 1
    logs[:, 1, 2:6] = [1, 0.9, 0.1, 0.2]
    logs[:, 16, 6] = 1
    return study.protocol.Group(d.Windows(ids, logs, r), recording, step)


def test_mask_before_holding_never_moves_an_action_or_target():
    w = make().w
    w.readings[0, 18, 0] = np.nan
    original = w.readings.copy()
    for name, (glucose, pulse) in train.LENGTHS.items():
        subset = train.restrict(w, name)
        assert subset.people is w.people and subset.logs is w.logs
        assert np.array_equal(w.targets, subset.targets)
        assert np.array_equal(w.future, subset.future)
        for j, bins in enumerate((glucose, pulse)):
            first = 24 - bins
            assert np.isnan(subset.readings[:, :first, j]).all()
            np.testing.assert_equal(
                subset.readings[:, first:, j], w.readings[:, first:, j]
            )
        changed = d.Windows(w.people, w.logs, w.readings.copy())
        changed.readings[:, : 24 - glucose, 0] = 174
        changed.readings[:, : 24 - pulse, 1] = 142
        changed.readings[:, 24:] = np.nan
        np.testing.assert_equal(
            m.assemble(train.restrict(changed, name)), m.assemble(subset)
        )
    x = m.assemble(train.restrict(w, "g30p120"))
    np.testing.assert_array_equal(x[0, :19, 16], 0)
    np.testing.assert_array_equal(x[0, :19, 20], 1)
    assert x[0, 19, 18] == 1 and x[0, 19, 20] == 0
    assert x[0, 1, 2] == x[0, 16, 6] == 1
    np.testing.assert_equal(original, w.readings)
    with pytest.raises(ValueError):
        train.restrict(w, "g10p5")
    w.readings[2, 23, 0] = np.nan
    with pytest.raises(ValueError):
        train.restrict(w, train.LAST)


def test_preceding_origins_tie_recent_exclude_other_recordings():
    g = make(days=2, people=3)
    observed = matching.previous(g)
    np.testing.assert_equal(observed[:8], [-1, 0, 1, 2, -1, 4, 5, 6])
    matching.verify(g, observed)
    assert all(
        g.recording[i] == g.recording[j] for i, j in enumerate(observed) if j >= 0
    )
    # Chronologically closer but worse last-glucose match at the same clock.
    g.w.readings[2, 23, 0] += 1
    g.w.readings[1, 23, 1] += 9
    assert matching.previous(g)[3] == 0
    # Remove a point from the closest candidate.
    g.w.readings[0, 2, 0] = np.nan
    assert matching.previous(g)[3] == 2
    assert matching.previous(g, exact=True)[3] == 1
    with pytest.raises(ValueError):
        matching.matched_inputs(g.w, observed[:-1])


def test_eligibility_edges_clock_wrap_and_level_range():
    g = make([0, 12, 48, 252, 288, 324])
    # 252 bins is 21 hours, exactly three hours across midnight.
    ids = matching.previous(g)
    np.testing.assert_equal(ids, [-1, -1, -1, 0, 0, 2])
    matching.verify(g, ids)
    u = make([0, 250])
    assert matching.previous(u)[1] < 0
    v = make([0, 300])
    v.w.readings[1, 23] = [92, 80]
    assert matching.previous(v)[1] == 0
    assert matching.previous(v, exact=True)[1] < 0
    v.w.readings[0, 0, 0] = 399
    assert matching.previous(v)[1] < 0
    v.w.readings[0, 0, 0] = 398
    assert matching.previous(v)[1] == 0
    v.w.readings[1, 23, 1] = 80.01
    assert matching.previous(v)[1] < 0
    v.w.readings[1, 23] = [92.01, 70]
    assert matching.previous(v)[1] < 0


def test_replacement_fixes_last_pair_and_leaves_actual_actions_and_targets():
    g = make()
    w = g.w
    w.readings[:2, 17, 0] = [80, 101]
    w.readings[1, 23, 0] = 91
    ids = matching.previous(g)
    assert ids[1] == 0
    q, inputs, opposite = matching.matched_inputs(w, ids)
    assert opposite[0]
    real, other, constant = [inputs[k] for k in ("actual", "exchanged", "flat")]
    np.testing.assert_equal(real.readings, w.readings[q])
    np.testing.assert_equal(real.readings[:, 23:], other.readings[:, 23:])
    np.testing.assert_equal(real.readings[:, :, 1], other.readings[:, :, 1])
    assert other.readings[0, 17, 0] == 81
    np.testing.assert_equal(constant.readings[0, :24, 0], 91)
    assert np.array_equal(real.logs, other.logs)
    limited = [m.assemble(train.restrict(x, train.LAST)) for x in inputs.values()]
    np.testing.assert_equal(limited[0], limited[1])
    np.testing.assert_equal(limited[0], limited[2])
    w.readings[:, 24:] = 175
    np.testing.assert_equal(matching.previous(g), ids)
    ids[1] = 2
    with pytest.raises(ValueError):
        matching.matched_inputs(w, ids)


def test_equal_person_weights_and_paired_uncertainty():
    ids = np.array([1, 1, 1, 1, 2, 3, 4, 5])
    errors = np.repeat(ids[:, None, None], 6, axis=1).reshape(-1, 3, 2)
    zero = np.zeros_like(errors)
    y = {"full": errors, "last": zero}
    out = study.all_scores(ids, zero, y, "full", ["last"])
    assert out["mae"]["full"][0, 0] == 3
    assert out["distance"]["last"][1, 1] == 3
    one = out["differences"]["last"]["glucose"][1]
    assert one["improved"] == 0 and one["change"] == 3 and one["omission"] == [2.5, 3.5]
    assert "omitted" in study.all_scores(ids[:4], zero[:4], {}, "full", [])
    with pytest.raises(ValueError):
        study.contrast(np.ones(3))
    with pytest.raises(ValueError):
        study.all_scores(ids, zero, {"full": errors * np.nan}, "full", [])
    assert json.dumps(study.scores.clean(out), allow_nan=False)


def test_frozen_history_report_and_figure():
    from tools.evidence import history_plot, history_study

    raw = json.loads(history_study.OUTPUT.read_bytes())
    fits = json.loads(train.MANIFEST.read_bytes())
    assert raw["manifest"] == train.control.digest(train.MANIFEST)
    assert raw["protocol"] == fits["plan"] == train.PLAN
    assert raw["original"] == fits["base"] == train.BASE
    assert train.control.digest(train.original.FIT) == train.BASE
    assert fits["seeds"] == [1701, 2903]
    assert fits["folds"] == list(range(8))
    assert fits["fits"][train.FULL]["sha256"][7] == train.BASE
    counts = []
    for key, (g, p) in train.LENGTHS.items():
        row = fits["fits"][key]
        assert (g, p) == (row["glucose_bins"], row["pulse_bins"])
        assert len(row["sha256"]) == 8
        counts.extend(row["sha256"])
    assert len(set(counts)) == 56
    assert raw["seed"] == study.SEED
    assert raw["minutes"] == [30, 60, 120]
    assert history_plot.PLOT.read_text() == history_plot.render(raw)
    for site, n, origins, all_cgm, near, exact, meal, improved, delta in (
        ("brno", 56, 22006, 19665, 11854, 8165, 2781, 51, -0.783191),
        ("duke", 15, 3795, 3756, 2035, 948, 422, 8, -0.251818),
    ):
        source = raw[site]
        assert source["complete_cgm"] == all_cgm
        for policy in ("H", "F"):
            assert source[policy + "_all"]["people"] == n
            assert source[policy + "_all"]["origins"] == origins
            assert source[policy + "_meal"]["origins"] == meal
            for key in train.LENGTHS:
                for prefix in ("", "ridge_"):
                    mae = source[policy + "_all"]["mae"][prefix + key]
                    assert np.shape(mae) == (3, 2) and np.all(np.array(mae) > 0)
        assert source["exact_matches"]["origins"] == exact <= near <= all_cgm
        assert source["near_matches"]["origins"] == near
        for key, group in source.items():
            if key in ("seeds", "complete_cgm"):
                continue
            ref = "actual" if "actual" in group["mae"] else train.FULL
            for other, axes in group["differences"].items():
                for j, axis in enumerate(study.AXES):
                    truth = (
                        np.array(group["mae"][ref])[:, j]
                        - np.array(group["mae"][other])[:, j]
                    )
                    for expected, pair in zip(truth, axes[axis], strict=True):
                        assert pair["change"] == pytest.approx(expected, abs=1.1e-6)
                        assert pair["tie"] + pair["improved"] <= group["people"]
                        assert (
                            pair["omission"][0] <= pair["change"] <= pair["omission"][1]
                        )
                        assert pair["limits"][0] <= pair["limits"][1]
        primary = source["H_all"]["differences"][train.LAST]["glucose"][1]
        assert primary["change"] == delta and primary["improved"] == improved
        assert set(source["seeds"]) == {"1701", "2903"}
        for result in source["seeds"].values():
            assert result["full"] - result["recent"] == pytest.approx(
                result["paired"]["change"], abs=1.1e-6
            )
    duke = raw["duke"]
    assert duke["H_all"]["differences"][train.LAST]["glucose"][1]["limits"] == [
        -0.61418,
        0.077735,
    ]
    assert duke["H_all"]["mae"]["test_only"][1][0] == pytest.approx(15.499, abs=0.001)
    assert duke["exact_matches"]["differences"]["exchanged"]["glucose"][1][
        "change"
    ] == pytest.approx(0.0895, abs=0.0001)
