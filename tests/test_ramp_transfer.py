"""Synthetic cross-lab controls and reporting integrity with no participant files."""

from __future__ import annotations

import json
from dataclasses import replace

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import ramp_transfer_score as s
from tools.evidence import ramp_transfer_verify as v

m, d = s.m, s.d


def sample():
    r = np.random.default_rng(214)
    x = r.normal(size=(6, 3, 3, 100))
    g = np.zeros((6, 3, 100))
    g[:, 0, 6] = 3
    g[:, 1, 66] = 1
    g[:, 2, 45] = 7
    return d.Target(x, g, {"complete": 6}), d.Source(
        r.uniform(0, 1, (2, 3)), r.normal(size=(3, 3, 3, 100))
    )


def test_force_lag_orientation_and_degenerate_inputs():
    z = np.arange(100, dtype=float) ** 2
    for k in [0, 22, 97]:
        assert m.align(z, -np.roll(z * 3, k)) == k
    assert m.align(np.ones(100), np.ones(100)) == 0
    with pytest.raises(ValueError):
        m.align(z, np.zeros_like(z))
    with pytest.raises(ValueError):
        m.slope3(np.full((2, 3), 1.01))
    t, source = sample()
    fit = m.local(t.power, t.force)
    assert fit.shift == 39
    x = fit.level.copy()
    x[1, 92] += 2
    x[2, 22] -= 1
    fit2 = fit.predict(x, np.full((2, 3), 0.5))
    e = fit2["frozen"] - fit.ramp
    np.testing.assert_allclose(e[[0, 1], [1, 1], [92, 31]], 1)
    np.testing.assert_allclose(e[[0, 1], [2, 2], [22, 61]], -0.5)
    np.testing.assert_allclose(fit.predict(x, np.zeros((2, 3)))["frozen"], fit.ramp)
    tr = m.direct(x, source)
    np.testing.assert_allclose(tr["group"][:, 1, :, 36], source.profile[:, 2, :, 0])


def test_leave_out_both_reference_and_alignment_and_no_local_ramp_transfer():
    t, r = sample()
    y = t.power.copy()
    g = t.force.copy()
    y[0, 1:] += 50
    g[0, 2, 14] = 999
    p = m.forecast(t, r)
    q = m.forecast(replace(t, power=y, force=g), r)
    assert q.shifts[0] == p.shifts[0] == 39
    assert np.all(q.shifts[1:] != p.shifts[1:])
    for k in m.LOCAL:
        np.testing.assert_array_equal(p.local[k][0], q.local[k][0])
    for k in m.DIRECT:
        np.testing.assert_array_equal(p.direct[k], q.direct[k])
    y[0, 0] -= 4
    w = m.forecast(replace(t, power=y, force=g), r)
    assert not np.allclose(w.local["frozen"][0], q.local["frozen"][0])
    assert not np.allclose(w.direct["frozen"][0], q.direct["frozen"][0])
    np.testing.assert_array_equal(w.direct["group"], q.direct["group"])
    with pytest.raises(ValueError):
        m.forecast(replace(t, power=y[:4], force=g[:4]), r)


def test_unequal_weights_other_donors_and_bootstrap_independent_check():
    t, ref = sample()
    v.evaluate(
        np.concatenate([t.power, t.force[:, :, None, :]], axis=2),
        ref.slopes[..., None],
        ref.profile,
        s.assess(t, ref),
    )


def test_reject_missing_zero_and_empty_cells():
    y = np.ones((6, 3, 7, 100))
    c = y.copy()
    y[0, 0, 2] = 0
    y[1, 1, 5, 23] = np.nan
    c[2, 1, 6, 4] = 0
    y[3, 2, 6] = 0
    z = d.eligible(y, c, False)
    assert z.quality["complete"] == 3
    assert z.quality["rejected"] == {
        "nonfinite": 0,
        "flatPower": 1,
        "count": 1,
        "flatForce": 1,
    }
    q = d.eligible(y, c, True)
    assert q.quality["complete"] == 3
    assert q.quality["rejected"] == {
        "nonfinite": 1,
        "flatPower": 0,
        "count": 1,
        "flatForce": 1,
    }
    c[0, 1, 1] = 1.25
    with pytest.raises(ValueError):
        d.eligible(y, c, False)


def test_manifest_digest_metadata_and_group_results(tmp_path):
    meta = json.loads(d.FILES.read_bytes())
    path = tmp_path / meta["files"][0]["name"]
    path.write_bytes(b"wrong file")
    with pytest.raises(ValueError, match="digest"):
        d.load(tmp_path)
    r = json.loads(d.RESULT.read_bytes())
    assert r["target"] == meta["doi"] and r["plan"] == s.PLAN
    assert (
        r["source"] == json.loads(d.FROZEN.read_bytes()) and r["directLag"] == m.FIXED
    )
    assert r["seed"] == s.SEED and r["replicates"] == s.REPS
    assert len({k["id"] for k in meta["files"]}) == 20
    for ref, n in [(r["primary"], 19), (r["filtered"], 18)]:
        assert ref["quality"]["complete"] == n and len(ref["direct"]) == 3
        for row in [ref["local"], *ref["direct"]]:
            for name, stats in row["metrics"].items():
                assert stats["mae"] == pytest.approx(np.mean(stats["byCondition"]))
                if name != "frozen":
                    diff = row["frozenVs"][name]
                    assert diff["people"] == n
                    assert diff["delta"] == pytest.approx(
                        row["metrics"]["frozen"]["mae"] - stats["mae"]
                    )
    a = r["primary"]
    assert a["local"]["frozenVs"]["group"]["improved"] == 17
    assert a["local"]["metrics"]["frozen"]["mae"] == pytest.approx(0.215689, abs=1e-6)
    assert a["direct"][1]["metrics"]["frozen"]["mae"] == pytest.approx(
        0.271041, abs=1e-6
    )
    assert (
        a["local"]["metrics"]["unshifted"]["mae"]
        > a["local"]["metrics"]["group"]["mae"]
    )
