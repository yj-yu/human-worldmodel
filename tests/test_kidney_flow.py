"""No patient or source tree needed. Check the shipped coefficients and a small circuit."""

from __future__ import annotations

import base64
import hashlib
import json
import shutil

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import kidney_bench as b
from tools.evidence import kidney_flow as m
from tools.evidence import kidney_payload as p
from tools.evidence.kidney_reduce import COEFFICIENTS, reduce_tree


def sample(n=1):
    # Reversed file order. Trunk, two daughters, unequal terminal powers.
    nodes = np.array(
        [
            [0, 0, 0],
            [0, 100, 0],
            [100, 200, 0],
            [-100, 200, 0],
            [100, 200, 100],
            [100, 200, -100],
            [-100, 200, 100],
            [-100, 200, -100],
        ],
        float,
    )
    edges = np.array(
        [
            [1, 2, 120, 100],
            [2, 3, 90, 140],
            [2, 4, 65, 140],
            [3, 5, 40, 100],
            [3, 6, 35, 100],
            [4, 7, 22, 100],
            [4, 8, 8, 100],
        ],
        float,
    )
    return nodes, edges[::n].copy()


def tree():
    return m.orient(*sample(-1))


def test_unsorted_edges_are_navigable():
    t = tree()
    assert t.size == 7 and t.count.tolist() == [4, 2, 2, 1, 1, 1, 1]
    assert t.vessel.tolist() == [7, 5, 6, 1, 2, 3, 4]
    assert t.parent.tolist() == [-1, 0, 0, 1, 1, 2, 2]
    assert t.vessel[t.ranking()].tolist() == [7, 5, 6, 1, 2, 3, 4]
    np.testing.assert_allclose(
        t.chord(), [100, 100 * np.sqrt(2), 100 * np.sqrt(2), 100, 100, 100, 100]
    )


def test_parallel_and_series_against_hand_calculation():
    t = tree()
    # Terminal load is one in this artificial circuit.
    r = np.array([2, 1, 3, 4, 5, 7, 8.0])
    g1 = 1 / (1 + 1 / (1 / 5 + 1 / 6))
    g2 = 1 / (3 + 1 / (1 / 8 + 1 / 9))
    f = m.solve(t, r, t.tip, 115)
    q = 65 * m.DRIVE / (2 + 1 / (g1 + g2))
    assert f.flow[0] == pytest.approx(q)
    assert f.flow[1] == pytest.approx(q * g1 / (g1 + g2))
    assert f.flow[2] + f.flow[1] == pytest.approx(q)
    assert f.head[0] == pytest.approx(65 * m.DRIVE - 2 * q)
    assert np.allclose(f.head[t.tip], f.flow[t.tip])
    assert m.balance(t, f, t.tip) < 1e-14


@pytest.mark.parametrize(
    "i,j,v",
    [
        (0, 0, 0),
        (2, 0, 9),
        (1, 0, 1),
        (0, 1, 3),
        (1, 1, 3.1),
        (5, 2, 0.55),
        (2, 3, -1),
        (5, 3, np.nan),
    ],
)
def test_malformed_inputs(i, j, v):
    a, e = sample()
    e[i, j] = v
    with pytest.raises(ValueError):
        m.orient(a, e)


def test_disconnected_cycle_and_bad_loads(tmp_path):
    a, e = sample()
    e[0, 1], e[3, 1] = 5, 2
    with pytest.raises(ValueError, match="cycle"):
        m.orient(a, e)
    for shunt in [np.zeros(7), np.full(7, -1.0), np.full(7, np.nan)]:
        with pytest.raises(ValueError):
            m.solve(tree(), np.ones(7), shunt)
    with pytest.raises(ValueError, match="Inlet"):
        m.solve(tree(), np.ones(7), np.ones(7), 50)
    (tmp_path / "Nodes.txt").write_text("invalid")
    with pytest.raises(ValueError, match="Digest"):
        m.read_tree(tmp_path)


@pytest.mark.parametrize("n", [1, 2, 3])
@pytest.mark.parametrize("inlet", [85, 115, 135])
@pytest.mark.parametrize("scale", [0.3, 1, 1.3])
def test_cut_preserves_junctions_and_second_moment(n, inlet, scale):
    t = tree()
    raw = m.resistance(t.radius, t.length)
    g = t.tip / m.TERMINAL
    c = reduce_tree(t, m.solve(t, raw, g), n)
    i = c.retained[-1]
    r = raw.copy()
    r[i] = m.resistance(t.radius[i] * scale, t.length[i])
    full = m.solve(t, r, g, inlet)
    q = full.flow[t.tip]
    for a, tol in [(c, 1e-11), (c.rounded(), 1e-6)]:
        r = m.resistance(a.tree.radius, a.tree.length)
        r[-1] = m.resistance(a.tree.radius[-1] * scale, a.tree.length[-1])
        f = m.solve(a.tree, r, a.shunts, inlet)
        np.testing.assert_allclose(f.flow, full.flow[c.retained], rtol=tol)
        np.testing.assert_allclose(f.head, full.head[c.retained], rtol=tol)
        assert a.cv(f) == pytest.approx(q.std() / q.mean(), rel=tol)
        assert a.cv(f, equal=True) < a.cv(f)
        assert np.allclose(a.outlets.sum(), len(q))
        assert m.balance(a.tree, f, a.shunts) < 1e-14


