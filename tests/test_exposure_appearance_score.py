"""Holdback, denominators, clocks, scoring and reading perturbations."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_appearance_score as x


def test_locked_bytes_and_clocks(tmp_path):
    f = x.locked()
    altered = tmp_path / "altered.json"
    altered.write_bytes(x.a.OUT.read_bytes() + b" ")
    with pytest.raises(ValueError, match="locked"):
        x.locked(altered)
    with pytest.raises(ValueError, match="source"):
        x.verify_pdf(altered)
    h = np.array(f["cases"]["sheng"]["hour"])
    m = x.windows(h)
    assert list(h[m["middle"]]) == [3, 4, 5, 6, 8, 12]
    assert list(h[m["tail"]]) == [24, 36, 48, 72]
    with pytest.raises(ValueError, match="clock"):
        x.readout("sheng", h[:-1], {})
    with pytest.raises(ValueError, match="Too few"):
        x.evaluate(h[:-3], np.ones(len(h) - 3), {})
    cal = np.array([1.0, 1.0])
    assert x.stats([0.5, 2], cal) == {"factor": 2, "mae": 0.75, "bias": 0}
    for bad in ([0, 1], [np.inf, 1], [1], []):
        with pytest.raises(ValueError):
            x.stats(bad, cal)


def test_window_endpoints_scenarios_and_no_cherry_picking():
    d = x.run()
    x.a.same(d, json.loads(x.OUT.read_text()))
    f = x.locked()["cases"]
    assert not d["pass"] and not d["challenge_pass"] and not d["development_pass"]
    assert len(d["shifts"]) == len({tuple(r["shift"]) for r in d["shifts"]}) == 81
    assert sum(r["pass"] for r in d["shifts"]) == d["reading_passes"] == 0
    for i, expected in enumerate((63, 15)):
        assert (
            sum(
                r["factor"]["reference"][i] > r["factor"]["distribution"][i]
                for r in d["shifts"]
            )
            == expected
        )
    z = d["cases"]
    for w in x.WINDOWS:
        for name in x.COMMON:
            for field in ("factor", "mae", "bias"):
                v = np.array(
                    [
                        z[k]["scores"][name][w][field]
                        for k in ("gem", "vera", "rif", "prob")
                    ]
                )
                e = np.average(
                    np.log(v) if field == "factor" else v, weights=[2, 2, 1, 1]
                )
                assert d["development"][name][w][field] == pytest.approx(
                    np.exp(e) if field == "factor" else e, abs=2e-7
                )
    assert z["vera"]["endpoint"]["peak"] is None
    assert f["rif"]["models"]["entry"]["limits"] == ["f"]
    assert f["rif"]["models"]["distribution"]["peak_ratio"] == pytest.approx(
        1.619, abs=0.001
    )
    assert z["sheng"]["absolute"]["distribution"]["middle"]["better_than_both"] == 6
    h = np.array(f["sheng"]["hour"])
    obs = np.array(z["sheng"]["observed"])
    assert 1.18 < obs[-1] < 1.19 and 0.90 < obs[-4] < 0.93
    # The one-point sensitivity must not replace the complete window.
    assert z["sheng"]["scores"]["distribution"]["tail"]["factor"] > 1.11
    idx = (h > 12) & (h < 72)
    y = np.array(f["sheng"]["models"]["distribution"]["ratio"])
    assert x.stats(y[idx], obs[idx])["factor"] < 1.045
