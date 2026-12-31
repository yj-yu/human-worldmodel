"""Reproducible five-channel forecasts without the private cache in CI."""

import hashlib
import json
from collections import Counter, defaultdict

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import effort_data as d
from tools.evidence import effort_model as m
from tools.evidence import effort_score as score
from tools.evidence import effort_verify as check


def samples():
    at = np.arange(0, 720, 2, dtype=float)
    code = np.where(at < 360, 19, 20)
    gas = np.array(
        [
            at,
            code,
            at / 600 + 10,
            at / 600 + 8,
            at + 10,
            at / 600 + 22,
            at / 600 + 30,
            at * 0 + 98,
            at / 600 + 88,
        ]
    )
    t = np.arange(0, 720, 1 / 128)
    return np.array([t, np.where(t < 360, 19, 20)]), gas


def collect(clock, gas):
    rows = []
    steady = []
    counts = Counter()
    ref = defaultdict(list)
    d.add_block(0, 5, clock, gas, counts, ref, rows, steady)
    return rows, steady, counts, ref


def training():
    rng = np.random.default_rng(321)
    who = np.repeat(np.arange(10), [2, 3] * 5)
    n = len(who)
    table = rng.uniform(0.7, 1.5, (10, 22, 5)) * m.CENTER
    task = np.arange(n) % 2
    before = 1 + task * 3
    after = 2 + task * 3
    h = rng.uniform(0.85, 1.15, (n, 4, 5)) * m.CENTER
    y = rng.uniform(0.9, 1.1, (n, 4, 5)) * m.CENTER
    cases = d.Cases(who, task, before, after, h, y)
    return d.Data(cases, cases, table, {})


def fitted():
    return json.loads(m.DEPLOY.read_text())


def test_clocks_boundaries_units_and_no_hidden_outcome():
    clock, gas = samples()
    rows, steady, counts, ref = collect(clock, gas)
    assert len(rows) == 1 and len(steady) == 2
    assert counts["active"] == 2 and counts["candidates"] == 1
    assert set(ref) == {(0, 19), (0, 20)}
    x, y = rows[0][-2:]
    avg = gas[:, (gas[0] >= 330) & (gas[0] < 360)].mean(axis=1)
    assert np.allclose(x[-1], avg[[2, 3, 6, 5, 8]] * [60, 60, 1, 1, 1])
    assert np.allclose(
        y[0],
        (m.CENTER * 0 + np.array([10, 8, 30, 22, 88]) + 374 / 600) * [60, 60, 1, 1, 1],
    )
    gas[2:, gas[0] >= 360] *= 2
    changed = collect(clock, gas)[0][0]
    assert np.array_equal(x, changed[-2])
    assert np.array_equal(y * 2, changed[-1])
    assert np.allclose(y[0] * 2, d.bins(gas, 20, 360)[0])


def test_missing_data_never_bridges_a_break_or_uses_invalid_gas():
    clock, gas = samples()
    gas[3, (gas[0] >= 360) & (gas[0] < 384)] = 0
    rows, _, counts, _ = collect(clock, gas)
    assert not rows and counts["missing"] == 1
    clock, gas = samples()
    gas[8, gas[0] == 360] = np.nan
    assert len(collect(clock, gas)[0]) == 1
    clock[0, clock[0] >= 360] += 0.25
    assert collect(clock, gas)[2]["clock"] == 1
    clock, gas = samples()
    clock[1, (clock[0] >= 360) & (clock[0] < 390)] = 22
    with pytest.raises(ValueError):
        collect(clock, gas)
    gas[1, (gas[0] >= 360) & (gas[0] < 390)] = 22
    assert not collect(clock, gas)[0]
    gas[0, 1] = gas[0, 0]
    with pytest.raises(ValueError):
        collect(clock, gas)


def test_switch_weights_and_exclusion_of_the_new_person_and_mode():
    data = training()
    q = data.switches
    w = d.weights(q.who)
    assert w.sum() == pytest.approx(len(q))
    assert np.allclose(np.bincount(q.who, weights=w), len(q) / 10)
    full = m.train(data, held=1, omit=0, with_net=False)
    data.references[1] *= 200
    q.y[(q.who == 1) | (q.task == 0)] *= 500
    q.x[(q.who == 1) | (q.task == 0)] *= 600
    second = m.train(data, held=1, omit=0, with_net=False)
    assert m.encode(m.model(*full)) == m.encode(m.model(*second))
    data.references[2] *= 3
    t = m.train(data, held=1, omit=0, with_net=False)
    assert m.encode(m.model(*full)) != m.encode(m.model(*t))
    with pytest.raises(ValueError):
        d.anchored(data.references, q, np.arange(9))
    with pytest.raises(ValueError):
        d.means(data.references, np.arange(4))


def test_training_anchors_also_exclude_the_owner_of_the_example():
    data = training()
    q = data.switches
    a, b = d.anchored(data.references, q, np.arange(10))
    data.references[4] *= 7
    x, y = d.anchored(data.references, q, np.arange(10))
    for before, after in ((a, x), (b, y)):
        assert np.array_equal(before[q.who == 4], after[q.who == 4])
        assert np.all(before[q.who != 4] != after[q.who != 4])


