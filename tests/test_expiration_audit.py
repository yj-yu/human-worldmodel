"""The prospective-information audit keeps outcomes out of input selection."""

from __future__ import annotations

import json
import numpy as np
import pytest

from tools.evidence import expiration_audit as audit
from tools.evidence import expiration_cutoff as cut
from tools.evidence import expiration as study
from tools.evidence import expiration_data as data


def raw(k, inc=4):
    return b",".join(str(v).encode() for v in ([0] * 40 + [inc] * (k - 40)))


def traces(n):
    return data.Traces(
        np.tile(np.linspace(0.1, 0.4, 10), (n, 1)),
        np.tile(np.linspace(0.05, 0.9, 50), (n, 1)),
        np.arange(n) + 1,
        np.arange(n) + 10,
        np.full(n, 30),
        np.arange(n) // 2 + 1,
        np.arange(n) % 2 + 1,
        np.ones(n),
    )


def test_short_prefix_and_invalid_tail_never_change_the_cutoff():
    prefix = raw(140)
    for b in (prefix, prefix + b",-1000", prefix + b",not a sample", raw(601), raw(640)):
        assert np.allclose(cut.read_prefix(b, 1.1), 0.044)
    for b in (raw(139), None, prefix.replace(b"4", b"193"), b"bad," + prefix):
        assert cut.read_prefix(b, 1.1) is None
    assert cut.read_prefix(prefix, np.nan) is None
    assert np.isnan(cut.targets(prefix, 140, 1.1)).all()
    assert np.isnan(cut.targets(raw(200), 200, 1.1)[6:]).all()
    result = cut.targets(raw(209), 209, 1.1)
    assert np.allclose(result[:6], np.arange(1, 7) * 0.044)
    assert np.isnan(result[6:]).all()
    assert np.isnan(cut.targets(raw(640), 650, 1.1)).all()
    for v in [-63, 0, 192]:
        b = raw(680, v)
        x, y = data.trajectory(b, 680, 1.04)
        assert np.array_equal(x, cut.read_prefix(b, 1.04))
        assert np.array_equal(y, cut.targets(b, 680, 1.04))


def test_cannot_skip_a_poor_candidate_or_use_later_quality():
    pd = pytest.importorskip("pandas")
    # The selector has no access to the grades, plateau flags or declared lengths.
    first = traces(3)
    df = pd.DataFrame(
        dict(
            SEQN=[10, 11, 10, 12, 11, 10, 11],
            SPAMANU=[3, 1, 1, 1, 2, 2, 3],
            SPAPOS=[b"Standing"] * 7,
            SPAFACT=1.2,
            SPXRAW=[raw(n) for n in (640, 700, 660, 700, 100, 320, 690)],
        )
    )
    subject, keys = cut.offer(first, df)
    assert subject.first_count == 3 and subject.candidate_count == 2
    assert keys == [5] and list(subject.order) == [2] and list(subject.previous.subject) == [10]
    df.loc[5, "SPXRAW"] = raw(650)
    df["SPAACC"] = b"N"
    df["SPAPLAT"] = b"N"
    df["SPAQEFF"] = b"D"
    df["SPXPTS"] = 650
    other, ids = cut.offer(first, df.iloc[::-1])
    assert keys == ids and np.array_equal(other.x, subject.x)
    y, eligible = cut.score_inputs(other, df, ids, traces(0))
    assert not eligible.any() and y.shape == (1, 50) and np.isfinite(y).all()
    with pytest.raises(ValueError):
        cut.offer(first, pd.concat([df, df.iloc[:1]], ignore_index=True))


def test_available_denominators_are_shared_across_estimators():
    a = np.array([[1, 3, 4], [8, 7, np.nan], [5, np.nan, np.nan]], float)
    w = np.array([1.0, 2.0, 4.0])
    v = audit.available({"history": a, "joint": 2 * a}, w)
    assert v["people"] == [3, 2, 1]
    assert np.allclose(v["weightedShare"], [1, 3 / 7, 1 / 7])
    assert np.allclose(v["maeML"]["history"], [37 / 7, 17 / 3, 4])
    assert np.allclose(v["maeML"]["joint"], 2 * v["maeML"]["history"])
    with pytest.raises(ValueError):
        audit.available({"history": a, "joint": np.ones_like(a)}, w)
    with pytest.raises(ValueError):
        audit.available({"history": a[:, ::-1]}, w)
    assert np.array_equal(audit.quantiles(a[:, 0], w), [5, 8])


def test_time_bands_use_all_design_cells_and_the_expected_family():
    pytest.importorskip("pandas")
    stats = pytest.importorskip("scipy.stats")
    d = traces(12)
    e = {k: np.tile((np.arange(12) * (i + 1))[:, None], (1, 50)) for i, k in enumerate(audit.MODELS)}
    result = audit.time_bands(d, {i: (1, 2) for i in range(1, 8)}, e)
    assert result["tests"] == 250 and result["df"] == 7
    assert result["critical"] == pytest.approx(stats.t.ppf(0.9999, 7))
    for b in result["comparisons"]:
        assert np.all(b["adjustedLow"] < b["low"])
        assert np.all(b["adjustedHigh"] > b["high"])
        assert np.allclose(
            b["estimate"], np.average(e[b["first"]] - e[b["second"]], axis=0, weights=d.weight)
        )


def test_audit_never_rewrites_the_frozen_assessment():
    result = json.loads(audit.OUTPUT.read_text())
    old = json.loads(study.RESULTS.read_text())
    assert set(result) == {"source", "plan", "survey", "original", "following"}
    assert result["source"] == old["plan"] and result["survey"] == old["sources"]
    original = result["original"]
    assert original["n"] == 3850 and original["bands"]["tests"] == 250
    for k, v in original["scores"].items():
        assert v["maeML"] == old["changes"]["main"]["maeML"][k]
    for rec in original["bands"]["comparisons"]:
        a, b = (np.asarray(old["changes"]["main"]["horizons"][rec[k]]) for k in ["first", "second"])
        assert np.allclose(a - b, rec["estimate"], rtol=0, atol=1.1e-7)
    later = result["following"]
    count = later["available"]["people"]
    assert len(count) == 50 and sorted(count, reverse=True) == count
    assert later["first"] >= later["candidates"] >= later["inputs"] >= count[0] >= count[-1]
    assert count[-1] == later["complete"]["n"] >= later["same"]
    for r in [original, later["complete"]]:
        assert sum(v["n"] for v in r["support"].values()) == r["n"]
        assert r["df"] == 17
        for row in r["gains"]:
            assert row["low"] < row["gain"] < row["high"]
            assert row["gain"] == pytest.approx(
                r["scores"][row["first"]]["maeML"] - r["scores"][row["second"]]["maeML"], abs=1.1e-7
            )
