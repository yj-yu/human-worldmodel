"""Synthetic tests of the NHANES expiration forecast and information boundary."""

from __future__ import annotations

from dataclasses import replace
import json
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import expiration as study
from tools.evidence import expiration_data as data
from tools.evidence import expiration_models as model
from tools.evidence import expiration_update as update


def synthetic(size=240, seed=3):
    rng = np.random.default_rng(seed)
    subject = np.repeat(np.arange(size), 3)
    count = len(subject)
    x = rng.lognormal(mean=-1.2, sigma=0.33, size=(count, 10))
    y = rng.uniform(0.002, 0.024, (count, 50)).cumsum(axis=1) + 0.44 * x[:, -1:]
    return data.Traces(
        x,
        y,
        subject / size + 1,
        subject,
        20 + subject % 60,
        subject % 3,
        (subject // 3) % 2 + 1,
        np.tile([1, 3, 6], size),
    )


def cohort(seed=3):
    return data.select(synthetic(seed=seed), {}, {0: (1, 2), 1: (1, 2), 2: (1, 2), 3: (1, 2)})


def trained():
    a, b = cohort(), cohort(11)
    first = a.first
    stats = {k: model.moments(first.x, first.y, first.weight, k) for k in model.KINDS}
    fit = model.tune(stats, b.current, b.previous)
    return fit, update.tune_changes(update.training(a), b)[1]


def test_fixed_clock_btps_and_lead_in():
    def curve(raw, factor=1.1, n=None):
        msg = ",".join(str(i) for i in raw).encode("ascii")
        return data.trajectory(msg, len(raw) if n is None else n, factor)

    buf = np.zeros(775, dtype=int)
    buf[39] = 192
    buf[40] = 20
    buf[139] = 3
    buf[140] = 10
    buf[149] = -1
    buf[639] = 52
    buf[640] = 70
    x, y = curve(buf)
    assert np.allclose(x, [0.022] + [0] * 8 + [0.0033])
    assert np.allclose(y, [0.0099] * 49 + [0.0671])
    assert curve(buf, n=800) is None and curve(buf, factor=np.nan) is None
    assert curve(buf[:639]) is None
    buf[120] = -64
    assert curve(buf) is None
    buf[120] = 193
    assert curve(buf) is None


def test_temporal_pair_is_never_chosen_by_the_outcome():
    full = synthetic(5)
    rows = full.take([0, 1, 2, 4, 5, 6, 7, 10, 14])
    sampled = data.select(rows, {}, {})
    assert sampled.first.order.tolist() == [1, 3, 1, 3, 6]
    assert sampled.previous.order.tolist() == [1, 3, 1]
    assert sampled.current.order.tolist() == [3, 6, 3]
    assert sampled.second.order.tolist() == [3] and sampled.third.order.tolist() == [6]
    assert np.array_equal(sampled.second.subject, sampled.third.subject)
    with pytest.raises(ValueError, match="ordered"):
        data.select(full.take([1, 0, 2]), {}, {})
    with pytest.raises(ValueError, match="ordered"):
        data.select(full.take([0, 0]), {}, {})
    a = data.Survey(sampled, frozenset(range(10)), None)
    b = data.Survey(sampled, frozenset(range(9, 20)), None)
    with pytest.raises(ValueError, match="Overlapping"):
        study.check_disjoint(a, b)
    with pytest.raises(ValueError, match="outside"):
        data.read_bytes(data.ROOT, "E", "DEMO_E.xpt")


def test_weighted_ridge_reproduces_an_independent_augmented_least_squares_fit():
    d = synthetic(38)
    for kind, count in [("summary", 14), ("history", 77)]:
        raw = model.design(d.x, kind)
        assert raw.shape == (len(d), count)
        assert np.allclose(raw[:, 0], d.x.sum(axis=1))
        assert np.allclose(raw[:, 1], d.x.max(axis=1))
        assert np.allclose(raw[:, 2:4], d.x[:, 8:])
        stats = model.moments(d.x, d.y, d.weight, kind)
        z = (raw - stats.mean) / stats.scale
        w = np.sqrt(d.weight / d.weight.sum())[:, None]
        mat = np.vstack((z * w, np.sqrt(0.001) * np.eye(count)))
        y = np.vstack(((d.y - stats.bias) * w, np.zeros((count, 50))))
        beta = np.linalg.lstsq(mat, y, rcond=None)[0]
        fit = stats.fit(0.001)
        assert np.allclose(fit.slopes, beta, atol=1e-10)
        assert np.allclose(fit.raw(d.x), z @ beta + stats.bias, atol=1e-10)
    with pytest.raises(ValueError):
        stats.fit(0)


def test_future_cannot_enter_features_or_forecasts():
    buf = np.arange(640, dtype=int) % 9
    x0, y0 = data.trajectory(b",".join(str(i).encode() for i in buf), 640, 1.12)
    buf[140:] = 0
    x, y = data.trajectory(b",".join(str(i).encode() for i in buf), 640, 1.12)
    assert np.array_equal(x, x0) and not np.array_equal(y, y0)
    fit, models = trained()
    # Independent synthetic efforts can tune to zero memory. Exercise the update here.
    fit = replace(fit, alpha=0.75, blend=0.5)
    a = cohort(51)
    now, prev = a.current, a.previous

    def simulate(trial):
        args = trial.x, prev.x, prev.y
        results = model.forecasts(fit, *args)
        for name, count in zip(update.UPDATES, [1, 1, 2, 10, 6, 26], strict=True):
            assert update.features(name, *args).shape == (len(trial), count)
            results[name] = update.predict(models[name], *args)
        return results

    r = simulate(now)
    changed = simulate(replace(now, y=now.y[::-1] + 42))
    for key, value in r.items():
        assert value.shape == (len(now), 50)
        assert np.all(value >= 0) and np.all(np.diff(value) >= 0)
        assert np.array_equal(value, changed[key])
    assert not np.array_equal(r["memory"], r["rotated"])
    assert np.allclose(
        r["memory"],
        model.constrain(r["history"] + fit.alpha * (prev.y - fit.models["history"].predict(prev.x))),
    )
    assert np.allclose(r["blend"], (1 - fit.blend) * r["history"] + fit.blend * r["replay"])
    joint = update.features("joint", now.x, prev.x, prev.y)
    assert np.array_equal(joint[:, :10], prev.x)
    assert np.array_equal(joint[:, 10:16], prev.y[:, (0, 2, 4, 9, 19, 49)])
    assert np.allclose(joint[:, 16:], now.x - prev.x)
    assert np.allclose(update.features("profile", now.x, prev.x, prev.y, True), -joint[:, 16:])
    with pytest.raises(ValueError):
        model.design(now.x[:, :9], "history")


def test_tie_breaks_and_monotone_constraint():
    c = synthetic(18)
    c = replace(c, x=np.zeros_like(c.x), y=np.zeros_like(c.y))
    stats = {k: model.moments(c.x, c.y, c.weight, k) for k in model.KINDS}
    fit = model.tune(stats, c, c)
    assert all(m.penalty == 1 and len(m.indices) == 0 for m in fit.models.values())
    assert fit.blend == fit.alpha == 0
    assert np.array_equal(model.constrain(np.array([-0.1, 0.085, 0.07, 0.9])), [0, 0.085, 0.085, 0.9])
    with pytest.raises(ValueError):
        model.remember(c.y, c.y, c.y, 2)


def test_paired_gates_and_empty_design_cells():
    pytest.importorskip("pandas")
    pytest.importorskip("scipy")
    s = cohort()

    def check(a, b, c):
        estimates = {
            k: s.current.y + v for k, v in {"memory": 0.02, "history": a, "replay": b, "blend": c}.items()
        }
        report = study.compare(s, estimates)
        assert (report["df"], report["strata"], report["psus"]) == (4, 4, 8)
        assert [r["n"] for r in report["age"]] == [80] * 3
        result = report["comparisons"]
        assert result["history"]["gain"] == pytest.approx(1000 * a - 20)
        return [(r["tested"], r["passed"]) for r in result.values()]

    assert check(0.1, 0.01, 0.07) == [(True, True), (True, False), (False, False)]
    assert check(0.01, 0.08, 0.07) == [(True, False), (False, False), (False, False)]
    assert check(0.1, 0.08, 0.07) == [(True, True)] * 3


def test_calibration_is_the_selected_development_grid():
    grid = json.loads((Path(study.__file__).parent / "expiration_tuning.json").read_text())
    assert grid["plan"] == study.PLAN and grid["sources"] == data.HASHES
    assert grid["penalties"] == list(model.PENALTIES)
    assert grid["fractions"] == list(model.FRACTIONS)
    assert set(grid["changes"]["grid"]) == set(update.UPDATES)
    for key in model.KINDS + update.UPDATES:
        section, loss = (grid, "tuningMAE") if key in model.KINDS else (grid["changes"], "grid")
        assert (
            min(zip(section[loss][key], [-p for p in model.PENALTIES], strict=True))[1]
            == -section["lambda"][key]
        )
    for name, param in [("memory", "alpha"), ("blend", "blend")]:
        assert model.FRACTIONS[np.argmin(grid["tuningMAE"][name])] == grid[param]


def test_aggregate_only_report_preserves_gate_and_all_horizons():
    result = json.loads(study.RESULTS.read_text())
    before = json.loads((study.HERE / "expiration_tuning.json").read_text())
    more = result.pop("changes")
    for key, value in before.pop("changes").items():
        assert value == more.pop(key)
    main, wide = result.pop("main"), result.pop("sensitivity")
    assert result == before
    assert [(v["tested"], v["passed"]) for v in main["comparisons"].values()] == [
        (True, True),
        (True, False),
        (False, False),
    ]
    assert all(not (v["tested"] or v["passed"]) for v in wide["comparisons"].values())
    for group, n in [(main, 3850), (wide, 4128)]:
        assert group["counts"]["pairedPeople"] == sum(r["n"] for r in group["age"]) == n
        assert group["psus"] - group["strata"] == group["df"] == 17
        for k, v in group["comparisons"].items():
            assert v["low"] <= v["gain"] <= v["high"]
            assert v["gain"] == pytest.approx(
                group["models"][k]["maeML"] - group["models"]["memory"]["maeML"], abs=2e-7
            )
        for v in [*group["models"].values(), *group["coldStart"].values()]:
            assert len(v["byTime"]) == 50
            assert v["maeML"] == pytest.approx(np.mean(v["byTime"]), abs=2e-7)
            assert abs(v["endBias"]) <= v["endMAE"] == v["byTime"][-1]
    for key, n in [("main", 3850), ("sensitivity", 4128), ("repeat", 3130)]:
        row = more[key]
        assert row["pairs"] == n and len(row["contrast"]) == 8
        for k, v in row["horizons"].items():
            assert len(v) == 50 and min(v) >= 0
            assert np.mean(v) == pytest.approx(row["maeML"][k], abs=2e-7)
        for c in row["contrast"]:
            expected = row["maeML"][c["first"]] - row["maeML"][c["second"]]
            assert c["gain"] == pytest.approx(expected, abs=2e-7)
            assert c["low"] <= c["gain"] <= c["high"]

    def small(node):
        if isinstance(node, list):
            assert len(node) <= 50
            for child in node:
                small(child)
        if isinstance(node, dict):
            assert not set(k.lower() for k in node) & {"seqn", "spxraw", "subject", "weight", "predictions"}
            for child in node.values():
                small(child)

    small(json.loads(study.RESULTS.read_text()))
