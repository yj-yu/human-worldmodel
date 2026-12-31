"""Tests for the ideal renal passage clock. Does not require source arrays."""

import base64
import hashlib
import json
import shutil
from itertools import product

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import kidney_flow as m
from tools.evidence import kidney_time as k
from tools.evidence import kidney_time_bench as b
from tools.evidence.kidney_reduce import reduce_tree


def graph():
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
    return m.orient(nodes, edges[::-1])


def test_units_and_quantiles():
    assert k.volumes(1000, 1000) == pytest.approx(np.pi / 1000)
    values = k.quantiles(
        np.array([4, 3, 3, 1]), np.array([0.6, 0.1, 0.2, 0.1]), [0.05, 0.11, 0.5, 0.99]
    )
    assert values.tolist() == [1, 3, 4, 4]


@pytest.mark.parametrize(
    "inlet,scale", list(product([85, 115, 135], [0.3, 0.6, 1, 1.3]))
)
def test_direct_volume_identity(inlet, scale):
    t = graph()
    radius = t.radius.copy()
    radius[1] *= scale
    f = m.solve(t, m.resistance(radius, t.length), t.tip / m.TERMINAL, inlet)
    v = k.volumes(radius, t.length)
    times = k.path_sums(t, 60 * v / f.flow)
    elapsed, cdf, stats = b.reference(t, f, radius, t.length)
    np.testing.assert_allclose(times, elapsed)
    assert stats["identity"] < 1e-13
    assert stats["mean"] == pytest.approx(60 * v.sum() / f.flow[0])
    assert np.all(np.diff(cdf) >= 0)
    assert cdf[-1] == pytest.approx(1)
    assert times[0] == pytest.approx(60 * v[0] / f.flow[0])


@pytest.mark.parametrize("size", [1, 2, 3])
def test_transit_compression_includes_each_hidden_path_once(size):
    t = graph()
    f = m.solve(t, m.resistance(t.radius, t.length), t.tip / m.TERMINAL)
    cut = reduce_tree(t, f, size)
    hidden, atoms, visual = k.compress(t, f, cut)
    assert np.all(np.isfinite(visual))
    assert hidden.sum() + k.volumes(
        cut.tree.radius, cut.tree.length
    ).sum() == pytest.approx(k.volumes(t.radius, t.length).sum())
    for scale in [0.3, 0.6, 1.0, 1.3]:
        r = t.radius.copy()
        r[cut.retained[-1]] *= scale
        test = m.solve(t, m.resistance(r, t.length), t.tip / m.TERMINAL, 135)
        lengths = 60 * k.volumes(r, t.length) / test.flow
        full = k.path_sums(t, lengths)
        pos = 0
        for i, n in enumerate(cut.outlets):
            if not n:
                continue
            root = cut.retained[i]
            tips = (cut.owner == i) & t.tip
            times = atoms[pos : pos + k.ATOMS] / test.head[root] + full[root]
            pos += k.ATOMS
            # Perturbation above the cut leaves all local flow ratios fixed.
            target = k.quantiles(
                full[tips], test.flow[tips], (np.arange(k.ATOMS) + 0.5) / k.ATOMS
            )
            np.testing.assert_allclose(times, target)
        assert pos == len(atoms)


def test_released_clock_and_grid():
    text = k.JS.read_text()
    meta = json.loads(text.split("studio.KidneyTimeData = ")[1].split(";")[0])
    blob = base64.b64decode(
        text.split('const KIDNEY_CLOCK="')[1].split('"')[0], validate=True
    )
    assert len(blob) == meta["modelBytes"] + meta["displayBytes"]
    assert hashlib.sha256(blob).hexdigest() == meta["sha256"]
    assert text == k.asset(meta, blob)
    out = json.loads(b.RESULT.read_text())
    assert out["model"] == meta and meta["plan"] == k.PLAN
    assert meta["entries"] == 166402
    assert len(out["rows"]) == 66
    s = b.summary(out["rows"])
    assert s["pass"] and s["improved"] == 66 and s["smallestMeanOnly"] > 0.1
    assert 0.0016 < s["max"]["cdf"] < 0.00161
    assert s["max"]["medianError"] < 0.00026
    assert out["baseline"]["flowQuantiles"][1] == pytest.approx(0.192461449)
    assert out["baseline"]["terminalMedian"] == pytest.approx(0.751209485)
    assert out["baseline"]["mean"] == pytest.approx(0.233775763)
    assert out["baseline"]["remaining"][-1] > 20 * (1 - out["browser"]["at"][-1])
    assert out["chord"]["flowQuantiles"][1] > 0.3