def test_supply_is_pointwise():
    q = np.array([0, 1e-8, 1e-5, 1e-3, 1.0])
    f = m.filtration(q, 1)
    assert f.sum() == pytest.approx(m.filtration(q.sum(), len(q)))
    assert m.supply(q, 1)["count"] == 2
    assert m.supply(q, 0.55)["count"] == 3
    assert m.supply(q, 0.55)["bounded"] == pytest.approx(np.minimum(f, 0.55 * q).sum())
    assert m.supply(q, 0.55)["wholeBelow"]


def published():
    text = p.JS.read_text()
    meta = json.loads(text.split("studio.KidneyData = ")[1].split(";")[0])
    blob = base64.b64decode(
        text.split('const KIDNEY_DATA="')[1].split('"')[0], validate=True
    )
    return meta, blob


def test_display_bytes_are_separate_and_connected():
    meta, blob = published()
    assert meta["sha256"] == hashlib.sha256(blob).hexdigest()
    assert p.asset(meta, blob) == p.JS.read_text()
    assert meta["coefficientBytes"] + meta["supplyBytes"] + meta["displayBytes"] == len(
        blob
    )
    n = meta["kept"]
    assert n == m.N_SHOW
    rows = np.frombuffer(blob, dtype=COEFFICIENTS, count=n)
    assert rows["outlets"].sum() == m.N_LEAVES
    assert (rows["parent"] <= np.arange(n)).all() and rows["parent"][0] == 0
    assert np.count_nonzero(rows["parent"] == 0) == 1
    assert np.unique(rows["id"]).size == n
    assert np.all((rows["conductance"] > 0) == (rows["outlets"] > 0))
    pos = meta["coefficientBytes"] + meta["supplyBytes"] + 12 * (n + 1)
    detail = np.frombuffer(blob, "<u2", meta["paths"] * 7, pos).reshape(-1, 7)
    assert np.all(detail[:, 0] < n + np.arange(len(detail)))
    points = np.frombuffer(blob, "<u2", offset=pos + detail.nbytes).reshape(-1, 5)
    assert len(points) == meta["points"] == (m.N_LEAVES + 7) // 8
    assert np.all(rows["outlets"][points[:, 0]] > 0)


def test_predeclared_results():
    meta, _ = published()
    result = json.loads(b.RESULT.read_text())
    assert result["plan"] == b.PLAN and result["model"] == meta
    rows = result["rows"]
    phases = {(r["inlet"], r["vessel"], r["scale"]) for r in rows}
    assert phases == {(pressure, 1, 1) for pressure in m.INLETS} | {
        (pressure, vessel, ratio)
        for pressure in m.INLETS
        for vessel in (1, 3, 2, 5, 195, 219304, 45287)
        for ratio in m.SCALES
    }
    assert len(rows) == 66
    summary = b.summary(rows)
    assert summary["pass"] and result["summary"]["pass"]
    assert not summary["countOutside"] and not summary["lossOutside"]
    assert summary["maxBinWidth"] <= 13
    assert summary["maxExcessError"] < 1e-6
    assert summary["equalCVRatioRange"][1] < 0.70
    assert summary["loadFlowRatioRange"][0] > 1.65
    assert all(x["wholeBelow"] for r in rows for x in r["supply"])
    assert result["sparse"]["bloodCount"] == rows[0]["supply"][0]["count"] == 297599
    assert result["sparse"]["plasmaCount"] == rows[0]["supply"][1]["count"] == 324695
    assert result["sparse"]["maxPressureDifference"] < 1e-6
    assert rows[0]["inflow"] == pytest.approx(644.73549854)
    assert rows[0]["filtration"] == pytest.approx(49.921306774)
    assert result["endpointDistance"]["inflow"] == pytest.approx(418.24959468)
    assert result["lessThanChord"] == 780996


@pytest.mark.skipif(not shutil.which("node"), reason="Node required")
def test_live_browser_coefficients_across_pressures():
    import subprocess

    rows = json.loads(b.RESULT.read_text())["rows"][::4]
    cmd = ["node", str(b.RESULT.with_name("kidney_replay.cjs"))]
    raw = subprocess.run(
        cmd,
        input=json.dumps(rows),
        capture_output=True,
        text=True,
        check=True,
        timeout=30,
    )
    ids, *out = raw.stdout.splitlines()
    index = {v: i for i, v in enumerate(json.loads(ids))}
    for r, line in zip(rows, out, strict=True):
        actual = json.loads(line)
        q = np.frombuffer(base64.b64decode(actual["q"]), "<f8")
        assert q[0] == pytest.approx(r["inflow"], rel=1e-6)
        assert q[index[r["vessel"]]] == pytest.approx(r["local"], rel=1e-6)
        assert actual["cv"] == pytest.approx(r["cv"], rel=1e-6)
        assert actual["filtration"] == pytest.approx(r["filtration"], rel=1e-6)
        for a, e in zip(actual["supply"], r["supply"], strict=True):
            assert a["low"] <= e["count"] <= a["high"]
            assert a["bounded"] == pytest.approx(e["bounded"], rel=1e-6)
