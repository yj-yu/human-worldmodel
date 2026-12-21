"""Synthetic device labels, time masks and score identities."""

from __future__ import annotations

import io
import json
from collections import Counter
from dataclasses import replace
from datetime import timedelta

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import history_sensor_data as data
from tools.evidence import history_sensor_score as score

audit = score.audit
fit = audit.fit
base = audit.old
d, m = base.d, base.m


def samples():
    items = []
    for j in range(241):
        t = 60 * j + 11
        g = 100 + abs(j - 126) * 0.5
        l = 90 + abs(j - 140) * 0.25
        amounts = (
            (str(d.EPOCH + timedelta(seconds=t)), "50", "20", "12.5")
            if j in (0, 6, 119, 120, 140)
            else None
        )
        items.append(data.Sample(t, (g, l, 60 + j % 5), amounts))
    return items


def make_panel(raw):
    counts = Counter()
    row = data.one(raw, 14, counts)
    assert counts == Counter(candidates=1, eligible=1, slope_change=1)
    return data.Panel(*map(np.stack, zip(*row, strict=True)))


def test_equal_recording_frames_and_future_mask():
    items = samples()
    panel = make_panel(items)
    np.testing.assert_equal(panel.cgm[0, 0], items[2].values[:2])
    np.testing.assert_equal(panel.cgm[0, -1], items[237].values[:2])
    np.testing.assert_equal(panel.pulse[0], 62)
    assert panel.bend[0]
    assert panel.logs[0, :, 2].sum() == 3
    np.testing.assert_equal(panel.logs[0, 23, 2:6], [1, 1, 1, 0.5])
    np.testing.assert_equal(panel.logs[0, 24:, 2:], 0)
    np.testing.assert_equal(panel.logs[0, :, 14:], 0)
    np.testing.assert_equal(panel.logs[0, :24, 12:14], 1)
    assert panel.logs[0, 0, 0] == 0 and panel.logs[0, 0, 1] == 1
    later = items[:120] + [
        data.Sample(row.t, (180 + j % 2, 225 + j % 3, np.nan), None)
        for j, row in enumerate(items[120:])
    ]
    alternate = make_panel(later)
    for j in (0, 1):
        w = panel.view(j)
        assert np.isnan(w.future[:, :, 1]).all()
        assert not np.array_equal(w.future[:, :, 0], alternate.view(j).future[:, :, 0])
        for key in audit.NAMES:
            np.testing.assert_equal(
                m.assemble(audit.restrict(w, key)),
                m.assemble(audit.restrict(alternate.view(j), key)),
            )
    with pytest.raises(ValueError):
        panel.view(2)
    with pytest.raises(ValueError):
        replace(panel, bend=np.ones(2, bool))
    with pytest.raises(ValueError):
        data.one(items[::-1], 0, Counter())


def test_irregular_grid_sensor_ranges_and_prior_pulse_coverage():
    items = samples()
    for key, bad in [
        ("clock", items[:2] + items[3:]),
        ("clock", [items[0], *items]),
        ("clock", items[:1] + [replace(items[1], t=75)] + items[2:]),
        (
            "glucose",
            items[:160] + [replace(items[160], values=(401, 100, 60))] + items[161:],
        ),
        ("glucose", [replace(items[0], values=(100, np.nan, 60)), *items[1:]]),
        (
            "last_pulse",
            [
                replace(x, values=(*x.values[:2], 34)) if j >= 117 else x
                for j, x in enumerate(items)
            ],
        ),
        (
            "pulse_coverage",
            [
                replace(x, values=(*x.values[:2], np.nan)) if j < 35 else x
                for j, x in enumerate(items)
            ],
        ),
    ]:
        counts = Counter()
        assert not data.one(bad, 0, counts)
        assert counts == Counter({"candidates": 1, key: 1})
    flags = Counter()
    straight = [
        replace(r, values=(r.values[0], 120 + 0.25 * i, r.values[2]))
        for i, r in enumerate(items)
    ]
    assert data.one(straight, 0, flags)[0][-1] is False
    assert flags["eligible"] == 1 and flags["slope_change"] == 0
    few = [
        replace(x, values=(*x.values[:2], 34)) if j < 30 or j in (115, 116) else x
        for j, x in enumerate(items)
    ]
    assert np.isfinite(make_panel(few).pulse).sum() == 18


