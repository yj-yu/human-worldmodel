"""Synthetic tests for learning a new person's repeated action differences."""

from __future__ import annotations

import json
import shutil
import subprocess

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("scipy")
from tools.evidence import meal_repeats as m
from tools.evidence import meal_repeats_data as d
from tools.evidence import meal_repeats_study as s
from tools.evidence import meal_repeats_verify as verifier


def example():
    rng = np.random.default_rng(7182)
    common = rng.normal(20, 13, (1, 4, 1, 8))
    gain = rng.uniform(0.7, 1.5, (7, 1, 1, 1))
    errors = rng.normal(0, 6, (7, 4, 2, 8))
    residual = rng.normal(0, 8, (7, 4, 1, 8))
    x = gain * common + residual + errors
    x[0, 1, 1] = np.nan
    x[0, 3] = np.nan
    x[1, 2, 0] = np.nan
    x[-1, :, 1] = np.nan
    return x


def test_means_count_a_person_once_and_ignore_incomplete_repeats():
    panel = example()
    mu = m.means(panel)
    expected = np.mean(
        [panel[0, 1, 0]] + [p[1].mean(axis=0) for p in panel[1:-1]] + [panel[-1, 1, 0]],
        axis=0,
    )
    np.testing.assert_allclose(mu[1], expected)
    assert m.contrasts(panel[0]) == [(0, 2)]
    assert m.contrasts(panel[1]) == [(0, 1), (0, 3), (1, 3)]
    assert m.contrasts(panel[1], rice=True) == [(0, 1), (0, 3)]
    assert m.contrasts(panel[-1]) == []
    x = example()
    x[0, 1, 0, 2] = np.nan
    with pytest.raises(ValueError):
        m.train(x)
    with pytest.raises(ValueError):
        m.validate(x[..., 1:])
    x[:, 2] = np.nan
    with pytest.raises(ValueError):
        m.means(x)


def test_replacing_all_hidden_repeats_cannot_change_their_own_fits():
    panel = example()
    expected = m.train(panel)
    runs = m.evaluate(panel, expected)
    for i, held in enumerate(runs):
        changed = panel.copy()
        # Preserve the observation mask. Distort every observed target.
        changed[i, :, 1] = 5000 - 17 * changed[i, :, 1]
        fold = m.fit(np.delete(changed, i, axis=0))
        assert fold == expected[i]
        new = m.evaluate(changed, expected)[i]
        assert not np.array_equal(held.truth, new.truth)
        for key, pred in held.predictions().items():
            np.testing.assert_array_equal(pred, new.predictions()[key])
        # The source may change predictions, never training or the prior.
        changed = panel.copy()
        changed[i, :, 0] += 23
        assert m.fit(np.delete(changed, i, axis=0)) == expected[i]
        new = m.evaluate(changed, expected)[i]
        np.testing.assert_array_equal(held.inputs.prior, new.inputs.prior)
        np.testing.assert_allclose(
            held.predictions()["copy"] + 23, new.predictions()["copy"]
        )


def test_asymmetric_food_order_and_outside_information():
    x = example()
    mu = m.means(x[1:])
    first = x[0, :, 0]
    pairs = [(0, 2), (2, 0), (0, 0)]
    r = m.features(mu, first, pairs)
    np.testing.assert_allclose(r.predict((1, 1)), first[pairs])
    np.testing.assert_allclose(r.predict((0, 0)), mu[pairs])
    gap = m.difference(r.predict((0.2, 0.6)))
    np.testing.assert_allclose(gap[0], -gap[1])
    np.testing.assert_array_equal(gap[2], np.zeros(8))
    changed = first.copy()
    changed[2] += 60
    a, b = [m.features(mu, ref, pairs[:1], outside=True) for ref in (first, changed)]
    np.testing.assert_array_equal(a.predict((0.4, 0)), b.predict((0.4, 0)))
    assert not np.allclose(a.predict((0.4, 0.1)), b.predict((0.4, 0.1)))
    changed[1] = np.nan
    with pytest.raises(ValueError):
        m.features(mu, changed, pairs[:1], outside=True)
    with pytest.raises(ValueError):
        m.features(mu, first, [(0, 3)])


def test_identity_of_patient_and_food_labels_is_irrelevant():
    x = example()
    a = s.score(m.evaluate(x, m.train(x)))
    y = x[[1, 6, 0, 2, 3, 5, 4]][:, [1, 3, 0, 2]]
    b = s.score(m.evaluate(y, m.train(y)))
    for k, v in a["metrics"].items():
        for key, score in v.items():
            np.testing.assert_allclose(score, b["metrics"][k][key], atol=1e-10)