def test_feedback_observes_only_one_minute_and_pulse_only_ignores_gases():
    data = training()
    q = data.switches
    params = fitted()["matrix"]
    a, b = d.anchored(data.references, q, np.arange(10))
    before = m.issue(params, q.x, a, b)
    early = q.y[:, :2].copy()
    after = m.revise(params, q.x, a, b, early)
    assert set(before) == set(m.INITIAL)
    assert set(after) == set(m.UPDATE)
    assert np.allclose(after["keep"], before["ridge"][:, 2:])
    change = early.copy()
    change[:, :, :4] *= 1.7
    other = m.revise(params, q.x, a, b, change)
    assert np.array_equal(after["pulse"], other["pulse"])
    assert not np.array_equal(after["joint"], other["joint"])
    assert np.array_equal(before["network"], m.issue(params, q.x, a, b)["network"])
    with pytest.raises(ValueError):
        m.revise(params, q.x, a, b, q.y)
    with pytest.raises(ValueError):
        m.bound(np.array([np.inf]))
    assert np.array_equal(m.bound(np.array([-1.0, 12.0])), [1, 12])


def test_model_bundle_omits_participants_and_matches_the_independent_solver():
    data = training()
    cases = data.switches
    source = {k: list(enumerate(data.references[:, k], 1)) for k in d.CODES}
    rows = [
        (p + 1, d.GROUPS[t], a, b, False, x, y)
        for p, t, a, b, x, y in zip(
            cases.who,
            cases.task,
            cases.before,
            cases.after,
            cases.x,
            cases.y,
            strict=True,
        )
    ]
    table, weights = m.train(data, held=1, with_net=False)
    ref, v, h = check.prepare(source, rows, held=2)
    for k in d.CODES:
        assert np.allclose(ref[k], table[k])
    for k, x in check.regress(v, h).items():
        assert np.allclose(weights[k], x, rtol=1e-10, atol=1e-10)
    saved = fitted()
    assert saved["format"] == "hwm.effort.v1" and saved["plan"] == d.PLAN
    assert set(saved["actions"]) == set(map(str, d.CODES))
    assert set(saved["matrix"]) == {"gain", "ridge", "net", "pulse", "joint"}
    assert np.array_equal(saved["scale"], m.SCALE)
    assert np.array_equal(saved["center"], m.CENTER)
    assert len(saved["matrix"]["net"]) == 3
    assert np.allclose(saved["lag"], h, rtol=0, atol=1e-10)


def test_scores_include_transfer_controls_and_the_primary_adverse_result():
    a = json.loads(m.RESULT.read_text(encoding="utf-8"))
    assert hashlib.sha256(m.DEPLOY.read_bytes()).hexdigest() == a["digest"]
    assert a["plan"] == d.PLAN
    selection = a["selection"]
    assert (
        selection["switches"]
        == selection["candidates"] - selection["missing"] - selection["unsupported"]
        == 122
    )
    assert min(selection["referencePeople"].values()) == 9
    for name in (
        "switch",
        "feedback",
        "transfer",
        "transferFeedback",
        "steady",
        "steadyFeedback",
    ):
        group = a[name]
        assert group["n"] == (194 if name.startswith("steady") else 122)
        assert group["people"] == 10
        assert sum(t["n"] for t in group["byTask"].values()) == group["n"]
        assert min(t["people"] for t in group["byTask"].values()) >= 9
        base = group["methods"][group["baseline"]]
        for method, result in group["methods"].items():
            assert sum(result["floored"]) == 0
            mean = np.array(result["mae"])
            assert (np.abs(result["bias"]) <= mean).all()
            assert np.allclose(
                np.mean(result["time"], axis=0), mean, atol=1.1e-6, rtol=0
            )
            if method != group["baseline"]:
                assert np.allclose(
                    mean - base["mae"], result["paired"]["delta"], atol=1.1e-6, rtol=0
                )
    ox = a["switch"]["methods"]["ridge"]["paired"]
    assert ox["improved"][0] == 2 and ox["low"][0] > 1
    assert a["steady"]["methods"]["network"]["paired"]["improved"][0] == 10
    assert a["feedback"]["extra"]["jointMinusShift"]["low"][0] > 0
    assert a["feedback"]["methods"]["pulse"]["paired"]["high"][4] < 0
    with pytest.raises(ValueError):
        score.pair(np.ones((4, 5)), np.zeros((4, 5)))


def test_browser_pack_contains_only_common_replays_and_exact_population_fits():
    from tools.evidence import effort_assets as a

    obj = a.packed()
    assert a.ASSET.read_text() == a.script()
    assert obj["fit"] == fitted()
    assert len(obj["replay"]) == 10
    assert sum(g["count"] for g in obj["replay"].values()) == 54
    for key, group in obj["replay"].items():
        assert key == str(group["before"]) + "-" + str(group["after"])
        assert d.TASK[group["before"]] == d.TASK[group["after"]]
        assert group["count"] >= group["n"] >= 5
        for view, k, models in (("first", 0, m.INITIAL), ("revised", 2, m.UPDATE)):
            assert set(group[view]) == set(models)
            for summary in group[view].values():
                x = np.array(summary["mean"])
                y = np.array(group["observed"])[k:]
                assert x.shape == y.shape == (4 - k, 5)
                assert np.all(np.abs(x - y) <= summary["mae"] + np.zeros_like(x) + 2e-6)


def test_effort_inference_in_browser_javascript():
    import subprocess
    from pathlib import Path

    subprocess.run(
        ["node", Path(__file__).with_name("world_effort.cjs")], check=True, timeout=60
    )