def test_csv_is_read_by_name_without_optional_columns():
    raw = b"Libre GL,Timestamp,HR,Meal Type,Fat,Dexcom GL,Protein,Carbs\n115,2000-01-01 00:01,66,Breakfast,5,105,,25\n,2000-01-01 00:00,67,,,91,,\n"
    first, last = data.rows(io.BytesIO(raw))
    assert first.t == 0 and last.values == (105, 115, 66)
    assert np.isnan(first.values[1]) and first.food is None
    assert last.food[1:] == ("25", "5", "")
    with pytest.raises(ValueError):
        data.rows(io.BytesIO(b"Libre GL," + raw))
    with pytest.raises(ValueError):
        data.rows(io.BytesIO(raw.replace(b"00:01,", b"00:01:00.1,")))


def test_same_eight_historical_samples_at_two_cadences():
    w = make_panel(samples()).view(1)
    original = w.readings.copy()
    for key, at in [
        (fit.SPACED, [2, 5, 8, 11, 14, 17, 20, 23]),
        (fit.RECENT, list(range(16, 24))),
    ]:
        x = fit.restrict(w, key)
        np.testing.assert_equal(x.readings[:, 24:], w.readings[:, 24:])
        np.testing.assert_equal(x.readings[:, :, 1], w.readings[:, :, 1])
        np.testing.assert_equal(x.logs, w.logs)
        np.testing.assert_equal(np.flatnonzero(m.assemble(x)[0, :, 18]), at)
        np.testing.assert_equal(x.readings[0, at, 0], original[0, at, 0])
        missing = d.Windows(w.people, w.logs, w.readings.copy())
        missing.readings[0, at[0], 0] = np.nan
        view = fit.restrict(missing, key)
        assert np.isfinite(view.readings[0, :24, 0]).sum() == 7
        np.testing.assert_equal(m.assemble(view)[0, : at[1], 16], 0)
        np.testing.assert_equal(m.assemble(view)[0, : at[1], 20], 1)
    np.testing.assert_equal(w.readings, original)
    with pytest.raises(ValueError):
        fit.restrict(w, base.FULL)


def test_switch_identity_cancellation_and_reversal():
    keys = np.array([0] * 10 + [1, 2, 3, 4])
    target = np.tile([120.0, 80.0], (len(keys), 1))
    a = target.copy()
    a[:10, 0] = 130
    b = np.full_like(a, 100)
    r = score.paired({base.FULL: a, base.LAST: b}, target, keys)
    # D→D, D→L, L→D, L→L. The first person gets only one-fifth of weight.
    np.testing.assert_equal(r["mae"][base.FULL], [2, 42, 40, 0, 1, 41])
    np.testing.assert_equal(r["mae"][base.LAST], [20] * 6)
    swap = r["change"][base.FULL + "_minus_" + base.LAST]
    assert swap["switched_minus_same"]["mean"] == 40
    assert swap["switched_minus_same"]["positive"] == 5
    assert swap["by_pair"]["switched"]["mean"] == 21
    assert swap["by_pair"]["same"]["mean"] == -19
    # Anchor each series at its own final reading. The two devices now
    # agree on the true outcome change, and switching cannot change MAE.
    anchor = target - 5
    shifted = score.paired(
        {base.FULL: a - anchor, base.LAST: b - anchor}, target - anchor, keys
    )
    s = shifted["change"][base.FULL + "_minus_" + base.LAST]
    assert s["switched_minus_same"]["tie"] == 5
    assert s["by_pair"]["switched"]["mean"] == -19
    np.testing.assert_equal(s["by_pair"]["same"], swap["by_pair"]["same"])
    assert r["change"].keys() == shifted["change"].keys()
    np.testing.assert_equal(s["distance"], swap["distance"])
    assert "omitted" in score.paired({}, target[10:], keys[10:])
    with pytest.raises(ValueError):
        score.paired({}, target[:-1], keys)
    with pytest.raises(ValueError):
        score.paired({base.FULL: a * np.nan}, target, keys)


def test_directional_pairs_and_clock_controls_against_scalar_loop():
    gen = np.random.default_rng(1404)
    ids = np.repeat(np.arange(6), [1, 4, 3, 2, 12, 1])
    estimates = {k: gen.normal(111, 21, (len(ids), 2)) for k in audit.NAMES}
    y = gen.normal(119, 20, (len(ids), 2))
    p = score.paired(estimates, y, ids)
    c = audit.clock_scores(ids, estimates, y)
    for key, x in estimates.items():
        for i in range(2):
            for j in range(2):
                direct = np.mean(
                    [np.mean(np.abs(y[ids == k, j] - x[ids == k, i])) for k in range(6)]
                )
                assert p["mae"][key][2 * i + j] == pytest.approx(direct)
                if i == j:
                    assert c["scores"][i]["mae"][key] == pytest.approx(direct)
    assert set(p["change"]) == {"g120p120_minus_g5p120", "spaced_minus_recent"}
    assert json.dumps(audit.history.scores.clean(c), allow_nan=False)


