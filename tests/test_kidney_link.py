"""Check both full-balance predictions using archived full-tree solutions."""

import json
import shutil

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import kidney_link as m


def test_renal_cuts_recover_the_same_flow_on_an_independent_network():
    ref = json.loads(m.RESULT.read_text())
    summary = ref["summary"]
    assert summary["count"] == 176 and len(ref["examples"]) == 8
    assert summary["narrowings"] == summary["increases"] == 112
    assert summary["outside"] == 44
    assert summary["nonpositive"] == 0
    assert 39 < summary["maxOpposite"] < 40
    assert 35 < summary["maxBoundaryEffect"] < 36
    assert max(summary["maxima"].values()) < 0.01
    assert summary["maxima"]["balance"] < 0.00001
    for r in ref["records"] + ref["examples"]:
        side = 6 + int(r["site"] == 38)
        for a in [r["before"], r["after"]]:
            assert sum(a[:6]) == pytest.approx(m.STATES[r["state"]][0], abs=1e-5)
            assert a[6] + a[7] == pytest.approx(a[3], abs=1e-6)
        assert r["outside"] == (r["state"] == 3)
        assert r["outside"] == (r["errors"]["returnFlow"] is None)
        if r["scale"] == 1:
            assert r["before"] == r["after"]
        else:
            assert (r["after"][side] > r["before"][side]) == (r["scale"] > 1)
            assert (r["oppositeChange"] > 0) == (r["scale"] < 1)


@pytest.mark.skipif(
    not shutil.which("node"), reason="Install Node for the browser solver"
)
def test_two_solve_shortcut_vs_fresh_nodal_system_for_both_sides():
    ref = json.loads(m.RESULT.read_text())
    fresh = m.evaluate(ref["organAt115"])
    assert fresh["protocol"] == ref["protocol"]
    assert fresh["cuts"] == ref["cuts"]
    for key in ["records", "examples"]:
        for check, found in zip(ref[key], fresh[key], strict=True):
            for name, expected in check.items():
                if name == "errors":
                    # A 56-by-56 solve and rounded archived inputs need
                    # tolerance on the residuals themselves across BLAS builds.
                    for kind, limit in expected.items():
                        value = found[name][kind]
                        if limit is None:
                            assert value is None
                        else:
                            assert value == pytest.approx(limit, abs=2e-6)
                else:
                    assert found[name] == pytest.approx(expected, abs=2e-6)