@pytest.mark.skipif(not shutil.which("node"), reason="Node required")
def test_browser_drawing_and_aggregate_clock():
    out = json.loads(b.RESULT.read_text())
    rows = out["rows"][::9]
    cases = [{k: r[k] for k in ("inlet", "vessel", "scale")} for r in rows]
    results = b.replay(out["seconds"], cases)
    for x, r in zip(results, rows, strict=True):
        assert x["mean"] == pytest.approx(r["mean"], rel=1e-6)
        assert x["median"] == pytest.approx(r["median"], rel=3e-4)
        assert x["selected"] == pytest.approx(r["selected"], rel=1e-5)
        assert x["at"] == pytest.approx(x["cumulative"], abs=1e-10)
        assert np.all(np.diff(x["at"]) >= 0)


def test_adaptive_bound_applies_to_point_masses():
    from tools.evidence import kidney_late as late

    edges = np.r_[np.arange(56) / 64, late.tail()]
    assert len(edges) == 258
    mass = np.diff(edges)
    assert mass[-1] == 2**-28
    assert np.min(mass) == 2**-31 and np.max(mass) == 1 / 64
    assert mass.sum() == 1
    mid = (edges[1:] + edges[:-1]) / 2
    # Check both sides of every jump, including dyadic boundaries.
    p = np.r_[edges, mid, np.nextafter(mid, 0), np.nextafter(mid, 1)]
    left = np.searchsorted(mid, p, "right")
    error = np.abs(p - edges[left])
    assert np.all(error <= np.minimum(1 / 128, (1 - p) / 16 + 2**-29))


def test_supplemental_distribution():
    from tools.evidence import kidney_late as late
    from tools.evidence import kidney_late_bench as test

    text = late.JS.read_text()
    meta = json.loads(text.split("studio.KidneyLateData = ")[1].split(";")[0])
    blob = base64.b64decode(
        text.split('const KIDNEY_LATE="')[1].split('"')[0], validate=True
    )
    assert len(blob) == meta["bytes"]
    assert hashlib.sha256(blob).hexdigest() == meta["sha256"]
    assert text == late.asset(meta, blob)
    out = json.loads(test.RESULT.read_text())
    assert out["model"] == meta and len(out["rows"]) == 66
    assert out["max"]["ratioToLimit"] < 1
    assert out["max"]["worst"] < 1 / 128
    assert out["max"]["meanError"] < 1e-6
    assert max(out["maxRelativeError"]) < 1 / 16


@pytest.mark.skipif(not shutil.which("node"), reason="Node required")
def test_adaptive_viewer():
    from tools.evidence import kidney_late_bench as test

    out = json.loads(test.RESULT.read_text())
    rows = out["rows"][::7]
    conditions = [{k: r[k] for k in ("inlet", "vessel", "scale")} for r in rows]
    results = b.replay(out["windows"], conditions, late=True)
    for x, r in zip(results, rows, strict=True):
        assert x["median"] == pytest.approx(r["median"], rel=1e-7)
        np.testing.assert_allclose(
            1 - np.asarray(x["at"][-3:]), r["estimated"], rtol=1e-7
        )
        np.testing.assert_allclose(
            1 - np.asarray(x["cumulative"]), r["estimated"], rtol=1e-7
        )
