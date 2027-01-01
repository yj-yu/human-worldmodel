"""Carryover is the sum of five positive trajectories with distinct clocks."""

import itertools
import json

import numpy as np
import pytest

from tools.evidence import exposure_carryover as m


def test_frozen_read_barrier_and_parameters():
    archive = m.pinned()
    f = json.loads(m.OUT.read_text())
    assert f["plan"] == m.PLAN and f["deviation"] == m.DEVIATION
    assert set(f["predictions"]) == {m.p.IDS[i] for i in m.EARLY}
    for i in m.EARLY:
        z = f["predictions"][m.p.IDS[i]]
        assert z["hours"] == m.p.CLOCK[i] and list(m.EARLY[i]) == z["pixels"]
        np.testing.assert_allclose(z["early"], m.observed(i), atol=1e-7)
        assert {"0,0,0", *z["variants"]} == {
            m.tag(q) for q in itertools.product((-1, 0, 1), repeat=3)
        }
        for k, w in [(None, z), *z["variants"].items()]:
            assert set(w["plasma"]) == set(m.PROJECTIONS + m.EMPIRICAL)
            assert all(
                len(y) == len(z["hours"]) and min(y) > 0 for y in w["plasma"].values()
            )
            assert w["plasma"]["carry"][-1] == pytest.approx(
                m.observed(i, [int(v) for v in (k or "0,0,0").split(",")])[-1]
            )
            if k:
                _, t, u = k.split(",")
                comp = z if t == u == "0" else z["variants"]["0," + t + "," + u]
                assert comp["factors"]["two"] == w["factors"]["two"]
                assert comp["plasma"]["old"] == w["plasma"]["old"]
            for v in w["factors"].values():
                assert np.max(abs(np.log(v)) - m.UPPER) < 1e-6
        np.testing.assert_allclose(
            m.rates(archive, "rif0", np.ones(4)),
            m.a.c.matrix(archive, "rif0") * 60,
            atol=1e-10,
        )
    for v in ([3, 1, 1, 1], [1, 1, 1, 0], [1, float("nan"), 1, 1], [0.7] * 3):
        with pytest.raises(ValueError):
            m.rates(archive, "rif0", v)
    with pytest.raises(ValueError):
        m.rates(archive, "rif", np.ones(4))


def test_five_masses_and_trough_identity():
    a = m.pinned()
    for code, z in json.loads(m.OUT.read_text())["predictions"].items():
        h = np.array(z["hours"])
        for q in [z, z["fed"]] if code == "10079507" else [z]:
            key = "rif0" if q is z else "gem0"
            for k, v in q["factors"].items():
                y, p = m.full(a, key, v, h)
                assert y.shape == (len(h), 5, 31)
                np.testing.assert_allclose(y.sum(axis=(1, 2)), 125, rtol=0, atol=2e-9)
                assert p[0, 0] == 0 and min(p[0, 1:]) > 0
                assert p[0].sum() + p[-1, 4] == pytest.approx(p[-1].sum(), abs=1e-8)
                np.testing.assert_allclose(p.sum(axis=1), q["plasma"][k], rtol=1e-6)
                l = q["ledger"][k]
                np.testing.assert_allclose(p, l["contributions"], atol=1e-4)
                np.testing.assert_allclose(y[-1].sum(axis=0), l["end_mg"], atol=1e-5)
                assert l["urine_mg"][0] == 0 and l["cumulative_mg"][0] > 0
                assert np.min(np.diff(l["urine_mg"])) > 0
                assert sum(l["end_mg"]) == pytest.approx(125, abs=2e-6)


def test_projections_independent_of_any_later_samples(monkeypatch):
    pytest.importorskip("scipy")
    f = json.loads(m.OUT.read_text())
    monkeypatch.setattr(m.p, "Y", None)
    monkeypatch.setattr(m.p, "series", None)
    for i in m.EARLY:
        r = m.Repeat(m.pinned(), "fast", m.p.CLOCK[i])
        y = m.observed(i)
        for bad in (np.r_[y, 1], y[1:], [0, 1, 2], [1, 2, float("nan")]):
            with pytest.raises(ValueError):
                r.predict(bad)
        z = r.predict(y)
        for k in z:
            m.a.same(m.simplify(z[k], 7), f["predictions"][m.p.IDS[i]][k])