def test_pairs_share_the_weight_of_one_person():
    x = example()
    runs = m.evaluate(x, m.train(x))
    report = s.score(runs)
    assert report["people"] == 6 and report["pairs"] == 28
    for name in runs[0].params:
        by_person = []
        for r in runs:
            errors = r.predictions()[name] - r.truth
            by_person.append(np.mean([abs(e[0] - e[1]) for e in errors]))
        metric = report["metrics"][name]
        assert metric["mae"] == pytest.approx(np.mean(by_person))
        assert metric["mseChange"] == pytest.approx(
            metric["crossTerm"] + metric["revisionMSE"]
        )
    primary = report["minus"]["both"]["scale"]
    assert primary["delta"] == pytest.approx(s.primary(runs))
    assert s.direction(np.array([1, 0, -3, 0]), np.array([-1, 0, -1, 2])) == 0.5


@pytest.mark.parametrize(
    "beta", [(-1, -0.25), (0.25, 0.1), (3, 0.4), (-2, 2), (1, 1), (0.4, -0.1)]
)
def test_exact_bounded_solution(beta):
    h = np.array([[2, 0.6], [0.6, 1.0]])
    rhs = h @ np.array(beta)
    b = m.bounded(h, rhs)
    assert np.all(b >= 0) and np.all(b <= 1)
    grad = h @ b - rhs
    # KKT conditions at lower, upper, and free coordinates.
    for v, g in zip(b, grad, strict=True):
        if v < 1e-10:
            assert g >= -1e-10
        elif v > 1 - 1e-10:
            assert g <= 1e-10
        else:
            assert abs(g) < 1e-10


def test_pack_unobserved_food_and_hash_guard(tmp_path):
    x = d.pack(
        ("A", "B"), {"a", "b"}, {("a", "A", "1"): [1] * 8, ("b", "A", "3"): [8] * 8}
    )
    assert np.isnan(x[1]).all()
    assert d.counts(x)["completeEpisodes"] == 1
    f = tmp_path / "edited"
    f.write_text("fake")
    for read in (d.wu, d.hall):
        with pytest.raises(ValueError, match="release"):
            read(f)


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
def test_independent_fits_and_all_browser_tasks():
    x = example()
    panels = (x, x, x + 92, x[:, 0:3])
    expected = s.rounded(s.study(*panels))
    n, pairs, diff, errors = verifier.verify(panels, expected)
    assert n == 5 * len(x) + 2
    assert pairs == 5 * sum(row["pairs"] for row in expected["results"].values())
    assert diff < 1e-10 and errors < 1e-9


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
def test_replacement_retraction_and_input_isolation():
    subprocess.run(
        [
            "node",
            "-e",
            r"""
require(process.argv[1])
const assert=require("node:assert/strict")
const s=HWMStudio.MealRepeats.create()
const fill=n=>new Array(8).fill(n)
const mu=fill(10),old=fill(20),params=[.3,.3]
assert.throws(()=>s.gain())
s.add("x",mu,old)
assert.equal(s.gain(),.5)
mu[0]+=6;old[5]+=60
assert.deepEqual(s.predict("x",params),fill(13))
s.add("y",fill(30),fill(20))
const pair=s.pair('x','y',params)
assert.deepEqual(pair.difference,fill(14))
s.add("x",fill(10),fill(20))
assert.equal(s.size(),2)
assert.deepEqual(pair,s.pair("x","y",params))
assert.throws(()=>s.pair("x","y",params,true))
assert.throws(()=>s.add("x",fill(11),[1]))
assert.throws(()=>s.add("x",fill(NaN),fill(5)))
assert.throws(()=>s.pair("x","y",[-1,.4]))
assert.deepEqual(pair,s.pair('x','y',params))
s.remove("y")
assert.equal(s.gain(),.5)
s.add('x',fill(10),fill(0))
assert.equal(s.gain(),-.5)
s.clear()
assert.equal(s.size(),0)
""",
            str(verifier.ASSET),
        ],
        check=True,
    )


def test_aggregate_has_no_participant_predictions():
    doc = json.loads(s.OUTPUT.read_text())
    assert doc["protocol"] == s.PROTOCOL
    assert s.plot.PLOT.read_text() == s.plot.render(doc)
    for r in doc["results"].values():
        assert set(r) == {"people", "pairs", "metrics", "minus", "coefficients"}
        for summary in r["metrics"].values():
            assert all(np.isfinite(np.asarray(v)).all() for v in summary.values())
            assert len(summary["byMinute"]) == len(d.TIMES)