def test_public_scores_are_paired_and_use_the_declared_endpoints():
    from tools.evidence import history_sensor_plot as plot
    from tools.evidence import history_sensor_study as study

    doc = json.loads(study.OUTPUT.read_bytes())
    assert doc["protocol"] == fit.PLAN and doc["policy"] == "H"
    assert doc["history_manifest"] == base.control.digest(base.MANIFEST)
    assert doc["cadence_manifest"] == base.control.digest(fit.MANIFEST)
    fits = json.loads(fit.MANIFEST.read_text())
    assert fits["seeds"] == list(m.SEEDS) and fits["folds"] == list(range(8))
    for k, x in fits["fits"].items():
        assert len(set(x["sha256"])) == 8 and x["keep"] == list(fit.KEEP[k])
    assert doc["seed"] == audit.SEED
    assert doc["processed_source"] == data.source.SHA
    assert doc["device_order"] == list(score.PAIRS)
    assert doc["devices"] == list(data.source.DEVICES)
    assert doc["flow"] == {
        "files": 45,
        "candidates": 23183,
        "clock": 942,
        "glucose": 2090,
        "last_pulse": 1343,
        "pulse_coverage": 347,
        "eligible": 18461,
        "slope_change": 17943,
        "people": 45,
        "slope_people": 45,
    }
    assert plot.PLOT.read_text() == plot.render(doc)
    for cohort, n, count, complete, delta in [
        ("brno", 56, 22006, 19665, -0.238314),
        ("duke", 15, 3795, 3756, -0.148642),
    ]:
        site = doc[cohort]
        assert site["all"]["people"] == site["complete"]["people"] == n
        assert (
            site["all"]["origins"] == count and site["complete"]["origins"] == complete
        )
        for group in site.values():
            for minutes, row in zip((60, 120), group["scores"], strict=True):
                assert row["minutes"] == minutes
                for k, comp in row["spaced_minus"].items():
                    assert comp["mean"] == pytest.approx(
                        row["mae"]["spaced"] - row["mae"][k], abs=1.1e-6
                    )
                    assert comp["negative"] + comp["tie"] + comp["positive"] == n
        assert site["all"]["scores"][0]["spaced_minus"]["recent"]["mean"] == delta
    for name, k in (("all", "eligible"), ("slope", "slope_change")):
        group = doc["paired"][name]
        assert group["origins"] == doc["flow"][k]
        for i, row in enumerate(group["increment"]):
            level = group["absolute"][i]
            assert level["minutes"] == row["minutes"] == [60, 120][i]
            assert row["mae"]["hold"][4] == row["mae"]["hold"][5]
            for method, v in row["mae"].items():
                for j in (0, 3, 4):
                    assert v[j] == level["mae"][method][j]
            for child in (level, row):
                for label, delta in child["change"].items():
                    a, b = label.split("_minus_")
                    means = delta["by_pair"]
                    for j, key in enumerate(score.PAIRS):
                        gap = child["mae"][a][j] - child["mae"][b][j]
                        assert means[key]["mean"] == pytest.approx(gap, abs=1.1e-6)
                    diff = delta["switched_minus_same"]
                    assert diff["mean"] == pytest.approx(
                        means["switched"]["mean"] - means["same"]["mean"], abs=1.1e-6
                    )
                    assert sum(diff[k] for k in ("positive", "negative", "tie")) == 45
                    assert diff["mean"] == pytest.approx(
                        (
                            delta["switch_D_input"]["mean"]
                            + delta["switch_L_input"]["mean"]
                        )
                        / 2,
                        abs=1.1e-6,
                    )
    y = doc["paired"]["all"]
    change = y["increment"][0]["change"]["g120p120_minus_g5p120"]
    assert change["switched_minus_same"]["mean"] == 0.154011
    assert change["switched_minus_same"]["limits"] == [0.068132, 0.24332]
    assert change["by_pair"]["switched"]["mean"] < 0
    other = y["absolute"][0]["change"]["g120p120_minus_g5p120"]
    assert other["by_pair"]["switched"]["mean"] > 0
    assert other["switched_minus_same"]["mean"] == 2.395028
    assert other["distance"] == change["distance"]
