"""Protocol, access boundaries and mass tests for the frozen calibration."""

import copy
import json
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import exposure_appearance as a


def test_no_future_values_used():
    d = a.c.x.groups()

    class Trapped(dict):
        def __getitem__(self, key):
            assert 0 < key <= 2
            return super().__getitem__(key)

    g = copy.deepcopy(d)
    for k in a.c.CASES[:8]:
        for slot in ["early", "later"]:
            g[k][slot] = Trapped(g[k][slot])
    old = json.loads(a.OUT.read_text())
    assert old["plan"] == a.PLAN
    assert set(old["cases"]) == set(a.PAIRS)
    assert {int(k) for k in old["shifted"]} == set(a.SHIFT) - {0}
    for key in a.PAIRS:
        _, _, _, hours, early = a.input_only(key, {} if key == "sheng" else g)
        f = old["cases"][key]
        assert (hours == f["hour"]).all()
        assert max(hours) < 71 or key == "sheng"
        assert len(early) == sum(hours <= 2)
        np.testing.assert_allclose(early, f["early"], atol=1e-7)
        for name, m in f["models"].items():
            assert len(m["ratio"]) == len(hours) and min(m["ratio"]) > 0
            if name in ["last", "unit"]:
                np.testing.assert_allclose(
                    m["ratio"], 1 if name == "unit" else early[-1]
                )
                continue
            assert set(m["factors"]) == set(a.MODELS.get(name, ""))
            np.testing.assert_allclose(
                m["ratio"], np.array(m["plasma"]) / f["control"]["plasma"], rtol=1e-5
            )
            assert min(np.diff(m["parent_percent"])) > 0
            assert 0 < m["hour"] < 12 and max(m["plasma"]) <= m["peak"]
            if name == "entry":
                np.testing.assert_allclose(
                    m["ratio"],
                    np.array(f["models"]["reference"]["ratio"]) * m["factors"]["f"],
                    rtol=2e-6,
                )
        if key != "rif":
            # For time-invariant disposition, timing and distribution do
            # not alter total area up to negligible 240-hour residue.
            np.testing.assert_allclose(
                f["models"]["distribution"]["auc"],
                f["models"]["reference"]["auc"],
                rtol=0.001,
            )
    source = Path(a.__file__).read_text()
    assert "appearance_score" not in source
    for high, low, y in [(563, 1014, 690), (555, 798, 645), (563, 683, 615)]:
        np.testing.assert_allclose(
            a.pixels([high, low]).mean(), a.pixels(y), rtol=0.004
        )


def test_balance_and_effective_entry_split():
    archive = a.c.load()
    i = a.I
    for key in a.c.CASES[:8]:
        m = a.generator(archive, key, {})
        np.testing.assert_allclose(m, a.c.matrix(archive, key) * 60, atol=1e-9)
        for f in (2 / 3, 1.5):
            z = a.generator(archive, key, {"s": 2, "q": 0.5, "f": f})
            np.testing.assert_allclose(z.sum(axis=1), 0, atol=2e-10)
            assert z[i["lumen"], i["gut"]] == pytest.approx(
                2 * f * m[i["lumen"], i["gut"]]
            )
            assert z[i["lumen"], i["lumen"]] == pytest.approx(
                2 * m[i["lumen"], i["lumen"]]
            )
            assert z[i["rest"], i["other"]] == 0.5 * m[i["rest"], i["other"]]
            assert z[i["other"], i["rest"]] == m[i["other"], i["rest"]]
            assert z[i["rest"], i["deep"]] == m[i["rest"], i["deep"]]
            y = a.c.transition(z, 4)[0]
            assert min(y) >= 0 and sum(y) == pytest.approx(1)
    for k in ({"s": 2.5}, {"q": 0.1}, {"f": 1.51}, {"d": 1}, {"q": float("nan")}):
        with pytest.raises(ValueError):
            a.generator(archive, "rif", k)


def test_early_solver_rejects_leakage_and_recreates_challenge():
    pytest.importorskip("scipy")
    archive = a.c.load()
    u = np.ones(4)
    for bad in (
        [0.5, 1, 1.5, 2.5],
        [0.5, 1, 2, 2],
        [0, 1, 1.5, 2],
        [0.5, 1, float("nan"), 2],
    ):
        with pytest.raises(ValueError, match="matched"):
            a.calibrate(archive, "gem0", 10, np.array(bad), u, u, "timing")
    case = a.forecast(archive, a.input_only("sheng", {}), "sheng")
    a.same(a.simplify(case, n=7), json.loads(a.OUT.read_text())["cases"]["sheng"])
